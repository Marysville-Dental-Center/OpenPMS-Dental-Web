// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Schemas } from "../../../api/types";
import {
  type Benefit,
  blankOf,
  bodyOf,
  canBlueBook,
  carrierOf,
  changeType,
  chooseFeeSchedule,
  draftOf,
  faultOf,
  mergeOf,
  type Opened,
  payersOf,
  pickCarrier,
  planTypeOf,
  schedulesOf,
  startOf,
  typeQuestion,
} from "./draft";

const schedules = [
  { FeeSchedNum: 1, Description: "Standard", FeeSchedType: "Normal", ItemOrder: 1, IsHidden: false },
  { FeeSchedNum: 2, Description: "Fixed", FeeSchedType: "FixedBenefit", ItemOrder: 0, IsHidden: false },
  { FeeSchedNum: 3, Description: "Old", FeeSchedType: "Normal", ItemOrder: 0, IsHidden: true },
] as never;
const percent: Benefit = {
  BenefitNum: 1,
  BenefitType: "CoInsurance",
  CoverageLevel: "None",
  CovCatNum: 1,
  Percent: 80,
};
const maximum: Benefit = { BenefitNum: 2, BenefitType: "Limitations", CoverageLevel: "Individual", MonetaryAmt: 1500 };
const edit = {
  Plan: { PlanNum: 5, PlanType: "p", GroupName: "Example", CarrierNum: 7, FeeSched: 1, FilingCode: 4 },
  Carrier: { CarrierNum: 7, CarrierName: "Sample Insurance", Phone: "(503)555-0119", ElectID: "EX001" },
  EmployerName: "Example Works",
  Benefits: [percent, maximum],
  SubstitutionLinks: [],
  InsSub: { InsSubNum: 3, Subscriber: 911, SubscriberID: "SI-1", AssignBen: true, DateEffective: "2024-01-01" },
  PatPlan: { PatPlanNum: 9, PatNum: 912, Relationship: "Spouse", Ordinal: 1 },
} as unknown as Schemas["InsPlanEdit"];
const draft = draftOf(edit, schedules);
const opened: Opened = { PlanNum: 5, PatPlanNum: 9, isNewPlan: false, isNewCoverage: false };
const prefs = (all: Record<string, string>) =>
  Object.entries(all).map(([PrefName, ValueString]) => ({ PrefName, ValueString })) as never;
const plain = { InsSubNum: 3, isPicked: false, isBlank: false, ForAll: true, picked: null };

test("the type of a plan is its letter, and PPO with a schedule of fixed benefits is a type of its own", () => {
  expect(planTypeOf(draft)).toBe("ppo");
  const fixed = draftOf({ ...edit, Plan: { ...edit.Plan, CopayFeeSched: 2 } }, schedules);
  expect(planTypeOf(fixed)).toBe("fixed");
  expect(planTypeOf({ ...draft, Plan: { ...draft.Plan, PlanType: "c" } })).toBe("capitation");
});

test("another type asks before it takes the percentages away or sets them", () => {
  expect(typeQuestion(draft, "percentage")).toBeUndefined();
  expect(typeQuestion(draft, "flat")).toContain("clear all percentages");
  expect(changeType(draft, "flat", prefs({})).Benefits).toEqual([maximum]);
  const fixed = changeType(draft, "fixed", prefs({}));
  expect(fixed.Benefits.map((one) => one.Percent)).toEqual([100, undefined]);
  expect([fixed.Plan.PlanType, planTypeOf(fixed)]).toEqual(["p", "fixed"]);
  // From one without percentages there is nothing to clear.
  expect(typeQuestion({ ...draft, Plan: { ...draft.Plan, PlanType: "c" } }, "flat")).toBeUndefined();
});

test("whether claims show the standard fee follows the type only where the practice wants it", () => {
  const on = prefs({ InsDefaultShowUCRonClaims: "1" });
  expect(changeType(draft, "percentage", on).Plan.ClaimsUseUCR).toBe(true);
  expect(changeType(draft, "percentage", prefs({})).Plan.ClaimsUseUCR).toBe(false);
});

