// SPDX-License-Identifier: AGPL-3.0-or-later
// The plans of a patient, and the two lists of a plan's panel: what is shown of each.
import type { Day } from "../../ui/dates";
import type { EditProcedure, EditWindow, Plan } from "./answers";
import type { Lists } from "./lists";
import { compareNumbers, orderOf, withLabsBelow } from "./rows";
import { areaShown, placeOfTooth, toothShown } from "./teeth";

/** The day of a moment. The API writes moments with the practice's offset, so it stands in the text. */
export const dayOf = (moment: string | null | undefined): Day | null => moment?.slice(0, 10) || null;

/** The plan with this number, else the first: one is always chosen. */
export const chosenPlan = (plans: readonly Plan[], number: number | null): Plan | undefined =>
  plans.find((plan) => plan.TreatPlanNum === number) ?? plans[0];

/** The heading of the plan that the patient signed instead. Empty when it is gone. */
export const chosenInstead = (plan: Plan, plans: readonly Plan[]): string =>
  plan.TreatPlanNumChosen === null
    ? ""
    : (plans.find((other) => other.TreatPlanNum === plan.TreatPlanNumChosen)?.Heading ?? "");

// ---- The panel of a plan ----------------------------------------------------------------------------------------------------------

export interface PlanProcedure {
  ProcNum: number;
  status: string;
  tooth: string;
  area: string;
  code: string;
  description: string;
  /** On how many plans, without the one that is only for procedures on no other. */
  plans: number;
  /** A letter for the appointment and one for the planned one. */
  appointments: string;
}

const letters: Readonly<Record<string, string>> = {
  UnschedList: "U",
  Scheduled: "S",
  Complete: "C",
  Broken: "B",
  Planned: "P",
};

const compareTexts = (one: string, other: string) => (one === other ? 0 : one < other ? -1 : 1);

function planProcedure(row: EditProcedure, lists: Lists, unassigned: number | null): PlanProcedure {
  const code = lists.code(row.CodeNum);
  const name = code?.LaymanTerm || code?.Descript || "";
  return {
    ProcNum: row.ProcNum,
    status: row.ProcStatus,
    tooth: toothShown(row.ToothNum, lists.numbering),
    area: areaShown(row, code?.TreatArea, lists),
    code: code?.ProcCode ?? "",
    description: row.ProcNumLab ? `^ ^ ${name}` : name,
    plans: row.TreatPlanNums.filter((plan) => plan !== unassigned).length,
    appointments: [row.AptStatus, row.PlannedAptStatus]
      .map((status) => (status ? (letters[status] ?? "!") : ""))
      .join(""),
  };
}

/** What is on a plan, and the patient's other planned procedures, which could be added. */
export function procedureLists(
  window: EditWindow,
  lists: Lists,
  /** Those that are on it, as one has changed it without saving yet. */
  on?: ReadonlySet<number>,
): { isOn: readonly PlanProcedure[]; isAvailable: readonly PlanProcedure[] } {
  const plan = window.TreatPlan;
  const isOnPlan = (row: EditProcedure) =>
    on?.has(row.ProcNum) ??
    (row.TreatPlanNums.includes(plan?.TreatPlanNum ?? 0) ||
      // All that has an appointment belongs to the active plan.
      (plan?.TPStatus === "Active" && (row.AptNum !== null || row.PlannedAptNum !== null)));
  const codeOf = (row: EditProcedure) => lists.code(row.CodeNum)?.ProcCode ?? "";
  const rows = withLabsBelow(
    window.Procedures,
    (one, other) =>
      // What is planned only on an inactive plan (TPi) comes first.
      compareNumbers(one.ProcStatus === "TPi" ? 0 : 1, other.ProcStatus === "TPi" ? 0 : 1) ||
      compareNumbers(orderOf(lists, one.Priority), orderOf(lists, other.Priority)) ||
      compareTexts(one.ToothRange, other.ToothRange) ||
      placeOfTooth(one.ToothNum) - placeOfTooth(other.ToothNum) ||
      compareTexts(codeOf(one), codeOf(other)) ||
      one.ProcNum - other.ProcNum,
  );
  const show = (row: EditProcedure) => planProcedure(row, lists, window.TreatPlanNumUnassigned);
  return { isOn: rows.filter(isOnPlan).map(show), isAvailable: rows.filter((row) => !isOnPlan(row)).map(show) };
}
