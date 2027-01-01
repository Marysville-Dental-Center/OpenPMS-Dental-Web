// SPDX-License-Identifier: AGPL-3.0-or-later
// Auto Ortho and Ortho Cases (docs/pages/account.md, 1.6).
import type { Schemas } from "../../api/types";
import { fromArgb } from "../../ui/colors";
import { addDays, addMonths, type Day } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import type { RowLook } from "../../ui/grid/Grid";
import type { Lists } from "./lists";
import { heading } from "./looks";
import { cents, date, plain } from "./words";

type Answer = Schemas["AccountModule"];

export interface OrthoRow {
  key: string;
  label: string;
  value: string;
  look?: RowLook;
  /** The practice's color for what insurance covers, as in Family. */
  strip?: string | undefined;
  /** For the rows of an insurance plan: whether it is paid in installments, which is what can be set up. */
  isPeriodic?: boolean;
  PatPlanNum?: number | undefined;
}

const several = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** "1 year, 2 months, 3 days", whichever of the two days is the earlier one. */
export function timeBetween(one: Day, other: Day): string {
  const [from, to] = one <= other ? [one, other] : [other, one];
  /** How often a step goes into the time, from a day on. */
  const count = (after: (times: number) => Day) => {
    let times = 0;
    while (after(times + 1) <= to) times++;
    return times;
  };
  const years = count((times) => addMonths(from, 12 * times));
  const anniversary = addMonths(from, 12 * years);
  const months = count((times) => addMonths(anniversary, times));
  const start = addMonths(anniversary, months);
  const days = count((times) => addDays(start, times));
  const said = [
    years > 0 && several(years, "year"),
    months > 0 && several(months, "month"),
    days > 0 && several(days, "day"),
  ].filter(Boolean);
  return said.join(", ") || "0 days";
}

const places = ["Primary Ins", "Secondary Ins", "Tertiary Ins"];

function planRows({ PatNum, Insurance = [], Ortho }: Answer, lists: Lists): readonly OrthoRow[] {
  const plans = Insurance.find((one) => one.PatNum === PatNum)?.Items ?? [];
  if (plans.length === 0) return [{ key: "none", label: "", value: "Patient has no insurance." }];
  const strip = fromArgb(lists.coverageColor);
  const rows = plans.flatMap(({ PatPlan, InsPlan }, index): OrthoRow[] => {
    const isPeriodic = InsPlan?.OrthoType === "InitialPlusPeriodic";
    const lastClaim = Ortho?.LastClaims.find((one) => one.PatPlanNum === PatPlan.PatPlanNum)?.DateLastClaim;
    const fee = PatPlan.OrthoAutoFeeBilledOverride ?? -1;
    const row = (label: string, value: string, isBold = false): OrthoRow => ({
      key: `${PatPlan.PatPlanNum} ${label}`,
      label,
      value,
      look: { isBold },
      strip,
      isPeriodic,
      PatPlanNum: PatPlan.PatPlanNum,
    });
    return [
      row(places[index] ?? "Other Ins", "", true),
      row("ClaimType", InsPlan?.OrthoType ?? ""),
      ...(isPeriodic
        ? [
            row("Frequency", InsPlan.OrthoAutoProcFreq ?? ""),
            row("FeeBilled", plain(cents(fee === -1 ? InsPlan.OrthoAutoFeeBilled : fee))),
          ]
        : []),
      row("LastClaim", date(lastClaim) || "None Sent"),
      ...(isPeriodic ? [row("NextClaim", date(PatPlan.OrthoAutoNextClaimDate) || "Stopped")] : []),
    ];
  });
  return rows.map((row, index) => (index === rows.length - 1 ? { ...row, look: { ...row.look, isLast: true } } : row));
}

export function autoOrthoRows(answer: Answer, lists: Lists, today: Day): readonly OrthoRow[] {
  const { Ortho } = answer;
  const title: OrthoRow = { key: "info", label: "Pat Ortho Info", value: "", look: { ...heading(), isLast: true } };
  const first = Ortho?.DateFirstProc;
  const info: readonly OrthoRow[] = first
    ? [
        ["Total Tx Time", timeBetween(first, today)],
        ["Date Start", date(first)],
        ["Tx Months Total", String(Ortho.MonthsTotal)],
        ["Months in Treatment", String(Ortho.MonthsInTreatment ?? 0)],
        ["Months Rem", String(Math.max(0, Ortho.MonthsTotal - (Ortho.MonthsInTreatment ?? 0)))],
      ].map(([label = "", value = ""]) => ({ key: label, label, value }))
    : [{ key: "nothing", label: "", value: "No ortho procedures charted." }];
  return [...planRows(answer, lists), title, ...info];
}

export type OrthoCase = NonNullable<Answer["Ortho"]>["OrthoCases"][number];

function startOf({ IsTransfer, BandingDate, Procedures }: OrthoCase): string {
  if (IsTransfer) return date(BandingDate);
  const banding = Procedures.find((one) => one.ProcLinkType === "Banding");
  const isSet = banding && (banding.ProcStatus === "C" || (banding.ProcStatus === "TP" && Boolean(banding.AptNum)));
  return isSet ? date(banding.ProcDate) : "Banding Not Scheduled";
}

function completionOf({ Procedures }: OrthoCase): string {
  const debond = Procedures.find((one) => one.ProcLinkType === "Debond");
  return debond?.ProcStatus === "C" ? date(debond.ProcDate) : "Debond Incomplete";
}

/** They are one patient's, so there are none for a family. */
export const orthoCasesShown = ({ IsFamily, Ortho }: Answer, hidesInactive: boolean): readonly OrthoCase[] =>
  IsFamily ? [] : (Ortho?.OrthoCases ?? []).filter((one) => one.IsActive || !hidesInactive);

export const orthoCaseColumns: readonly Column<OrthoCase>[] = [
  { id: "Active", head: "Is Active", width: 70, text: (one) => (one.IsActive ? "X" : "") },
  { id: "Transfer", head: "Is Transfer", width: 70, text: (one) => (one.IsTransfer ? "X" : "") },
  { id: "Start", head: "Start Date", width: 130, grow: 1, text: startOf },
  { id: "Completion", head: "Completion Date", width: 120, grow: 1, text: completionOf },
];

/** Which of the two sections show: those of the practice, for a patient who has something in them or once somebody `asks` for them. */
export function orthoShown({ Ortho, PatientNote }: Answer, lists: Lists, asks: boolean) {
  const usesAuto = lists.isOn("OrthoEnabled");
  const usesCases = lists.hasOrthoCases;
  const hasAuto =
    Boolean(Ortho?.DateFirstProc || Ortho?.LastClaims?.length || PatientNote?.DateOrthoPlacementOverride) ||
    (PatientNote?.OrthoMonthsTreatOverride ?? -1) >= 0;
  const hasCases = Boolean(Ortho?.OrthoCases?.length);
  return {
    hasAuto: usesAuto && (asks || hasAuto),
    hasCases: usesCases && (asks || hasCases),
    canAsk: !asks && ((usesAuto && !hasAuto) || (usesCases && !hasCases)),
  };
}
