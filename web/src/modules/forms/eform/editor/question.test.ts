// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { marksOf } from "./conditions";
import type { FieldDef, Item } from "./draft";
import { fieldFaults } from "./faults";
import { type FieldKind, type Link, linkOf } from "./kinds";
import {
  followersOfChoice,
  followersOfLabel,
  hasOwnChoices,
  keptRows,
  newField,
  rowsOf,
  withAutoImport,
  withInsuranceFields,
  withLabel,
  withLink,
  withPercent,
  withPulled,
  withReportableName,
  withRows,
  withSigner,
  withUse,
  withWords,
} from "./question";

const item = (key: string, field: Partial<FieldDef>): Item => ({ key, field: { Translations: [], ...field } });
const smoke = item("smoke", {
  FieldType: "RadioButtons",
  ValueLabel: "Do you smoke?",
  PickListVis: "Yes|No|Now and then",
  PickListDb: "||",
  Translations: [{ Language: "spa", Translation: "¿Fuma?|Sí|No|A veces" }],
});
const much = item("much", {
  FieldType: "TextField",
  ValueLabel: "How much?",
  ConditionalParent: "Do you smoke?",
  ConditionalValue: "Yes|Now and then",
});
const other = item("other", { FieldType: "CheckBox", ValueLabel: "Other" });
const hers = item("hers", { FieldType: "TextField", ConditionalParent: "Other", ConditionalValue: "X" });
const items = [smoke, much, other, hers];
const parents = (all: readonly Item[]) => all.map(({ field }) => field.ConditionalParent ?? "");
/** As somebody types it, letter for letter or in leaps. */
const typed = (texts: readonly string[], of = smoke, all: readonly Item[] = items) => {
  let now = { items: all, followers: followersOfLabel(all, of) };
  for (const text of texts) now = withLabel(now.items, of.key, text, now.followers);
  return now.items;
};

test("what hangs on a field by its label goes along, also by way of nothing and of another one's label", () => {
  expect(parents(typed(["Do you smoke"]))).toEqual(["", "Do you smoke", "", "Other"]);
  expect(parents(typed(["", "S", "Smoker"]))).toEqual(["", "Smoker", "", "Other"]);
  // On the way it is called like another one: what hangs on that one stays there.
  expect(parents(typed(["Other", "Others smoke"]))).toEqual(["", "Others smoke", "", "Other"]);
  // Left empty they keep the old name, and are marked; nothing shows always without a word.
  const left = typed(["Smoker", ""]);
  expect(parents(left)).toEqual(["", "Smoker", "", "Other"]);
  expect(marksOf(left).map(({ key }) => key)).toEqual(["much"]);
  expect(parents(typed(["{PatientIsMinor}"]))[1]).toBe("Do you smoke?");
});

test("of two with the same label nobody can say on which a field hangs: then it stays as it is", () => {
  const twin = { ...smoke, key: "twin" };
  expect(parents(typed(["Smoker"], smoke, [...items, twin]))[1]).toBe("Do you smoke?");
});

test("another word for a choice goes into the conditions that name it", () => {
  const say = (texts: readonly string[], at: number) => {
    let now = { items: items as readonly Item[], followers: followersOfChoice(items, smoke, at) };
    for (const text of texts) now = withWords(now.items, "smoke", at, text, now.followers);
    return now.items;
  };
  expect(say(["", "S", "Sometimes"], 2)[1]?.field.ConditionalValue).toBe("Yes|Sometimes");
  expect(say(["Never"], 1)[1]?.field.ConditionalValue).toBe("Yes|Now and then");
  // The sign that stands between two of them can't be in one.
  expect(say(["Y|es"], 0)[0]?.field.PickListVis).toBe("Yes|No|Now and then");
});

test("choices that move, come and go take their texts in other languages along", () => {
  const [yes, no, some] = keptRows(smoke.field);
  if (!yes || !no || !some) throw new Error("three");
  const moved = withRows(smoke.field, [no, { shown: "Seldom", stored: "", from: null }, yes]);
  expect(moved).toMatchObject({ PickListVis: "No|Seldom|Yes", PickListDb: "||" });
  expect(moved.Translations[0]?.Translation).toBe("¿Fuma?|No|Seldom|Sí");
  // What nobody has translated yet follows its word.
  const spoken = withRows(moved, [no, { shown: "Rarely", stored: "", from: 1 }]);
  expect(spoken.Translations[0]?.Translation).toBe("¿Fuma?|No|Rarely");
  // One that wasn't whole stays as it is.
  const torn = { ...smoke.field, Translations: [{ Language: "spa", Translation: "¿Fuma?|Sí" }] };
  expect(withRows(torn, [yes, no]).Translations).toEqual(torn.Translations);
  expect(rowsOf({ Translations: [] })).toEqual([]);
  expect(rowsOf({ PickListVis: "|", PickListDb: "Y|N", Translations: [] })).toEqual([
    { shown: "", stored: "Y" },
    { shown: "", stored: "N" },
  ]);
});

