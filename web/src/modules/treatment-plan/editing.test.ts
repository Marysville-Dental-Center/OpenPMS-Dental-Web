// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { EditProcedure, EditWindow } from "./answers";
import {
  draftOf,
  headingFault,
  isLocked,
  isPlanChanged,
  makeActive,
  newPlanBody,
  onPlan,
  planSave,
  rowBody,
  rowDraftOf,
  rowFaults,
  savedDraftOf,
  savedFaults,
  savedPlanBody,
  takeOff,
  takeOn,
  whyNotDeleted,
} from "./editing";
import { savedAnswer } from "./invented";

const procedure = (ProcNum: number, TreatPlanNums: number[], more: Partial<EditProcedure> = {}): EditProcedure => ({
  ProcNum,
  ProcStatus: "TP",
  Priority: null,
  CodeNum: 1,
  ToothNum: "",
  ToothRange: "",
  Surf: "",
  IsLingualClassV: false,
  ProcNumLab: null,
  ProcDate: null,
  AptNum: null,
  AptStatus: null,
  PlannedAptNum: null,
  PlannedAptStatus: null,
  TreatPlanNums,
  ...more,
});
const windowOf = (
  plan: Partial<NonNullable<EditWindow["TreatPlan"]>> | null,
  Procedures: EditProcedure[],
  more: Partial<EditWindow> = {},
): EditWindow => ({
  PatNum: 912,
  TreatPlan: plan && {
    TreatPlanNum: 3,
    TPStatus: "Inactive",
    Heading: "Other",
    Note: "",
    TPType: "Insurance",
    ...plan,
  },
  TreatPlanETag: plan ? '"now"' : null,
  TreatPlanNumUnassigned: null,
  HasDiscountPlan: false,
  Procedures,
  Covers: {} as never,
  ...more,
});
const inactive = windowOf({}, [procedure(1, [3]), procedure(2, [2, 3]), procedure(4, [2], { AptNum: 70 })]);
const saved = (opened: EditWindow, draft: ReturnType<typeof draftOf>, now = opened) => {
  const made = planSave(draftOf(opened), draft, now);
  return made.conflict ? made.conflict : made.Body;
};

test("only one's own changes go into the plan as it is now", () => {
  const draft = takeOff(inactive, takeOn(draftOf(inactive), [4]), [1]).draft;
  expect([...onPlan(inactive, draft)]).toEqual([2, 4]);
  // Meanwhile somebody else has put 5 on and taken 2 off, and 4 was completed.
  const now = windowOf({}, [procedure(1, [3]), procedure(2, [2]), procedure(5, [3])]);
  expect(saved(inactive, draft, now)).toEqual({ ProcNums: [5] });
  expect(planSave(draftOf(inactive), draft, now)).toMatchObject({ etag: '"now"' });
});

test("taking off and putting on again is no change", () => {
  const begun = draftOf(inactive);
  const back = takeOn(takeOff(inactive, begun, [1]).draft, [1]);
  expect([...onPlan(inactive, back)]).toEqual([...onPlan(inactive, begun)]);
  expect(isPlanChanged(begun, begun)).toBe(false);
  expect(isPlanChanged(begun, takeOff(inactive, begun, [1]).draft)).toBe(true);
});

test("words that somebody else changed too are not overwritten; others are left as they are now", () => {
  const draft = { ...draftOf(inactive), Heading: "Mine ", Note: "" };
  expect(saved(inactive, draft, windowOf({ Note: "Theirs" }, []))).toEqual({ Heading: "Mine", ProcNums: [] });
  const both = planSave(draftOf(inactive), draft, windowOf({ Heading: "Theirs" }, []));
  expect(both.conflict).toMatchObject({ fields: ["heading"], theirs: { Heading: "Theirs" } });
  // Both have written the same.
  expect(
    planSave(draftOf(inactive), { ...draft, Heading: "Same" }, windowOf({ Heading: "Same" }, [])).conflict,
  ).toBeNull();
});

test("what is on an appointment stays on the active plan, and comes onto the one that is made active", () => {
  const active = windowOf({ TPStatus: "Active", Heading: "Now" }, [
    procedure(1, [3]),
    procedure(2, [3], { PlannedAptNum: 71 }),
    procedure(4, [], { AptNum: 70 }),
  ]);
  const off = takeOff(active, draftOf(active), [1, 2]);
  expect(off.why).toBe(
    "Not allowed to move procedures to Available Procedures that are attached to a Planned Appointment.",
  );
  expect([...onPlan(active, off.draft)]).toEqual([2, 4]);
  expect(takeOff(active, draftOf(active), [2, 4]).why).toContain("to an Appointment.");
  expect(takeOff(active, draftOf(active), [1]).why).toBe("");

  const draft = makeActive(inactive, draftOf(inactive));
  expect([...onPlan(inactive, draft)]).toEqual([1, 2, 4]);
  expect(saved(inactive, draft)).toEqual({ MakeActive: true, ProcNums: [1, 2, 4] });
});

