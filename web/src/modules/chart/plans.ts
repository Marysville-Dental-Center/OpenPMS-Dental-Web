// SPDX-License-Identifier: AGPL-3.0-or-later
// The current treatment plans and what is on them (ControlChart.FillTreatPlans and FillGridTpProcs in the Windows app). They are shown as they
// are stored: to bring them in step is a save.
import { fromArgb } from "../../ui/colors";
import type { Key } from "../../ui/grid/select";
import type { Lists } from "./lists";
import { type Chart, groupCode, type Line } from "./rows";
import { isToothId, placeNumber } from "./teeth";

export type Plan = NonNullable<Chart["TreatPlans"]>[number];

/** The active plan first. Saved ones are the business of the module Treatment Plan. */
export const currentPlans = (chart: Chart): readonly Plan[] =>
  (chart.TreatPlans ?? [])
    .filter((plan) => plan.TPStatus !== "Saved")
    .toSorted((one, other) => Number(other.TPStatus === "Active") - Number(one.TPStatus === "Active"));

export interface PlanLine {
  key: string;
  /** The heading of a plan, where several are shown. */
  heading?: string;
  priority: string;
  tooth: string;
  surfaces: string;
  code: string;
  description: string;
  ink?: string | undefined;
  /** Of a procedure: on which plan it is, and the definition of its priority there. */
  on?: { TreatPlanNum: number; ProcNum: number; Priority: number | null };
}

/** White is no color for letters: black then, as in the Windows app. */
const inkOfPriority = (argb: number | undefined): string | undefined => {
  const ink = fromArgb(argb ?? 0);
  return ink === "#ffffff" ? undefined : ink;
};

const nothing = { priority: "", tooth: "", surfaces: "", code: "" };

/** By priority, those without one last; then by tooth and day. A lab fee stands below its procedure. */
export function planLines(plans: readonly Plan[], lines: readonly Line[], lists: Lists): readonly PlanLine[] {
  const byNumber = new Map(lines.filter((line) => line.row.Procedure).map((line) => [line.row.ObjectNum, line]));
  return plans.flatMap((plan) => {
    const items = plan.Rows.flatMap(({ ProcNum, Priority }) => {
      const line = byNumber.get(ProcNum);
      const priority = lists.def(Priority);
      return line && line.code !== groupCode ? [{ line, priority }] : [];
    });
    const place = (item: (typeof items)[number]) => item.priority?.ItemOrder ?? Number.POSITIVE_INFINITY;
    const toothOf = ({ line }: (typeof items)[number]) => {
      const tooth = line.row.Procedure?.ToothNum ?? "";
      return isToothId(tooth) ? placeNumber(tooth) : 0;
    };
    const isFee = ({ line }: (typeof items)[number]) =>
      items.some((other) => other.line.row.ObjectNum === line.row.Procedure?.ProcNumLab);
    const inTurn = items
      .filter((item) => !isFee(item))
      .toSorted((one, other) => {
        if (place(one) !== place(other)) return place(one) < place(other) ? -1 : 1;
        return toothOf(one) - toothOf(other) || (one.line.day ?? "").localeCompare(other.line.day ?? "");
      })
      .flatMap((item) => [
        item,
        ...items.filter((other) => other.line.row.Procedure?.ProcNumLab === item.line.row.ObjectNum),
      ]);
    const rows = inTurn.map(
      ({ line, priority }): PlanLine => ({
        key: `${plan.TreatPlanNum} ${line.row.ObjectNum}`,
        priority: priority?.ItemName ?? "",
        tooth: line.tooth,
        surfaces: line.surfaces,
        code: line.code,
        description: line.description,
        ink: inkOfPriority(priority?.ItemColor),
        on: { TreatPlanNum: plan.TreatPlanNum, ProcNum: line.row.ObjectNum, Priority: priority?.DefNum ?? null },
      }),
    );
    if (plans.length < 2) return rows;
    return [{ ...nothing, key: `${plan.TreatPlanNum}`, heading: plan.Heading, description: plan.Heading }, ...rows];
  });
}

/** Canada: a procedure and its lab fees are marked together, whichever of them is pressed. */
export function withLabFees(
  marked: ReadonlySet<Key>,
  rows: readonly PlanLine[],
  lines: readonly Line[],
): ReadonlySet<Key> {
  const ownerOf = new Map(lines.map(({ row }) => [row.ObjectNum, row.Procedure?.ProcNumLab || row.ObjectNum]));
  const family = ({ on }: PlanLine) => on && `${on.TreatPlanNum} ${ownerOf.get(on.ProcNum)}`;
  const wanted = new Set(rows.filter((row) => marked.has(row.key)).map(family));
  return new Set([...marked, ...rows.filter((row) => row.on && wanted.has(family(row))).map((row) => row.key)]);
}

/** What `setTreatPlanPriorities` gets: each plan with its own procedures, without those that have it already. Null: all have it. */
export function prioritiesBody(PatNum: number, rows: readonly PlanLine[], Priority: number | null) {
  const plans = new Map<number, number[]>();
  for (const { on } of rows)
    if (on && on.Priority !== Priority) plans.set(on.TreatPlanNum, [...(plans.get(on.TreatPlanNum) ?? []), on.ProcNum]);
  if (plans.size === 0) return null;
  return { PatNum, Priority, Plans: [...plans].map(([TreatPlanNum, ProcNums]) => ({ TreatPlanNum, ProcNums })) };
}

/** Which plans are marked: those that somebody marked, at first the one on top. */
export const plansMarked = (plans: readonly Plan[] | null, marked: ReadonlySet<Key> | null): ReadonlySet<Key> =>
  marked ?? new Set(plans?.slice(0, 1).map((plan) => plan.TreatPlanNum));

/** The numbers of the procedures on the marked plans: the tooth chart shows these of all that is planned. */
export const proceduresOn = (plans: readonly Plan[] | null, marked: ReadonlySet<Key>): ReadonlySet<number> =>
  new Set(
    (plans ?? [])
      .filter((plan) => marked.has(plan.TreatPlanNum))
      .flatMap((plan) => plan.Rows.map((row) => row.ProcNum)),
  );