test("the Blue Book is for plans of percentages, and a fee schedule of its own takes the plan out of it", () => {
  const book = prefs({ AllowedFeeSchedsAutomate: "2" });
  const percentage = changeType(draft, "percentage", prefs({}));
  expect(canBlueBook(draft, book)).toBe(false);
  expect(canBlueBook(percentage, book)).toBe(true);
  expect(chooseFeeSchedule(percentage, null).Plan.IsBlueBookEnabled).toBe(true);
  expect(chooseFeeSchedule(percentage, 1).Plan.IsBlueBookEnabled).toBe(false);
  expect(chooseFeeSchedule(draft, null).Plan.IsBlueBookEnabled).toBe(false);
});

test("a hidden fee schedule is offered only to the plan that has it", () => {
  expect(schedulesOf(schedules, ["Normal"], null).map((one) => one.text)).toEqual(["Standard"]);
  expect(schedulesOf(schedules, ["Normal"], 3).map((one) => one.text)).toEqual(["Old (hidden)", "Standard"]);
});

test("a new plan begins as the practice wants, and who isn't the subscriber has to say how they are related", () => {
  const fresh = draftOf(
    { ...edit, Plan: { PlanNum: 5 }, PatPlan: { ...edit.PatPlan, Relationship: "Self" } },
    schedules,
  );
  const now = { ...opened, isNewPlan: true, isNewCoverage: true };
  const made = startOf(
    fresh,
    edit,
    now,
    prefs({ InsDefaultPPOpercent: "1", InsDefaultCobRule: "1", InsDefaultAssignBen: "0" }),
  );
  expect(made.Plan).toMatchObject({ PlanType: "p", CobRule: "Standard", ClaimsUseUCR: false });
  expect(made.Sub.AssignBen).toBe(false);
  expect(made.Pat.Relationship).toBeNull();
  const own = { ...fresh, Sub: { ...fresh.Sub, Subscriber: 912 } };
  expect(startOf(own, edit, now, prefs({})).Pat.Relationship).toBe("Self");
  expect(startOf(draft, edit, opened, prefs({ InsDefaultPPOpercent: "1" }))).toEqual(draft);
});

test("what is missing is said before anything is sent", () => {
  const fault = (now: typeof draft, hasFault = false) => faultOf(now, opened, true, hasFault, schedules);
  expect(fault(draft)).toBeUndefined();
  expect(fault(draft, true)).toBe("Please fix data entry errors first.");
  expect(fault({ ...draft, Sub: { ...draft.Sub, SubscriberID: " " } })).toBe("Subscriber ID not allowed to be blank.");
  expect(fault({ ...draft, Carrier: carrierOf(null) })).toBe("Carrier not allowed to be blank.");
  expect(fault({ ...draft, Pat: { ...draft.Pat, Relationship: null } })).toContain("Relationship to Subscriber");
  expect(fault({ ...draft, isFixed: true })).toContain("require a Fixed Benefit Amounts fee schedule");
  expect(fault({ ...draft, Plan: { ...draft.Plan, CanadianPlanFlag: "B" } })).toContain("A, V, N, or blank");
  expect(fault({ ...draft, Plan: { ...draft.Plan, CanadianPlanFlag: "A" } })).toContain("diagnostic code");
});

test("only what was changed is sent, and nothing when nothing was", () => {
  expect(bodyOf(draft, draft, opened, plain)).toBeNull();
  const now = { ...draft, Plan: { ...draft.Plan, GroupNum: "1002" }, Pat: { ...draft.Pat, Ordinal: 2 } };
  expect(bodyOf(now, draft, opened, plain)).toEqual({
    PlanNum: 5,
    PatPlanNum: 9,
    ForAll: true,
    Plan: { GroupNum: "1002" },
    PatPlan: { Ordinal: 2 },
  });
  // From the list of plans there is nobody's coverage.
  const fromList = { ...opened, PatPlanNum: null };
  expect(bodyOf(now, draft, fromList, { ...plain, InsSubNum: null })).not.toHaveProperty("PatPlanNum");
});

test("a new coverage is finished even when nothing was typed, and so is another plan that was picked", () => {
  const made = bodyOf(draft, draft, { ...opened, isNewPlan: true, isNewCoverage: true }, plain);
  expect(made).toMatchObject({ IsNewPlan: true, IsNewPatPlan: true });
  expect(bodyOf(draft, draft, opened, { ...plain, isPicked: true })).toEqual({
    PlanNum: 5,
    PatPlanNum: 9,
    ForAll: true,
  });
});

