// SPDX-License-Identifier: AGPL-3.0-or-later
// Saved cards that are due: what the list shows, which of the marked ones are charged, and which have to be settled first.
import type { Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";
import { type Cents, dollars, toCents } from "../../../ui/money";

export type Due = Schemas["WorkflowRecurringChargeDue"];

export const nameOf = ({ PatientName, PatNum }: Due): string =>
  PatientName
    ? `${PatientName.LName}, ${PatientName.Preferred ? `'${PatientName.Preferred}' ` : ""}${PatientName.FName}${PatientName.MiddleI ? ` ${PatientName.MiddleI}` : ""}`
    : `#${PatNum}`;
export const isActive = ({ IsRecurringActive }: Due): boolean => IsRecurringActive ?? true;
/** The outcome of an earlier attempt is not known. It isn't charged until a person has settled it. */
export const isInDoubt = ({ InDoubtRecurringChargeNum }: Due): boolean => (InDoubtRecurringChargeNum ?? 0) > 0;

export const noteOf = (due: Due): string =>
  isInDoubt(due) ? "In doubt: settle it at Charge" : due.ProcessorUsable ? "" : "The card processor is not set up";
export const cardText = ({ CardLast4, IsAch }: Due): string =>
  [IsAch ? "Bank account" : "Card", CardLast4].filter(Boolean).join(" ");

export interface Filter {
  /** Empty: all. */
  clinics: ReadonlySet<number>;
  hasInactive: boolean;
  /** Due on this day or later. */
  from: Day | null;
}
export const isShown = (due: Due, { clinics, hasInactive, from }: Filter): boolean =>
  (clinics.size === 0 || clinics.has(due.ClinicNum)) &&
  (hasInactive || isActive(due)) &&
  (from === null || due.ChargeDate >= from);

export interface Sorted {
  toCharge: Due[];
  inactive: Due[];
  inDoubt: Due[];
  notUsable: Due[];
}
export function sortedForCharge(marked: readonly Due[]): Sorted {
  const sorted: Sorted = { toCharge: [], inactive: [], inDoubt: [], notUsable: [] };
  for (const due of marked)
    (!isActive(due)
      ? sorted.inactive
      : isInDoubt(due)
        ? sorted.inDoubt
        : due.ProcessorUsable
          ? sorted.toCharge
          : sorted.notUsable
    ).push(due);
  return sorted;
}

export const totalOf = (some: readonly Due[]): Cents =>
  some.reduce((sum, { ChargeAmt }) => sum + toCents(ChargeAmt), 0);
export const cardsText = (count: number): string => `${count} ${count === 1 ? "card" : "cards"}`;
export const chargeTitle = (some: readonly Due[]): string =>
  `Charge ${cardsText(some.length)}, ${dollars(totalOf(some) / 100)}?`;
export const leftOutText = ({ inactive, notUsable }: Pick<Sorted, "inactive" | "notUsable">): string =>
  [
    inactive.length > 0 && `${cardsText(inactive.length)} left out: inactive.`,
    notUsable.length > 0 &&
      `${cardsText(notUsable.length)} left out: the card processor is not set up (Setup, Program Links).`,
  ]
    .filter(Boolean)
    .join(" ");
/** Above the list, so that one sees it without looking through the rows. */
export function noticeOf(shown: readonly Due[]): string {
  const inDoubt = shown.filter(isInDoubt).length;
  const notUsable = shown.filter((due) => !isInDoubt(due) && !due.ProcessorUsable).length;
  return [
    inDoubt > 0 && `${inDoubt} in doubt (highlighted): Charge asks about them.`,
    notUsable > 0 && `${notUsable} whose card processor is not set up.`,
  ]
    .filter(Boolean)
    .join(" ");
}

/** What a person has to look up before one in doubt is settled. */
export const doubtText = (name: string, card: string, RecurringChargeNum: number): string =>
  `An earlier recurring charge to ${name} (${card}) may have reached the card processor, but its outcome is not known. It is not charged again until you settle it. Look it up in the processor's portal: its reference begins RC${RecurringChargeNum}-.`;

// ---- Force Duplicates --------------------------------------------------------------------------------------------------------------

interface Program {
  ProgramNum?: number;
  ProgName?: string;
  Enabled?: boolean;
}
interface Property {
  ProgramNum?: number | null;
  PropertyDesc?: string;
  PropertyValue?: string;
  ClinicNum?: number | null;
}
/** The processors that know it, the last one that is enabled decides what is ticked at first. */
const forcing: readonly (readonly [program: string, property: string])[] = [
  ["PayConnect", "PayConnectForceRecurringCharge"],
  ["EdgeExpress", "EdgeExpressForceRecurringCharge"],
  ["MeetInTheCloud", "GlobalPaymentsV2ForceRecurringCharge"],
  ["Xcharge", "XChargeForceRecurringCharge"],
];
const processors = [...forcing.map(([name]) => name), "PaySimple"];
export const hasProcessor = (programs: readonly Program[]): boolean =>
  programs.some(({ ProgName = "", Enabled }) => Enabled && processors.includes(ProgName));
/** Null: no processor of the practice has it. */
export function forceFirst(programs: readonly Program[], properties: readonly Property[]): boolean | null {
  const last = forcing.findLast(([name]) => programs.some((one) => one.ProgName === name && one.Enabled));
  if (!last) return null;
  const num = programs.find(({ ProgName }) => ProgName === last[0])?.ProgramNum;
  const value = properties.find(
    (one) => one.ProgramNum === num && one.PropertyDesc === last[1] && !one.ClinicNum,
  )?.PropertyValue;
  return ["1", "true"].includes((value ?? "").toLowerCase());
}

// ---- History -----------------------------------------------------------------------------------------------------------------------

export type Past = Schemas["WorkflowRecurringChargeHistoryRow"];
export type Status = Past["ChargeStatus"];
export const statuses: readonly { value: Status; text: string }[] = [
  { value: "NotYetCharged", text: "Not Yet Charged" },
  { value: "ChargeSuccessful", text: "Successful" },
  { value: "ChargeFailed", text: "Failed" },
  { value: "ChargeDeclined", text: "Declined" },
];
export const statusText = ({ ChargeStatus, InDoubt }: Past): string =>
  InDoubt ? "In doubt" : (statuses.find(({ value }) => value === ChargeStatus)?.text ?? ChargeStatus);
