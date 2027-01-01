// SPDX-License-Identifier: AGPL-3.0-or-later
// What the page sends for each thing that is done with the procedures of a plan, and the words before and after it. What is allowed, what an
// amount becomes, and what follows from it, the API decides.
import type { Operations } from "../../api/types";
import { type Cents, toDollars } from "../../ui/money";
import { isSaved, type Plan, type Screen } from "./answers";

import type { ProcedureRow } from "./rows";

type Body<N extends "setTreatPlanPriorities" | "discountProcedures" | "deleteProcedures" | "saveTreatPlan"> =
  Operations[N]["Body"];

export const numbersOf = (rows: readonly Pick<ProcedureRow, "ProcNum">[]): number[] => [
  ...new Set(rows.flatMap(({ ProcNum }) => (ProcNum === null ? [] : [ProcNum]))),
];
const count = (number: number): string => (number === 1 ? "1 procedure" : `${number} procedures`);

/** The versions of these procedures. Of a locked one there is none, and the API says itself what it does with it. */
function versionsOf(plan: Plan, ProcNums: readonly number[]): Record<string, string> {
  const rows = plan.Rows ?? [];
  return Object.fromEntries(
    ProcNums.flatMap((number) => {
      const ETag = rows.find((row) => row.ProcNum === number)?.ETag;
      return ETag ? [[String(number), ETag]] : [];
    }),
  );
}

// ---- Set Priority -----------------------------------------------------------------------------------------------------------------

/** Null: all of them have it already, so nothing is sent. `Priority` null is "no priority". */
export function priorityBody(
  PatNum: number,
  plan: Pick<Plan, "TreatPlanNum">,
  rows: readonly Pick<ProcedureRow, "ProcNum" | "Priority">[],
  Priority: number | null,
): Body<"setTreatPlanPriorities"> | null {
  const ProcNums = numbersOf(rows.filter((row) => row.Priority !== Priority));
  return ProcNums.length > 0 ? { PatNum, Priority, Plans: [{ TreatPlanNum: plan.TreatPlanNum, ProcNums }] } : null;
}

/**
 * The way back: one save for each priority that there was. Only of rows that still have what was set, as `now` shows them: what somebody has
 * changed since stays.
 */
export function priorityBack(
  PatNum: number,
  plan: Pick<Plan, "TreatPlanNum">,
  before: readonly Pick<ProcedureRow, "ProcNum" | "Priority">[],
  Priority: number | null,
  now: Pick<Plan, "Rows" | "SavedRows"> | undefined,
): readonly Body<"setTreatPlanPriorities">[] {
  const still = new Set([
    ...(now?.Rows ?? []).filter((row) => (row.Priority ?? null) === Priority).map((row) => row.ProcNum),
    ...(now?.SavedRows ?? []).filter((row) => (row.Priority ?? null) === Priority).map((row) => row.ProcNumOrig),
  ]);
  const groups = new Map<number | null, number[]>();
  for (const { ProcNum, Priority: was } of before) {
    if (ProcNum === null || was === Priority || !still.has(ProcNum)) continue;
    groups.set(was, [...(groups.get(was) ?? []), ProcNum]);
  }
  return [...groups].map(([was, ProcNums]) => ({
    PatNum,
    Priority: was,
    Plans: [{ TreatPlanNum: plan.TreatPlanNum, ProcNums }],
  }));
}

/** "2 procedures: Next" */
export const prioritySaid = (Body: Body<"setTreatPlanPriorities">, name: string): string =>
  `${count(Body.Plans[0]?.ProcNums.length ?? 0)}: ${name}`;

// ---- Discount ---------------------------------------------------------------------------------------------------------------------

export type Percent = { value: string; fault: null } | { value: null; fault: string };

/** A number as it is typed: 10, 12.5, 10%. Which ones are allowed the API says. */
export function readPercent(text: string): Percent {
  const typed = text.trim().replace(/\s*%$/, "");
  return /^-?(\d+\.?\d*|\.\d+)$/.test(typed)
    ? { value: typed, fault: null }
    : { value: null, fault: "Percent is invalid. Please enter a valid number to continue." };
}

/** So much of each amount, to the cent and half a cent up, as the API says that it does it. In whole numbers, so that nothing is lost. */
function partOf(amount: Cents, percent: string): Cents {
  const [whole = "", part = ""] = percent.replace("-", "").split(".");
  const top = BigInt(Math.abs(amount)) * BigInt(`${whole}${part}` || "0");
  const under = 100n * 10n ** BigInt(part.length);
  const size = Number((top * 2n + under) / (under * 2n));
  return amount < 0 !== percent.startsWith("-") ? 0 - size : size;
}

