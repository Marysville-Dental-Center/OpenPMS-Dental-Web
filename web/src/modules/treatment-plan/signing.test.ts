// SPDX-License-Identifier: AGPL-3.0-or-later
// Signing a saved plan, the paper of a plan, and the teeth that are typed in Add Procs.
import { expect, test } from "vitest";
import { listsFor, planAnswer, savedAnswer } from "./invented";
import { notKept, paperOf } from "./paper";
import {
  type BoxDraft,
  choiceNote,
  emptyBox,
  optionsOf,
  patientPart,
  signable,
  signBody,
  signedLines,
  staysOpenNote,
} from "./signing";
import { readTeeth } from "./typing";

const crown = planAnswer(4, "Saved", "Crown on 14");
const filling = planAnswer(5, "Saved", "Filling on 14");
const signed = planAnswer(6, "Saved", "Before", { IsSignedByPatient: true, DocNum: 88, IsFileThere: true });
const declined = planAnswer(7, "Saved", "Long ago", {
  DateTDeclined: "2026-06-15T10:00:00-07:00",
  TreatPlanNumChosen: 6,
});
const plans = [planAnswer(2, "Active", "Now"), crown, filling, signed, declined];

test("whether a plan can be signed, and what it says when not", () => {
  const is = (plan: typeof crown, keepsCopy = true) => signable(plan, plans, keepsCopy);
  expect(is(crown)).toEqual({ is: "yes" });
  expect(is(planAnswer(2, "Active", "Now"))).toMatchObject({ is: "no" });
  expect(is(declined)).toEqual({
    is: "no",
    why: "The patient declined this plan on 06/15/2026 and chose Before. To offer it again, save the option again.",
  });
  expect(is(signed)).toMatchObject({ is: "signed", DocNum: 88 });
  expect(is(signed, false)).toEqual({ is: "yes" });
  expect(is({ ...signed, IsFileThere: false })).toMatchObject({ is: "lost" });
  // While the store can't say whether the file is there, nobody is told that it is lost.
  expect(is({ ...signed, IsFileThere: null })).toEqual({ is: "yes" });
});

test("the options are the saved plans that are neither signed nor declined", () => {
  expect(optionsOf(plans, 5).map((plan) => plan.Heading)).toEqual(["Filling on 14", "Crown on 14"]);
  expect(optionsOf(plans, 6).map((plan) => plan.Heading)).toEqual(["Before", "Crown on 14", "Filling on 14"]);
  // What is done already is no choice any more.
  const done = planAnswer(8, "Saved", "Done", { SavedRows: [savedAnswer(60, { IsDone: true })] });
  expect(optionsOf([crown, done], 4)).toEqual([crown]);
  // Nor is what was deleted since, or what a row never had. What is planned stands on the current plans.
  const saved = (TreatPlanNum: number, ...ProcNums: (number | null)[]) =>
    planAnswer(TreatPlanNum, "Saved", `Plan ${TreatPlanNum}`, {
      SavedRows: ProcNums.map((ProcNumOrig, at) => savedAnswer(at + 1, { ProcNumOrig })),
    });
  const now = (...ProcNums: number[]) =>
    planAnswer(2, "Active", "Now", { Rows: ProcNums.map((ProcNum) => ({ ProcNum })) as never });
  const numbers = (all: Parameters<typeof optionsOf>[0], of: number) =>
    optionsOf(all, of).map((one) => one.TreatPlanNum);
  const three = [now(11), saved(4, 11), saved(5, 11, 12), saved(6, 12), saved(7, null)];
  expect(numbers(three, 4)).toEqual([4, 5]);
  expect(staysOpenNote(three, 4)).toBe("");
  // Signing such a one chooses nothing: the others stay open.
  expect(numbers(three, 6)).toEqual([6]);
  expect(staysOpenNote(three, 6)).toContain("declines no other plan");
  expect(staysOpenNote([now(11), saved(6, 12)], 6)).toBe("");
  expect(choiceNote([crown])).toBe("");
  expect(choiceNote([crown, filling])).toContain("the other is marked as declined");
  expect(choiceNote([crown, filling, signed])).toContain("the others are");
});

const stored = {
  TreatPlanNum: 4,
  SignatureText: "",
  SignaturePracticeText: "Dr. Example",
  SignaturePractice: "made up",
};
const untouched = { Patient: emptyBox(""), Practice: emptyBox("Dr. Example") };
const draw = (more: Partial<BoxDraft> = {}): BoxDraft => ({
  ...emptyBox(""),
  strokes: [
    [
      [1, 2],
      [3, 4],
    ],
    [],
  ],
  ...more,
});