const link = (DbLink: string, more: Partial<Link> = {}): Link => ({
  ...{ DbLink, Label: "", NeedsName: false, Choices: [], StoredValues: [] },
  ...{ CanAutoImport: false, CanPrefillFromGuar: false, CanBeRequired: true, ...more },
});
const gender = link("Gender", {
  Label: "Gender",
  Choices: [
    { Shown: "Male", Stored: "Male" },
    { Shown: "Nonbinary", Stored: "Other" },
  ],
  StoredValues: ["Male", "Female", "Other"],
  CanAutoImport: true,
});
const allergy = link("allergy:", { NeedsName: true, CanBeRequired: false });

test("another link brings its choices and its label, and takes away what it doesn't allow", () => {
  const bare: FieldDef = { FieldType: "RadioButtons", Translations: [] };
  const linked = withLink(bare, gender, "", false);
  expect(linked).toMatchObject({
    DbLink: "Gender",
    ValueLabel: "Gender",
    PickListVis: "Male|Nonbinary",
    PickListDb: "Male|Other",
  });
  expect(hasOwnChoices(linked, gender)).toBe(false);
  expect(hasOwnChoices({ ...linked, PickListVis: "Man|Nonbinary" }, gender)).toBe(true);
  // What was stored for a choice by another link is nothing for this one.
  const kept = withLink({ ...bare, PickListVis: "Yes|Male", PickListDb: "Y|Male" }, gender, "", true);
  expect(kept).toMatchObject({ PickListVis: "Yes|Male", PickListDb: "|Male" });
  const full = { ...linked, AutoImport: true, IsRequired: true, ValueLabel: "Mine" };
  expect(withLink(full, allergy, "Latex", true)).toMatchObject({
    ...{ DbLink: "allergy:Latex", ValueLabel: "Mine", AutoImport: false, IsRequired: false },
  });
  expect(withLink({ FieldType: "CheckBox", Translations: [] }, allergy, "Latex", false).ValueLabel).toBe("Latex");
  const of: FieldKind = { FieldType: "RadioButtons", New: {}, Links: [link(""), gender, allergy] };
  const named = (DbLink: string) => linkOf(of, { DbLink, Translations: [] })?.DbLink;
  expect(["", "Gender", "allergy:Latex", "Gone"].map(named)).toEqual(["", "Gender", "allergy:", undefined]);
});

test("what imports by itself is required, but for a check box", () => {
  const made = (FieldType: NonNullable<FieldDef["FieldType"]>) =>
    withAutoImport({ FieldType, Translations: [] }, true).IsRequired;
  expect([made("TextField"), made("RadioButtons"), made("CheckBox")]).toEqual([true, true, false]);
  expect(withAutoImport({ FieldType: "TextField", IsRequired: true, Translations: [] }, false).IsRequired).toBe(true);
});

test("used as the signer's name, and the name for reports, are one and the same", () => {
  const box: FieldDef = { FieldType: "TextField", ReportableName: "mine", Translations: [] };
  expect(withUse(box, null).ReportableName).toBe("mine");
  const signs = withUse(box, "SignerName");
  expect(signs.ReportableName).toBe("SignerName");
  expect(withUse(signs, null).ReportableName).toBe("");
  expect(withReportableName(box, " signerrelationship ").ReportableName).toBe("SignerRelationship");
  expect(withReportableName(box, "Signer").ReportableName).toBe("Signer");
});

test("who signs in a box stands at the end of its name for reports", () => {
  const box: FieldDef = { FieldType: "SigBox", ValueLabel: "Dentist", Translations: [] };
  const two = (first: FieldDef) => marksOf([{ key: "a", field: first }, item("b", { FieldType: "SigBox" })]);
  expect(two(box).map(({ key }) => key)).toEqual(["a"]);
  // Letter by letter as in the Windows app.
  expect(two(box)[0]?.text).toBe(
    "Two or more signature boxes, and none is the practice's: the patient will be asked to sign all of them.",
  );
  const dentist = withSigner(box, "dentist");
  expect(dentist.ReportableName).toBe("form_dentist_signature");
  expect(two(dentist)).toEqual([]);
  expect(marksOf([{ key: "a", field: box }])).toEqual([]);
  // The beginning of a name is the practice's own.
  const named = { ...box, ReportableName: "Consent_Witness_Signature" };
  expect(withSigner(named, "staff").ReportableName).toBe("Consent_staff_signature");
  expect(withSigner(named, null).ReportableName).toBe("");
  expect(withSigner({ ...box, ReportableName: "mine" }, null).ReportableName).toBe("mine");
});