export interface DiscountPreview {
  procedures: number;
  fees: Cents;
  /** What it will come to. Only to look at before the click: what is stored the API works out. */
  discount: Cents;
  /** One has a discount already, which this takes the place of. */
  isOver: boolean;
  clears: boolean;
}

export const discountPreview = (
  rows: readonly Pick<ProcedureRow, "fee" | "ProcNum">[],
  plan: Pick<Plan, "Rows">,
  percent: string,
): DiscountPreview => ({
  procedures: rows.length,
  fees: rows.reduce((sum, row) => sum + row.fee, 0),
  discount: rows.reduce((sum, row) => sum + partOf(row.fee, percent), 0),
  isOver: rows.some((row) => (plan.Rows?.find((one) => one.ProcNum === row.ProcNum)?.ProcDiscount ?? 0) !== 0),
  clears: Number(percent) === 0,
});

export function discountBody(
  plan: Plan,
  rows: readonly ProcedureRow[],
  percent: string,
  Answers: Body<"discountProcedures">["Answers"] = {},
): Body<"discountProcedures"> {
  const ProcNums = numbersOf(rows);
  return { ProcNums, Percent: Number(percent), ETags: versionsOf(plan, ProcNums), Answers };
}

// ---- Update Fees ------------------------------------------------------------------------------------------------------------------

export const feesQuestion =
  "Update the fees and insurance estimates of all this patient's treatment planned procedures, on every current treatment plan, to the current fees?";

// ---- Delete -----------------------------------------------------------------------------------------------------------------------

export const deleteQuestion = (rows: readonly Pick<ProcedureRow, "code" | "name">[]): string => {
  const [one, ...others] = rows;
  const what = one && others.length === 0 ? [one.code, one.name].filter(Boolean).join(" ") : count(rows.length);
  return `Delete ${what} from the treatment plan?`;
};

export function deleteBody(plan: Plan, rows: readonly ProcedureRow[]): Body<"deleteProcedures"> {
  const ProcNums = numbersOf(rows);
  return { ProcNums, Source: "TreatmentPlan", ETags: versionsOf(plan, ProcNums) };
}

type Skipped = Operations["deleteProcedures"]["Answer"]["Skipped"];
const skippedWords: Readonly<Record<Skipped[number]["Reason"], string>> = {
  Completed: "Not allowed to delete completed procedures from here.",
  NotAllowed: "Not allowed to delete procedures due to security.",
  OrthoCase:
    "Not allowed to delete procedures that are linked to ortho cases. Detach the procedure or delete the ortho case first.",
  Preauth: "Not allowed to delete the last TP procedure attached to a preauth.",
  Payments: "Not allowed to delete TP procedures with payments attached.",
  Refused: "Not deleted:",
};

/** One line for each reason, and for what was refused its own. Empty when all were deleted. */
export function skippedLines(skipped: Skipped, rows: readonly Pick<ProcedureRow, "ProcNum" | "code">[]): string[] {
  const reasons = (Object.keys(skippedWords) as Skipped[number]["Reason"][]).filter((reason) =>
    skipped.some((one) => one.Reason === reason),
  );
  // One that a newer API has is said with its own words.
  const own = skipped.filter(({ Reason }) => Reason === "Refused" || !(Reason in skippedWords));
  return [
    ...reasons.map(
      (reason) => `${skippedWords[reason]} ${skipped.filter((one) => one.Reason === reason).length} item(s) skipped.`,
    ),
    ...own.map(({ ProcNum, Detail }) =>
      [rows.find((row) => row.ProcNum === ProcNum)?.code, Detail].filter(Boolean).join(": "),
    ),
  ];
}

// ---- Save TP ----------------------------------------------------------------------------------------------------------------------

/** The plan's heading, with a number behind it while a saved plan has the same. */
export function savedHeading(heading: string, plans: readonly Pick<Plan, "TPStatus" | "Heading">[]): string {
  const taken = new Set(plans.filter(isSaved).map((plan) => plan.Heading));
  let name = heading;
  let number = 0;
  while (taken.has(name)) {
    const found = /\((\d+)\)/.exec(name);
    if (found) number = Number(found[1]);
    name = `${name.replace(/\(\d+\)/g, "").trimEnd()} (${number + 1})`;
  }
  return name;
}