test("only a box in which something was done is sent, with the sum that was shown", () => {
  expect(signBody(stored, 53200, untouched, null)).toBeNull();
  expect(signBody(stored, 53200, { ...untouched, Patient: draw({ name: "Ines Demo" }) }, 5, { NoCopy: true })).toEqual({
    Patient: {
      SignatureText: "Ines Demo",
      Strokes: [
        [
          [1, 2],
          [3, 4],
        ],
      ],
      BoxWidth: 362,
      BoxHeight: 79,
    },
    ExpectedPatAmt: 532,
    ClinicNum: 5,
    NoCopy: true,
  });
  const practice = (box: Partial<BoxDraft>) =>
    signBody(stored, 0, { ...untouched, Practice: { ...untouched.Practice, ...box } }, null)?.Practice;
  expect(practice({ isCleared: true })).toEqual({ Clear: true });
  expect(practice({ name: "Dr. Sample" })).toEqual({ SignatureText: "Dr. Sample" });
  expect(practice({ isElectronic: true })).toEqual({ Digital: true });
  // Cleared and drawn anew is a new signature.
  expect(practice({ ...draw(), name: "Dr. Example", isCleared: true })).toMatchObject({ BoxWidth: 362 });
  // There was nothing to clear.
  expect(signBody(stored, 0, { ...untouched, Patient: { ...emptyBox(""), isCleared: true } }, null)).toBeNull();
});

test("the sum is that of the rows, to the cent", () => {
  const rows = [0.1, 0.2, 340].map((PatAmt, at) => savedAnswer(50 + at, { PatAmt }));
  expect(patientPart(planAnswer(4, "Saved", "", { SavedRows: rows }))).toBe(34030);
});

test("afterwards it says what else has changed, and first what a person has to finish", () => {
  expect(signedLines({ DeclinedTreatPlanNums: [5], ChangedTreatPlanNums: [6, 99] }, plans)).toEqual({
    kind: "done",
    lines: ["Signed", "Declined: Filling on 14", "Changed for this one: Before, a saved plan"],
  });
  expect(signedLines({ ChoiceProblem: "Make that plan active.", ArchiveProblem: null }, plans)).toEqual({
    kind: "warning",
    lines: ["The plan is signed.", "Make that plan active."],
  });
});

test("the paper of a signed plan is the copy that was kept, and never drawn anew", () => {
  const none = { is: "none", why: notKept };
  expect(paperOf(signed)).toEqual({ is: "kept", DocNum: 88 });
  expect(paperOf({ ...signed, IsFileThere: false })).toEqual(none);
  expect(paperOf({ ...signed, DocNum: null })).toEqual(none);
  // The practice's signature counts as the patient's.
  expect(paperOf({ ...crown, IsSignedByPractice: true })).toEqual(none);
  expect(paperOf(crown)).toEqual({ is: "drawn" });
  expect(paperOf({ ...crown, TPStatus: "Active" })).toEqual({ is: "drawn" });
});

test("teeth are typed as one, a list or a range, in the practice's numbers", () => {
  const teeth = (text: string, numbering: Parameters<typeof readTeeth>[1] = "universal") =>
    readTeeth(text, numbering).teeth;
  expect(teeth("3")).toEqual(["3"]);
  expect(teeth(" 5,3 4;5 ")).toEqual(["5", "3", "4"]);
  expect(teeth("3 - 5, a-c")).toEqual(["3", "4", "5", "A", "B", "C"]);
  expect(teeth("")).toEqual([]);
  for (const text of ["33", "5-3", "30-c", "3-", "3-4-5", "x"])
    expect(readTeeth(text, "universal").fault).toContain("is no");
  expect(teeth("18, 48", "fdi")).toEqual(["1", "32"]);
  expect(teeth("3", "fdi")).toBeNull();
});

test("the layout says which boxes there are, and who may sign in them", () => {
  const field = (SheetDefNum: number, FieldType: string, FieldName = "", more = {}) => ({
    SheetDefNum,
    FieldType,
    FieldName,
    Language: "",
    IsSigProvRestricted: false,
    CanElectronicallySign: false,
    ...more,
  });
  const fields = [
    field(5, "SigBox"),
    field(5, "OutputText", "SignatureText"),
    field(5, "SigBoxPractice", "Dentist", { IsSigProvRestricted: true, CanElectronicallySign: true }),
    field(6, "SigBox", "Guardian"),
  ];
  const own = { PrefName: "SheetsDefaultTreatmentPlan", ClinicNum: 2, ValueString: "6" };
  const lists = listsFor({ SheetsDefaultTreatmentPlan: "5" }, [], { SheetFieldDefs: fields, ClinicPrefs: [own] });
  expect(lists.signBoxes(null)).toEqual({
    Patient: { label: "Please Sign Here", isForProviders: false, allowsElectronic: false, hasName: true },
    Practice: { label: "Dentist sign here", isForProviders: true, allowsElectronic: true, hasName: false },
  });
  expect(lists.signBoxes(2)).toMatchObject({
    Patient: { label: "Guardian sign here", hasName: false },
    Practice: null,
  });
  // The built-in layout has a box for the patient alone.
  expect(listsFor().signBoxes(1)).toMatchObject({ Patient: { label: "Please Sign Here" }, Practice: null });
  expect([lists.isProvider(2), lists.isProvider(1)]).toEqual([true, false]);
});
