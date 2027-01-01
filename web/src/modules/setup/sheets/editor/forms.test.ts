// SPDX-License-Identifier: AGPL-3.0-or-later
// Forms: boxes that belong together, the choices of a list, the order of the Tab key, what is refused, and what is only said.
import { expect, test } from "vitest";
import type { Draft, FieldDef, Whole } from "./draft";
import {
  alsoOfGroup,
  captionOf,
  choiceFault,
  choicesOf,
  groupOf,
  joinedGroup,
  matesOf,
  mayBeRequired,
  unsigned,
  withAutoNote,
  withChoices,
  withoutTabOrder,
  withTabPlace,
} from "./forms";
import { lyingOn } from "./lying";
import { newBoxes, newField, newInputs, newLists, type SheetKind, whyNotList } from "./offered";
import { fieldFaults } from "./rules";

const def: Draft["def"] = {
  SheetType: "PatientForm",
  FontName: "Arial",
  FontSize: 9,
  Width: 850,
  Height: 1100,
  PageCount: 1,
};
const field = (
  FieldType: NonNullable<FieldDef["FieldType"]>,
  FieldName = "",
  more: Partial<FieldDef> = {},
): FieldDef => ({
  FieldType,
  FieldName,
  FieldValue: "",
  XPos: 50,
  YPos: 50,
  Width: 100,
  Height: 17,
  Language: "",
  ...more,
});
/** Keys a, b, c. */
const draftOf = (fields: readonly FieldDef[], SheetType: Draft["def"]["SheetType"] = "PatientForm"): Draft => ({
  def: { ...def, SheetType },
  items: fields.map((one, at) => ({ key: String.fromCharCode(97 + at), field: one })),
});
const box = (FieldName: string, RadioButtonValue: string, more: Partial<FieldDef> = {}) =>
  field("CheckBox", FieldName, { RadioButtonValue, Width: 11, Height: 11, ...more });
const mine = (group: string, more: Partial<FieldDef> = {}) =>
  field("CheckBox", "misc", { RadioButtonGroup: group, Width: 11, Height: 11, ...more });
const faults = (draft: Draft, base: Whole | null = null) => fieldFaults(draft, base).map(({ text }) => text);

test("boxes belong together by their name, one's own by the group; capitals make no difference, languages do", () => {
  const draft = draftOf([
    box("Gender", "Male"),
    box("gender", "Female"),
    box("Gender", "Male", { Language: "spa" }),
    mine("Smoker"),
    mine("smoker"),
    mine(""),
    box("SameAddress", ""),
  ]);
  const keys = (at: number) => matesOf(draft, draft.items[at]?.field as FieldDef).map(({ key }) => key);
  expect(keys(0)).toEqual(["a", "b"]);
  expect(keys(3)).toEqual(["d", "e"]);
  expect(keys(5)).toEqual([]);
  expect(groupOf(box("SameAddress", ""))).toBeNull();
});

test("required and the caption are the same for a whole group, and a box that joins it takes them over", () => {
  const draft = draftOf([
    mine("Smoker", { IsRequired: true, UiLabelMobile: "Do you smoke?" }),
    mine("Smoker"),
    mine("x"),
  ]);
  const all = alsoOfGroup(draft, new Set(["a"]), { IsRequired: true, UiLabelMobile: "Smoking" });
  expect(all.items.map(({ field: { IsRequired, UiLabelMobile } }) => [IsRequired, UiLabelMobile])).toEqual([
    [true, "Smoking"],
    [true, "Smoking"],
    [undefined, undefined],
  ]);
  // Its place is its own.
  expect(alsoOfGroup(draft, new Set(["a"]), { XPos: 7 })).toBe(draft);
  expect(joinedGroup(draft, mine("SMOKER"))).toMatchObject({ IsRequired: true, UiLabelMobile: "Do you smoke?" });
});

test("who can be made to fill it", () => {
  expect(mayBeRequired(field("InputField", "FName"))).toBe(true);
  expect(mayBeRequired(mine(""))).toBe(true);
  expect(mayBeRequired(box("Gender", "Male"))).toBe(true);
  expect(mayBeRequired(box("SameAddress", ""))).toBe(false);
  expect(mayBeRequired(field("ComboBox"))).toBe(false);
  expect(captionOf("inputMed12")).toBe("Input Medication 12");
  expect(captionOf("Birthdate")).toBe("Birthdate");
});