test("made active, a plan changes only a name that the program gave it", () => {
  const named = (Heading: string, more: Partial<EditWindow> = {}) => {
    const window = windowOf({ Heading }, [], more);
    return makeActive(window, draftOf(window)).Heading;
  };
  expect(named("Inactive Treatment Plan")).toBe("Active Treatment Plan");
  expect(named("With a splint")).toBe("With a splint");
  expect(named("Unassigned", { TreatPlanNumUnassigned: 3 })).toBe("Active Treatment Plan");
});

test("a new plan begins as the practice has it", () => {
  const window = windowOf(null, [procedure(1, [2]), procedure(2, [2])], { HasDiscountPlan: true });
  const draft = takeOn(draftOf(window, "Practice's note"), [2]);
  expect(newPlanBody(912, draft, window)).toEqual({
    PatNum: 912,
    Heading: "Inactive Treatment Plan",
    Note: "Practice's note",
    TPType: "Discount",
    ProcNums: [2],
  });
});

test("a heading is neither empty nor longer than it can be kept", () => {
  expect(headingFault("  ")).toBe("Header name cannot be empty.");
  expect(headingFault("x".repeat(256))).toContain("255");
  expect(headingFault("Now")).toBeNull();
});

const stored = {
  TreatPlanNum: 5,
  DateTP: "2026-12-31",
  Heading: "Crown on 14",
  Note: "",
  Signature: "made up",
  ResponsParty: 913,
  UserNumPresenter: null,
  DocNum: 88,
};

test("of a saved plan only what was changed is sent, and nothing when nothing was", () => {
  const begun = savedDraftOf(stored);
  expect(savedPlanBody(stored, begun)).toBeNull();
  expect(savedPlanBody(stored, { ...begun, Note: "New", ResponsParty: null, UserNumPresenter: 2 })).toEqual({
    Note: "New",
    ResponsParty: 0,
    UserNumPresenter: 2,
  });
  expect(savedPlanBody(stored, { ...begun, clearsSignatures: true, detachesDocument: true })).toEqual({
    ClearSignatures: true,
    DocNum: 0,
  });
  // There is nothing to clear or to detach.
  const plain = { ...stored, Signature: "", DocNum: null };
  expect(savedPlanBody(plain, { ...begun, clearsSignatures: true, detachesDocument: true })).toBeNull();
});

test("a signature holds the plan as it is until it is cleared", () => {
  const begun = savedDraftOf(stored);
  expect(isLocked(stored, begun)).toBe(true);
  expect(isLocked(stored, { ...begun, clearsSignatures: true })).toBe(false);
  expect(isLocked({ ...stored, Signature: "", SignaturePractice: "made up" }, begun)).toBe(true);
  expect(whyNotDeleted(stored, begun)).toBe("Clear the signature first.");
  expect(whyNotDeleted(stored, { ...begun, clearsSignatures: true })).toContain("Save first");
  expect(whyNotDeleted({ ...stored, Signature: "" }, begun)).toBeUndefined();
  expect(savedFaults({ ...begun, DateTP: null, Heading: "" })).toEqual({
    DateTP: "Please enter a date first.",
    Heading: "Header name cannot be empty.",
  });
});

test("a row sends only what was changed, and no amount follows another", () => {
  const row = savedAnswer(50, { FeeAmt: 230.1, PatAmt: 60, FeeAllowed: -1, Priority: 11, Prognosis: "Good" });
  const begun = rowDraftOf(row);
  expect(begun).toMatchObject({ FeeAmt: 23010, FeeAllowed: null, Priority: 11, ProcCode: "EX001" });
  expect(rowBody(row, begun)).toBeNull();
  expect(rowBody(row, { ...begun, FeeAmt: 23005, PatAmt: null, Priority: null, FeeAllowed: 0 })).toEqual({
    FeeAmt: 230.05,
    PatAmt: 0,
    Priority: null,
    FeeAllowed: 0,
  });
  expect(rowBody(savedAnswer(51, { FeeAllowed: 200 }), { ...rowDraftOf(savedAnswer(51)), FeeAllowed: null })).toEqual({
    FeeAllowed: -1,
  });
  expect(rowFaults({ ...begun, ProcCode: "x".repeat(16), Descript: "x".repeat(255) })).toEqual({
    ProcCode: "No more than 15 characters.",
  });
});