test("a carrier from the list goes by its number; typed over, its fields go along", () => {
  const other = { CarrierNum: 8, CarrierName: "Example Mutual", Phone: "", ElectID: "EX002" } as never;
  const now = pickCarrier(draft, other);
  const body = bodyOf(now, draft, opened, { ...plain, picked: carrierOf(other) });
  expect(body?.Plan).toEqual({ CarrierNum: 8 });
  expect(body).not.toHaveProperty("Carrier");
  const typed = { ...now, Carrier: { ...now.Carrier, Phone: "(503)555-0120" } };
  expect(bodyOf(typed, draft, opened, { ...plain, picked: carrierOf(other) })?.Carrier).toMatchObject({
    CarrierName: "Example Mutual",
    Phone: "(503)555-0120",
  });
});

test("a blank plan has nothing but its filing code, and always says its carrier", () => {
  const now = blankOf(draft);
  expect(now.Plan).toMatchObject({ GroupName: "", FilingCode: 4, CarrierNum: null });
  expect(now.Sub).toEqual(draft.Sub);
  expect(bodyOf(now, draft, opened, { ...plain, isBlank: true })).toMatchObject({ IsBlankPlan: true, Benefits: [] });
});

test("the payers of an electronic ID are named, and one that nobody has is unknown", () => {
  const ids = [{ PayorID: "EX001", CarrierName: "Sample Insurance" }] as never;
  const carriers = [{ ElectID: "EX009" }] as never;
  expect(payersOf("EX001", ids, carriers)).toEqual({ names: ["Sample Insurance"], isUnknown: false });
  expect(payersOf("EX009", ids, carriers).isUnknown).toBe(false);
  expect(payersOf("EX777", ids, carriers).isUnknown).toBe(true);
  expect(payersOf("", ids, carriers).isUnknown).toBe(false);
});

test("a fee schedule of fixed benefits and the type PPO Fixed Benefit go together, or it isn't saved", () => {
  const fixed = draftOf({ ...edit, Plan: { ...edit.Plan, CopayFeeSched: 2 } }, schedules);
  const fault = (one: typeof draft) => faultOf(one, opened, true, false, schedules);
  expect(fault(fixed)).toBeUndefined();
  const only = /^PPO Fixed Benefits Fee Schedules can only be assigned to PPO Fixed Benefits plan types/;
  expect(fault(changeType(fixed, "ppo", prefs({})))).toMatch(only);
  // A schedule of co-pays is none of fixed benefits: the plan would stay PPO Percentage, with every percentage at 100.
  const copay = { ...draft, Plan: { ...draft.Plan, CopayFeeSched: 1 } };
  expect(fault(copay)).toBeUndefined();
  expect(fault(changeType(copay, "fixed", prefs({})))).toMatch(only);
});

test("rows that a colleague has added, changed and deleted, beside one's own", () => {
  const row = (BenefitNum: number | null, Percent: number): Benefit => ({ ...percent, BenefitNum, Percent });
  const of = (...Benefits: Benefit[]) => ({ ...draft, Benefits });
  const before = of(row(1, 10), row(2, 20), row(3, 30), row(4, 40));
  // Mine: 2 changed, 3 deleted, 4 changed, a new one. Theirs: 1 changed, 4 deleted, 5 added.
  const mine = of(row(1, 10), row(2, 21), row(4, 41), row(null, 99));
  const theirs = of(row(1, 11), row(2, 20), row(3, 30), row(5, 50));
  const found = mergeOf(mine, before, theirs).Benefits.map((one) => [one.BenefitNum ?? null, one.Percent]);
  expect(found).toEqual([
    [1, 11],
    [2, 21],
    [5, 50],
    [null, 41],
    [null, 99],
  ]);
  // After one's own save the new one has its number, and is there once.
  const sent = of(row(1, 10), row(null, 99));
  expect(mergeOf(sent, sent, of(row(1, 10), row(7, 99))).Benefits).toHaveLength(2);
});