test("the choices of a list stand in one text, with the one that is chosen at first", () => {
  const list = field("ComboBox", "", { FieldValue: "two;one|two| |three" });
  expect(choicesOf(list)).toEqual({ chosen: "two", options: ["one", "two", "three"] });
  expect(withChoices(list, ["three", "two"])).toBe("two;three|two");
  // What isn't among them can't be chosen.
  expect(withChoices(list, ["one"])).toBe(";one");
  expect(choiceFault("a|b", [])).toMatch(/vertical bar/);
  expect(choiceFault("a;b", [])).toMatch(/semicolon/);
  expect(choiceFault(" one ", ["one"])).toMatch(/already/);
});

test("a place in the Tab order pushes the others on; without one they close up; other languages stay", () => {
  const draft = draftOf([
    field("InputField", "A", { TabOrder: 1 }),
    field("InputField", "B", { TabOrder: 5 }),
    field("InputField", "C"),
    field("InputField", "D", { TabOrder: 1, Language: "spa" }),
    field("StaticText"),
  ]);
  const order = (one: Draft) => one.items.map(({ field: { TabOrder } }) => TabOrder ?? 0);
  expect(order(withTabPlace(draft, "c", 1))).toEqual([2, 3, 1, 1, 0]);
  expect(order(withTabPlace(draft, "c", 99))).toEqual([1, 2, 3, 1, 0]);
  expect(order(withTabPlace(draft, "a", 0))).toEqual([0, 1, 0, 1, 0]);
  expect(withTabPlace(draft, "e", 1)).toBe(draft);
  expect(order(withoutTabOrder(draft, ""))).toEqual([0, 0, 0, 1, 0]);
});

