// SPDX-License-Identifier: AGPL-3.0-or-later
// The plans of a patient, the benefits, and the two lists of a plan's panel: what is shown of each.
import type { Schemas } from "../../api/types";
import type { Day } from "../../ui/dates";
import { type Cents, toCents } from "../../ui/money";
import type { BenefitsLeft, EditProcedure, EditWindow, Plan, Screen } from "./answers";
import type { Lists } from "./lists";
import { compareNumbers, orderOf, withLabsBelow } from "./rows";
import { areaShown, placeOfTooth, toothShown } from "./teeth";

/** The day of a moment. The API writes moments with the practice's offset, so it stands in the text. */
export const dayOf = (moment: string | null | undefined): Day | null => moment?.slice(0, 10) || null;

/** Last name first: Sample, 'Annie' Anna B */
export function personName(names: Schemas["PatientNames"] | null | undefined): string {
  if (!names) return "";
  const rest = [names.Preferred && `'${names.Preferred}'`, names.FName, names.MiddleI].filter(Boolean).join(" ");
  return rest ? `${names.LName}, ${rest}` : names.LName;
}

/** The plan with this number, else the first: one is always chosen. */
export const chosenPlan = (plans: readonly Plan[], number: number | null): Plan | undefined =>
  plans.find((plan) => plan.TreatPlanNum === number) ?? plans[0];

export interface PlanColumns {
  /** One of the plans was declined. */
  hasDeclined: boolean;
  /** One has somebody responsible. */
  hasResponsible: boolean;
}

export const planColumns = (plans: readonly Plan[]): PlanColumns => ({
  hasDeclined: plans.some((plan) => plan.DateTDeclined !== null),
  hasResponsible: plans.some((plan) => plan.ResponsParty !== null),
});

/** The heading of the plan that the patient signed instead. Empty when it is gone. */
export const chosenInstead = (plan: Plan, plans: readonly Plan[]): string =>
  plan.TreatPlanNumChosen === null
    ? ""
    : (plans.find((other) => other.TreatPlanNum === plan.TreatPlanNumChosen)?.Heading ?? "");

// ---- Benefits ---------------------------------------------------------------------------------------------------------------------

export interface BenefitLine {
  name: string;
  /** Of the first and the second insurance. null: there is no such amount. */
  amounts: readonly (Cents | null)[];
}
export interface BenefitBox {
  title: string;
  heads: readonly string[];
  lines: readonly BenefitLine[];
}

const cents = (amount: number | null | undefined): Cents | null => (amount == null ? null : toCents(amount));

/** The boxes at the right: those of insurance, also for somebody without any, or that of the discount plan. */
export function benefitsOf(screen: Screen): readonly BenefitBox[] {
  const { Summary, DiscountPlan, DiscountPlanSub } = screen;
  if (DiscountPlanSub) {
    // Nothing used is 0; null is a day on which the patient doesn't have the plan.
    const used = cents(Summary?.DiscountPlanUsed);
    const max = used === null || DiscountPlan?.AnnualMax === -1 ? null : cents(DiscountPlan?.AnnualMax);
    return [
      {
        title: "Discount Plan",
        heads: [],
        lines: [
          { name: "Annual Max", amounts: [max] },
          { name: "Adj Used", amounts: [used] },
          { name: "Adj Remaining", amounts: [max === null || used === null ? null : max - used] },
        ],
      },
    ];
  }
  const line = (name: string, field: Exclude<keyof BenefitsLeft, "PatPlanNum">): BenefitLine => ({
    name,
    amounts: [0, 1].map((at) => cents(Summary?.Coverages[at]?.[field])),
  });
  const heads = ["Primary", "Secondary"];
  return [
    {
      title: "Family Insurance",
      heads,
      lines: [line("Annual Max", "FamilyAnnualMax"), line("Deductible", "FamilyDeductible")],
    },
    {
      title: "Individual Insurance",
      heads,
      lines: [
        line("Annual Max", "AnnualMax"),
        line("Deductible", "Deductible"),
        line("Ded Remaining", "DeductibleRemaining"),
        line("Ins Used", "InsUsed"),
        line("Pending", "PendingInsEst"),
        line("Remaining", "Remaining"),
      ],
    },
  ];
}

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
): { isOn: readonly PlanProcedure[]; isAvailable: readonly PlanProcedure[] } {
  const plan = window.TreatPlan;
  const isOnPlan = (row: EditProcedure) =>
    row.TreatPlanNums.includes(plan?.TreatPlanNum ?? 0) ||
    // All that has an appointment belongs to the active plan.
    (plan?.TPStatus === "Active" && (row.AptNum !== null || row.PlannedAptNum !== null));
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