test("a row has one kind of width, and a field is as wide as it is pulled", () => {
  const row = [
    item("a", { FieldType: "TextField", Width: 100 }),
    item("b", { FieldType: "TextField", IsHorizStacking: true, Width: 50 }),
    item("c", { FieldType: "TextField" }),
  ];
  expect(withPercent(row, "b", true).map(({ field }) => field.IsWidthPercentage ?? false)).toEqual([true, true, false]);
  const pulled = (key: string, width: number, all: readonly Item[] = row) =>
    withPulled(all, key, { width, row: 400, letter: 16, isAlone: key === "c" }).find((one) => one.key === key)?.field
      .Width;
  // 160 on the screen are 10 letters, and those 115 of the program's units.
  expect([pulled("a", 160), pulled("a", 1), pulled("a", 900)]).toEqual([115, 20, 290]);
  expect([pulled("c", 395), pulled("c", 200)]).toEqual([0, 145]);
  expect(pulled("a", 100, withPercent(row, "a", true))).toBe(25);
});

test("a new one has the border that most of the form have, and a signature none", () => {
  const framed = [item("a", { FieldType: "TextField", Border: "ThreeD" })];
  const made = (FieldType: FieldKind["FieldType"], all: readonly Item[]) => newField(FieldType, all, { Width: 70 });
  expect(made("TextField", framed)).toMatchObject({
    FieldType: "TextField",
    Border: "ThreeD",
    Width: 70,
    FontScale: 100,
  });
  expect(made("SigBox", framed).Border).toBe("None");
  expect(made("TextField", []).Border).toBe("None");
});

test("what can't be saved is said at the field, and what was there before is nobody's fault now", () => {
  const faults = (now: Partial<FieldDef>, was?: Partial<FieldDef>) =>
    fieldFaults(
      { def: {}, items: [item("a", { EFormFieldDefNum: 1, ValueLabel: "A", ...now })] },
      { def: {}, fields: was ? [{ EFormFieldDefNum: 1, Translations: [], ...was }] : [] },
    ).map(({ text }) => text);
  expect(faults({ FieldType: "RadioButtons", PickListVis: "One", PickListDb: "" })).toEqual([
    "“A” needs at least two choices.",
  ]);
  expect(faults({ FieldType: "CheckBox", DbLink: "allergy:" })).toEqual(["Choose the allergy to which “A” belongs."]);
  expect(faults({ FieldType: "TextField", FontScale: 20 })).toEqual([
    "FontScale of “A”: A whole number from 50 to 300.",
  ]);
  expect(faults({ FieldType: "TextField", FontScale: 20 }, { FontScale: 20 })).toEqual([]);
  expect(faults({ FieldType: "TextField", ValueLabel: "{PatientIsMinor}" })[0]).toMatch(/can't be a label/);
});

test("one choice without words beside others is marked, and none with words is meant so", () => {
  const radio = (PickListVis: string) =>
    marksOf([item("a", { FieldType: "RadioButtons", ValueLabel: "A", PickListVis })]);
  expect(radio("Yes||No|").map(({ text }) => text)).toEqual(["Choices 2 and 4 of “A” have no words."]);
  expect(radio("|")).toEqual([]);
});

test("the same place in the chart twice is marked, but not where another condition holds", () => {
  const mail = (key: string, more: Partial<FieldDef> = {}) =>
    item(key, { FieldType: "TextField", DbLink: "Email", ...more });
  expect(marksOf([mail("a"), mail("b")]).map(({ key }) => key)).toEqual(["b"]);
  expect(marksOf([other, mail("a"), mail("b", { ConditionalParent: "Other", ConditionalValue: "X" })])).toEqual([]);
});

test("the questions about a new insurance hang on the answer New of the one that was added", () => {
  const pick = newField("InsPick", []);
  expect(pick).toMatchObject({ ValueLabel: "Primary Insurance", DbLink: "ins1PlanFromList" });
  const [subscriber, carrier] = withInsuranceFields(
    pick,
    [
      { FieldType: "PatientList", IsRequired: true },
      { FieldType: "TextField", DbLink: "ins1CarrierName", ValueLabel: "Insurance Carrier" },
    ],
    [],
  );
  expect(subscriber).toMatchObject({ ValueLabel: '{"Label":"Subscriber"}', IsRequired: true, ConditionalValue: "New" });
  expect(carrier).toMatchObject({ DbLink: "ins1CarrierName", ConditionalParent: "Primary Insurance" });
  // Both places are asked about.
  const items = ["ins1PlanFromList", "ins2PlanFromList"].map((DbLink) =>
    item(DbLink, { FieldType: "InsPick", DbLink }),
  );
  expect(newField("InsPick", items)).toMatchObject({ ValueLabel: "Insurance" });
  expect(newField("InsPick", items).DbLink).toBeUndefined();
});
