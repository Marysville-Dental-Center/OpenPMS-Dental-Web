// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, test } from "vitest";
import type { Schemas } from "../../../api/types";
import { shortDate } from "../../../ui/dates";
import { entry, listsOf, payment, procedure } from "../testing";
import { asksUnearned, begin, closed, messagesOf, next, othersDone, unearnedDone } from "./making";
import { chooseProcedures, coveragesOf, type Estimate, firstBody, type Wanted } from "./new-claim";
import { choosePlan, planRows } from "./other-plan";

const houses = { ClearinghouseDefaultDent: "1" };
const plan = (InsSubNum: number, Ordinal: number, IsMedical = false) => ({
  PatPlan: { PatPlanNum: InsSubNum, InsSubNum, Ordinal },
  InsSub: { InsSubNum },
  InsPlan: { PlanNum: InsSubNum, IsMedical },
  Carrier: {},
});
const covered = (...Items: ReturnType<typeof plan>[]) => coveragesOf({ PatNum: 1, Insurance: [{ PatNum: 1, Items }] });
const two = covered(plan(72, 2), plan(71, 1));
const waits = (ProcNum: number, InsSubNum = 71, more: Partial<Estimate> = {}): Estimate => ({
  ProcNum,
  InsSubNum,
  Status: "Estimate",
  ...more,
});

const wanted = (more: Partial<Wanted> = {}): Wanted => ({
  kind: "New",
  PatNum: 1,
  name: "Ines Demo",
  selected: [],
  shown: [procedure(1), procedure(2), procedure(3)],
  coverages: two,
  estimates: [waits(1), waits(2), waits(3)],
  lists: listsOf({ prefs: houses }),
  ...more,
});
const ProcNums = (more: Partial<Wanted>) => {
  const chosen = chooseProcedures(wanted(more));
  return "refusal" in chosen ? chosen.refusal : chosen.ProcNums;
};
const first = "Please select procedures first.";