test("what is refused, as the program refuses it", () => {
  const med = (FieldName: string) => field("InputField", FieldName);
  const check = (FieldName: string) => box(FieldName, "N");
  expect(faults(draftOf([box("allergy:Latex", "Y"), box("allergy:Latex", "N")]))).toEqual([]);
  expect(faults(draftOf([box("allergy:Latex", "Y"), box("allergy:Latex", "Y")]))).toEqual([
    "allergy:Latex: It stands there 2 times. Once is right for Yes.",
  ]);
  expect(faults(draftOf([med("inputMed1"), med("inputMed1")]))).toEqual([
    "inputMed1: It stands there 2 times. Once is right.",
  ]);
  // Each has its box, or none has one.
  expect(faults(draftOf([med("inputMed1"), med("inputMed2")]))).toEqual([]);
  expect(faults(draftOf([med("inputMed1"), med("inputMed2"), check("checkMed1")]))).toEqual([
    "inputMed2: Its box checkMed2 is missing. Either each medication has its box, or none has one.",
  ]);
  expect(faults(draftOf([med("State"), med("StateNoValidation")])).join()).toMatch(/State: It can't stand/);
  expect(faults(draftOf([mine("A", { IsRequired: true }), mine("A")])).join()).toMatch(/required all or none/);
  expect(faults(draftOf([field("SigBox", "", { IsRequired: true, IsSigProvRestricted: true })])).join()).toMatch(
    /only providers/,
  );
  expect(faults(draftOf([field("ComboBox", "", { FieldValue: ";" })])).join()).toMatch(/no choices/);
  expect(faults(draftOf([field("InputField", "")])).join()).toMatch(/which field/);
  expect(faults(draftOf([field("InputField", "", withAutoNote(0, ""))])).join()).toMatch(/No auto note/);
  expect(faults(draftOf([box("allergy:", "Y")])).join()).toMatch(/for which one/);
});

test("exams, treatment plans and payment plans have rules of their own", () => {
  const named = field("InputField", "misc", { ReportableName: "Left: jaw" });
  expect(faults(draftOf([named], "ExamSheet")).join()).toMatch(/no colon/);
  expect(faults(draftOf([named]))).toEqual([]);
  expect(faults(draftOf([mine("a;b")], "ExamSheet")).join()).toMatch(/group's name/);
  const two = [field("SigBox"), field("SigBox")];
  expect(faults(draftOf(two, "TreatmentPlan"))).toEqual(["Signature: There are 2 of them, and one is the most here."]);
  expect(faults(draftOf(two, "PaymentPlan"))).toHaveLength(1);
  expect(faults(draftOf(two, "Consent"))).toEqual([]);
  // One in each language.
  expect(faults(draftOf([field("SigBox"), field("SigBox", "", { Language: "spa" })], "TreatmentPlan"))).toEqual([]);
  expect(unsigned(draftOf([field("InputField", "x", { Language: "spa" }), field("SigBox")], "TreatmentPlan"))).toEqual([
    "spa",
  ]);
  const table = field("Grid", "TreatPlanMain", { SheetFieldDefNum: 5 });
  const base = { SheetDef: { ...def, SheetType: "TreatmentPlan" }, Fields: [table] } as Whole;
  expect(faults(draftOf([], "TreatmentPlan"), base).join()).toMatch(/needs its main table/);
  expect(faults(draftOf([table], "TreatmentPlan"), base)).toEqual([]);
});

test("what has stood there for years holds nothing up, until somebody touches it", () => {
  const old = [1, 2].map((SheetFieldDefNum) => box("allergy:Latex", "Y", { SheetFieldDefNum }));
  const base = { SheetDef: def, Fields: old } as Whole;
  expect(faults(draftOf(old), base)).toEqual([]);
  const [first, second] = old as [FieldDef, FieldDef];
  expect(faults(draftOf([first, { ...second, XPos: 90 }]), base)).toHaveLength(1);
});

test("two that print on each other are told, as soon as one of them was placed; lines and pictures aren't meant", () => {
  const welcome = field("StaticText", "", {
    SheetFieldDefNum: 1,
    FieldValue: "Welcome",
    FontName: "Arial",
    FontSize: 9,
    Width: 400,
  });
  const name = field("InputField", "FName", { SheetFieldDefNum: 2 });
  const lying = (fields: readonly FieldDef[], base: readonly FieldDef[] = []) => {
    const draft = draftOf(fields);
    return lyingOn(draft.def, draft.items, { SheetDef: def, Fields: base } as Whole).map((pair) =>
      pair.map(({ key }) => key).join(""),
    );
  };
  expect(lying([welcome, name])).toEqual(["ab"]);
  // It has always stood so.
  expect(lying([welcome, name], [welcome, name])).toEqual([]);
  expect(lying([welcome, { ...name, YPos: 52 }], [welcome, name])).toEqual(["ab"]);
  // Another font size is another place, another caption isn't.
  expect(lying([welcome, { ...name, UiLabelMobile: "x" }], [welcome, name])).toEqual([]);
  // Beside the words, though within the wide place of the text.
  expect(lying([welcome, { ...name, XPos: 300 }])).toEqual([]);
  expect(lying([welcome, { ...name, Language: "spa" }])).toEqual([]);
  expect(lying([welcome, field("Line", "", { Height: 0 }), field("Image", "a.png"), field("Rectangle")])).toEqual([]);
});

test("what can be added to a form, and as what it begins", () => {
  const kind = {
    InputFields: ["FName", "misc"],
    CheckBoxes: [
      { FieldName: "misc", Values: [] },
      { FieldName: "Gender", Values: ["Male", "Female"] },
      { FieldName: "allergy", Values: ["Y", "N"] },
      { FieldName: "checkMed1", Values: ["N"] },
    ],
    ProcedureBoxes: [{ FieldName: "Proc:EX012", Abbreviation: "Varnish", Description: "Made-up varnish" }],
    HiddenWithPublicHealth: ["Hidden list"],
    NeedsSnomed: ["Coded list"],
    HasSnomedCodes: false,
    ComboBoxLists: [{ Name: "Patient Grade", FieldName: "GradeLevel", Options: ["First", "Second"] }],
  } as unknown as SheetKind;
  expect(newBoxes(kind).map(({ text }) => text)).toEqual([
    "One of your own",
    "Gender: Male",
    "Gender: Female",
    "An allergy: Yes",
    "An allergy: No",
    "checkMed1",
    "Varnish, Made-up varnish",
  ]);
  expect(newBoxes(kind)[5]?.more).toMatchObject({ RadioButtonValue: "N" });
  expect(whyNotList(kind, "Hidden list", false)).toBeUndefined();
  expect(whyNotList(kind, "Hidden list", true)).toMatch(/hidden/);
  expect(whyNotList(kind, "Coded list", false)).toMatch(/SNOMED/);
  const allergy = newBoxes(kind)[4];
  expect(newField(def, "CheckBox", allergy?.FieldName, allergy?.more)).toMatchObject({
    FieldName: "allergy:",
    RadioButtonValue: "N",
    UiLabelMobileRadioButton: "No",
    Width: 11,
    Height: 11,
  });
  expect(newInputs(kind).map(({ text }) => text)).toEqual(["FName", "One of your own", "An auto note"]);
  expect(newField(def, "InputField", "FName")).toMatchObject({
    UiLabelMobile: "First Name",
    FontName: "Arial",
    TabOrder: 0,
  });
  const grade = newLists(kind)[1];
  expect(newField(def, "ComboBox", "", grade?.more)).toMatchObject({
    FieldName: "GradeLevel",
    FieldValue: ";First|Second",
    Width: 155,
  });
  expect(newField(def, "SigBox")).toMatchObject({ Width: 364, Height: 81, IsRequired: false });
});