/**
 * Why what shows can't be saved as it shows. An earlier API saves the amounts as of today, with maximum and deductible; anything else it can't
 * save, and nobody shall sign other amounts than those that were shown.
 */
export const savedOtherwise = (
  screen: Pick<Screen, "AsOf">,
  today: string,
  isLimited: boolean,
  /** The server saves what shows, whatever that is. */
  savesAsShown = false,
): string | undefined => {
  if (savesAsShown || (screen.AsOf === today && isLimited)) return undefined;
  const now =
    screen.AsOf === today
      ? "with maximum and deductible only. Turn them on"
      : isLimited
        ? "as of today only. Set the day"
        : "as of today and with maximum and deductible only. Set both";
  return `This server saves a plan ${now} under Change first. Saving it as it shows comes with a later version of the server.`;
};

/** These procedures and no others: one that somebody adds meanwhile is not on a plan that nobody has looked at. */
export const savePlanBody = (
  rows: readonly ProcedureRow[],
  Heading: string,
  /** Only to a server that has the feature `SaveAsShown`. */
  shown: { AsOf?: string; WithoutMax?: true } = {},
): Body<"saveTreatPlan"> & typeof shown => ({
  ...shown,
  Heading: Heading.trim(),
  ProcNums: numbersOf(rows),
  ExpectedPatAmt: toDollars(rows.reduce((sum, row) => sum + row.patient, 0)),
});

// ---- PreAuthorization -------------------------------------------------------------------------------------------------------------

type ToChoose = Operations["getInsPlansToChoose"]["Answer"];
export interface InsuranceChoice {
  InsSubNum: number;
  PlanNum: number;
  carrier: string;
  /** The patient has it now. The others are of the family, or were the patient's. */
  isOwn: boolean;
  relationship: string | null;
  isMedical: boolean;
}

/** `only`: the patient has exactly one, so nobody is asked. */
export function insurancesOf(answer: ToChoose): { only: InsuranceChoice | null; all: readonly InsuranceChoice[] } {
  const own = new Map(answer.PatPlans.map((plan) => [plan.InsSubNum, plan]));
  const ordinal = (one: InsuranceChoice) => own.get(one.InsSubNum)?.Ordinal ?? Number.MAX_SAFE_INTEGER;
  const all = answer.InsSubs.filter((sub) => !sub.IsPlanGone)
    .map(
      (sub): InsuranceChoice => ({
        InsSubNum: sub.InsSubNum,
        PlanNum: sub.PlanNum,
        carrier: sub.CarrierName,
        isOwn: sub.IsOfPatient,
        relationship: own.get(sub.InsSubNum)?.Relationship ?? null,
        isMedical: sub.IsMedical,
      }),
    )
    .sort((one, other) => ordinal(one) - ordinal(other));
  const ofPatient = all.filter((one) => own.has(one.InsSubNum));
  return { only: answer.PatPlans.length === 1 ? (ofPatient[0] ?? null) : null, all };
}

export const preAuthBody = (
  PatNum: number,
  rows: readonly Pick<ProcedureRow, "ProcNum" | "ownerNum">[],
  { PlanNum, InsSubNum, relationship }: Pick<InsuranceChoice, "PlanNum" | "InsSubNum" | "relationship">,
  Answers: Record<string, string> = {},
): Operations["createClaimsFromProcedures"]["Body"] => ({
  PatNum,
  ProcNums: numbersOf(rows.filter((row) => row.ownerNum === null)),
  ClaimType: "PreAuth",
  PlanNum,
  InsSubNum,
  ...(relationship && { PatRelat: relationship }),
  Source: "TreatPlan",
  Answers,
});

// ---- Panels of other places -------------------------------------------------------------------------------------------------------

/** What Plan Appt makes: one without a day, which begins with these procedures. */
export const planAppointment = (PatNum: number, rows: readonly ProcedureRow[]) => ({
  PatNum,
  IsPlanned: true,
  ProcNums: numbersOf(rows),
});
export const labCase = (PatNum: number, rows: readonly ProcedureRow[]) => ({ PatNum, ProcNums: numbersOf(rows) });

/** Why Plan Appt can't be done with these. */
export const plannedAlready = (plan: Pick<Plan, "Rows">, rows: readonly Pick<ProcedureRow, "ProcNum">[]): boolean =>
  rows.some((row) => plan.Rows?.some((one) => one.ProcNum === row.ProcNum && one.PlannedAptNum !== null));