describe("which procedures", () => {
  test("nothing selected: those with an amount that a plan still waits for", () => {
    const shown = [
      procedure(1, {}, { Charge: 0 }),
      procedure(2),
      procedure(3),
      procedure(4),
      procedure(5, {}, { PatNum: 2 }),
      payment(9),
    ];
    const estimates = [
      waits(1),
      waits(2, 71, { Status: "NotReceived" }),
      waits(3),
      waits(4, 71, { NoBillIns: true }),
      waits(5),
    ];
    expect(ProcNums({ shown, estimates })).toEqual([3]);
    // On the claim of the first plan already, and the second still waits.
    expect(ProcNums({ shown, estimates: [...estimates, waits(2, 72)] })).toEqual([2, 3]);
    expect(ProcNums({ shown, estimates: [] })).toBe(first);
  });

  test("what is selected goes along, also without an amount; the entries of the menu look for nothing", () => {
    expect(ProcNums({ selected: [procedure(1, {}, { Charge: 0 })], estimates: [] })).toEqual([1]);
    for (const kind of ["Primary", "Secondary", "Other"] as const) {
      expect(ProcNums({ kind })).toBe(first);
      expect(ProcNums({ kind, selected: [procedure(2)] })).toEqual([2]);
    }
    expect(ProcNums({ selected: [procedure(1), payment(2)] })).toBe("You can only select procedures.");
    // The family is shown, and one row is somebody else's.
    expect(ProcNums({ selected: [procedure(1), procedure(5, {}, { PatNum: 2 })] })).toBe(
      "These procedures are not all Ines Demo's. Choose only theirs, or choose the other patient first.",
    );
  });

  test("a medical claim takes what has a medical code", () => {
    const coverages = covered(plan(71, 1), plan(73, 2, true));
    const shown = [procedure(1), procedure(2, { IsMedical: true })];
    const estimates = [waits(1, 73), waits(2, 73)];
    expect(ProcNums({ kind: "Medical", coverages, shown, estimates })).toEqual([2]);
    expect(ProcNums({ kind: "Medical" })).toBe("Patient does not have medical insurance.");
    // Without a dental plan New Claim looks at the medical one.
    expect(ProcNums({ coverages: covered(plan(73, 1, true)), shown, estimates })).toEqual([1, 2]);
  });

  test("without a plan, or without the one that is asked for", () => {
    const selected = [procedure(1)];
    expect(ProcNums({ coverages: covered() })).toBe("Patient does not have insurance.");
    expect(ProcNums({ kind: "Secondary", selected, coverages: covered(plan(71, 1)) })).toBe(
      "Patient does not have secondary insurance.",
    );
    expect(ProcNums({ kind: "Primary", selected, coverages: covered(plan(73, 1, true)) })).toBe(
      "The patient does not have any dental insurance plans.",
    );
    expect(ProcNums({ lists: listsOf() })).toBe("No default dental clearinghouse defined.");
    expect(ProcNums({ lists: listsOf({ prefs: { ...houses, ShowFeatureMedicalInsurance: "1" } }) })).toBe(
      "No default medical clearinghouse defined.",
    );
  });

  test("two rows of one plan are named, and no claim is made", () => {
    const twice = [waits(1), waits(1, 71, { Status: "NotReceived" }), waits(2), waits(2, 72)];
    expect(ProcNums({ selected: [procedure(1, { ToothNum: "3" }), procedure(2)], estimates: twice })).toBe(
      [
        "Procedures with multiple claimprocs for the same insurance found: 1",
        "  EX001 Made-up filling",
        "The above procedures need to have the duplicate claimprocs deleted before creating a claim.",
      ].join("\n"),
    );
    // A preauthorization and a supplemental payment belong there.
    const fine = [waits(1), waits(1, 71, { Status: "Preauth" }), waits(1, 71, { IsOverpay: true })];
    expect(ProcNums({ selected: [procedure(1)], estimates: fine })).toEqual([1]);
  });

  test("in Canada the first seven, with the lab fees among them", () => {
    const lists = listsOf({ prefs: { ...houses, LanguageAndRegion: "en-CA" } });
    const eight = [1, 2, 3, 4, 5, 6, 7, 8].map((ProcNum) => procedure(ProcNum));
    const selected = [...eight.slice(0, 2), procedure(20, { ProcNumLab: 2 }), ...eight.slice(2)];
    const chosen = chooseProcedures(wanted({ selected, lists }));
    expect(chosen).toEqual({
      ProcNums: [1, 2, 20, 3, 4, 5, 6, 7],
      note: "Only the first 7 procedures will be selected. You will need to create another claim for the remaining procedures.",
    });
  });
});

describe("what is sent", () => {
  const of = (kind: Wanted["kind"], other?: Parameters<typeof firstBody>[2]) =>
    firstBody({ kind, PatNum: 1 }, [11, 12], other);
  const all = { PatNum: 1, ProcNums: [11, 12], Source: "Account" };

  test("each kind", () => {
    expect(of("New")).toEqual({ ...all, ClaimType: "P", Step: "Lead", PickMedicalClaim: true });
    expect(of("Primary")).toEqual({ ...all, ClaimType: "P", Step: "Lead", PickMedicalClaim: false });
    expect(of("Secondary")).toEqual({ ...all, ClaimType: "S" });
    expect(of("Medical")).toEqual({ ...all, ClaimType: "Med" });
    expect(of("Other")).toBeUndefined();
    const other = { PlanNum: 61, InsSubNum: 71, PatRelat: "Spouse" } as const;
    expect(of("Other", other)).toEqual({ ...all, ClaimType: "Other", ...other });
  });

  const made = (...numbers: number[]) => ({ Claims: numbers.map((ClaimNum) => ({ ClaimNum })) });
  const start = (kind: Wanted["kind"], claims: number[], isCanada = false) =>
    begin(kind, of(kind) ?? { PatNum: 1, ProcNums: [], ClaimType: "Other" }, made(...claims), two, { isCanada });

  test("New Claim: the first opens, then Unearned, then the others", () => {
    let making = start("New", [14]);
    expect(next(making)).toEqual({ do: "open", ClaimNum: 14 });
    making = closed(making, 14, { isSaved: true });
    expect(next(making)).toEqual({ do: "unearned", ClaimNum: 14 });
    making = unearnedDone(making);
    expect(next(making)).toEqual({ do: "others", body: { ...all, ClaimType: "P", Step: "Others", LeadClaimNum: 14 } });
    expect(next(othersDone(making))).toEqual({ do: "nothing" });
  });

  test("canceled: nothing more is made or asked", () => {
    expect(next(closed(start("New", [14]), 14, { isSaved: false }))).toEqual({ do: "nothing" });
  });

  test("several first claims open in turn; the first that is saved leads", () => {
    let making = closed(start("New", [14, 15]), 14, { isSaved: false });
    expect(next(making)).toEqual({ do: "open", ClaimNum: 15 });
    making = closed(making, 15, { isSaved: true });
    expect(next(making)).toEqual({ do: "unearned", ClaimNum: 15 });
  });

  test("one kind alone, one plan alone, and Canada: no others", () => {
    for (const making of [start("Primary", [14]), start("Secondary", [14]), start("New", [14], true)])
      expect(next(unearnedDone(closed(making, 14, { isSaved: true })))).toEqual({ do: "nothing" });
  });

  test("Unearned is asked about only when there is some and the patient owes a part", () => {
    expect(asksUnearned(true, 50, 20)).toBe(true);
    expect(asksUnearned(false, 50, 20)).toBe(false);
    expect(asksUnearned(true, 0, 20)).toBe(false);
    expect(asksUnearned(true, 50, 0)).toBe(false);
  });

  test("what the API says along with it", () => {
    const answer = { Claims: [], Messages: ["A note."], ErrorText: "No plan.", ErrorTitle: "Tertiary Claim Error" };
    expect(messagesOf(answer)).toEqual([
      { kind: "danger", text: "Tertiary Claim Error: No plan." },
      { kind: "info", text: "A note." },
    ]);
    expect(messagesOf({ Claims: [] })).toEqual([]);
  });
});

describe("Create New Claim", () => {
  const sub = (InsSubNum: number, more = {}) =>
    ({
      InsSubNum,
      PlanNum: InsSubNum - 10,
      SubscriberName: { LName: "Sample", FName: "Ben" },
      CarrierName: "Example Dental",
      DateEffective: "2024-01-01",
      DateTerm: null,
      IsOfPatient: true,
      IsPlanGone: false,
      ...more,
    }) as Schemas["InsPlansToChoose"]["InsSubs"][number];
  const choices = {
    PatNum: 1,
    PatPlans: [
      { PatPlanNum: 1, Ordinal: 1, InsSubNum: 72, Relationship: "Spouse" },
      { PatPlanNum: 2, Ordinal: 3, InsSubNum: 71, Relationship: "Self" },
    ],
    InsSubs: [sub(70, { IsOfPatient: false }), sub(71), sub(72)],
  } as unknown as Schemas["InsPlansToChoose"];

  test("the patient's own plans first, those of the family on request", () => {
    expect(planRows(choices, { hasUnused: false }).map(({ key, use }) => [key, use])).toEqual([
      [72, "Pri"],
      [71, "Other"],
    ]);
    expect(planRows(choices, { hasUnused: true }).at(-1)).toMatchObject({
      key: 70,
      use: "Not Used",
      subscriber: "Sample, Ben",
      effective: shortDate("2024-01-01"),
      term: "",
    });
  });

  test("it needs a plan that is there, and a relationship", () => {
    expect(choosePlan(undefined, "Self")).toEqual({ refusal: "Please select a plan first." });
    expect(choosePlan(sub(71), undefined)).toEqual({ refusal: "Please select a relationship first." });
    expect(choosePlan(sub(71, { IsPlanGone: true }), "Self")).toHaveProperty("refusal");
    expect(choosePlan(sub(71), "Child")).toEqual({ other: { PlanNum: 61, InsSubNum: 71, PatRelat: "Child" } });
  });
});

test("a patient without an entry", () => {
  expect(ProcNums({ shown: [], selected: [] })).toBe(first);
  expect(ProcNums({ shown: [entry("Statement")], selected: [] })).toBe(first);
});
