// SPDX-License-Identifier: AGPL-3.0-or-later
// What shows when, in words, and everything about it that can't be meant so; held against what the page for filling does.
import { expect, test } from "vitest";
import { hiddenIn } from "../rules";
import {
  hangingOn,
  lacksValue,
  marksOf,
  parentsFor,
  signerUse,
  usualValue,
  whenText,
  withCondition,
} from "./conditions";
import type { Item } from "./draft";
import { fieldOf, languagesIn, titleOf } from "./layout";

const item = (FieldType: string, ValueLabel: string, more: object = {}): Item => ({
  key: `${ValueLabel}${JSON.stringify(more)}`,
  field: { FieldType, ValueLabel, Translations: [], ...more } as Item["field"],
});
const under = (ConditionalParent: string, ConditionalValue: string) => ({ ConditionalParent, ConditionalValue });
const smoke = item("CheckBox", "Smoke?");
const kind = item("RadioButtons", "Which?", { PickListVis: "Pipe|Cigar|Other", PickListDb: "||" });
const birth = item("DateField", "Birth date");
const plan = item("InsPick", "Insurance", { PickListVis: "None|New|Existing" });
const leads = [smoke, kind, birth, plan];
const text = (more: object) => item("TextField", "x", more);
const isShown = (one: Item, items: readonly Item[], answers: Record<string, string> = {}) => {
  const fields = items.map((each) => fieldOf(each));
  const given = new Map(items.map((each) => [each.key, answers[each.field.ValueLabel ?? ""] ?? ""]));
  return !hiddenIn(fields, given, { isMinor: false, day: "2027-01-12" }).has(one.key);
};

test("each condition in words", () => {
  const say = (label: string, value: string) => {
    const one = text(under(label, value));
    return whenText(one, [...leads, one]);
  };
  expect(say("Smoke?", "X")).toBe("Shows when “Smoke?” is checked");
  expect(say("Smoke?", "")).toBe("Shows when “Smoke?” isn't checked");
  expect(say("Which?", "Pipe|Cigar|Other")).toBe("Shows when “Which?” is Pipe, Cigar or Other");
  expect(say("Which?", "")).toBe("Shows when “Which?” isn't answered");
  expect(say("Birth date", "<18")).toBe("Shows when the age by “Birth date” is under 18");
  expect(say("Insurance", "New")).toBe("Shows when “Insurance” is New");
  expect(say("{PatientIsMinor}", "")).toBe("Shows only for a patient who is a minor");
  expect(say("Gone", "X")).toMatch(/^Always shows, as this form has no “Gone”/);
  expect(say("", "")).toBe("");
  expect(hangingOn(smoke, [smoke, text(under("Smoke?", "X")), text({})])).toHaveLength(1);
});

/** What is said of this one, and whether it ever shows. */
const marks = (one: Item, ...others: readonly Item[]) => {
  const items = [...leads, ...others, one];
  return marksOf(items)
    .filter(({ key }) => key === one.key)
    .map((mark) => mark.text);
};

test("nothing is said of what is right", () => {
  const right = [text(under("Smoke?", "X")), text(under("Which?", "Pipe")), text(under("Birth date", "> 65"))];
  expect(marksOf([...leads, ...right, text(under("{PatientIsMinor}", ""))])).toEqual([]);
});

test("a parent that isn't there, one's own label, and a value that can't be", () => {
  const orphan = text(under("Gone", "X"));
  expect(marks(orphan)).toEqual([expect.stringMatching(/^Always shows: no check box/)]);
  expect(isShown(orphan, [...leads, orphan])).toBe(true);
  const self = item("CheckBox", "Me", under("Me", "X"));
  expect(marks(self)).toEqual([expect.stringMatching(/hangs on itself/)]);
  expect(isShown(self, [self])).toBe(true);
  const renamed = text(under("Which?", "Snuff"));
  expect(marks(renamed)).toEqual(["Never shows: “Which?” can't be “Snuff”."]);
  for (const answer of ["Pipe", "Cigar", "Other", ""])
    expect(isShown(renamed, [...leads, renamed], { "Which?": answer })).toBe(false);
  expect(marks(text(under("Which?", "Snuff|Pipe")))).toEqual(["“Which?” has no choice “Snuff” any more."]);
  expect(marks(text(under("Birth date", "young")))).toEqual([
    expect.stringMatching(/^Always shows: “young” is no age/),
  ]);
});

test("what hangs on one that never shows never shows either, and a required one is said", () => {
  const lost = item("CheckBox", "Lost", under("Smoke?", "maybe"));
  const below = text({ ...under("Lost", "X"), IsRequired: true });
  expect(marks(below, lost)).toEqual([
    "Never shows, as “Lost” never shows either.",
    "It is required, and nobody ever sees it.",
  ]);
  expect(isShown(below, [...leads, lost, below], { Lost: "X", "Smoke?": "X" })).toBe(false);
});

test("two that hang on each other, and two with the same label", () => {
  const one = item("CheckBox", "One", under("Two", "X"));
  const two = item("CheckBox", "Two", under("One", "X"));
  expect(marks(one, two)).toEqual(["It hangs on a field that hangs on this one."]);
  const again = item("CheckBox", "Smoke?", { ReportableName: "again" });
  expect(marks(text(under("Smoke?", "X")), again)).toEqual([expect.stringMatching(/^2 fields are called “Smoke\?”/)]);
});

test("who signs: by the name for reports, once each, and not hidden while the signature shows", () => {
  const name = text({ ReportableName: " signername " });
  expect(signerUse(name)).toBe("SignerName");
  expect(signerUse(item("CheckBox", "x", { ReportableName: "SignerName" }))).toBeNull();
  expect(signerUse(text({ ReportableName: "Signer" }))).toBeNull();
  const other = item("TextField", "y", { ReportableName: "SignerName" });
  expect(marks(other, name)).toEqual(["“x” is the signer's name already. Only one answer can be."]);
  const box = item("SigBox", "Signature");
  const hidden = text({ ReportableName: "SignerRelationship", ...under("Smoke?", "X") });
  expect(marks(hidden, box)).toEqual([expect.stringMatching(/can be hidden while the signature shows/)]);
  expect(marks(hidden, item("SigBox", "Signature", under("Smoke?", "X")))).toEqual([]);
});

test("a layout in another language: whole texts take the place of the usual ones, and conditions stay as they are", () => {
  const spa = (Translation: string) => ({ Translations: [{ Language: "spa", Translation }] });
  const radio = item("RadioButtons", "Which?", { PickListVis: "A|B", PickListDb: "", ...spa("¿Cuál?|Uno|Dos") });
  expect(fieldOf(radio, "spa")).toMatchObject({
    ValueLabel: "¿Cuál?",
    PickListVis: "Uno|Dos",
    ValueLabelEnglish: "Which?",
    PickListVisEnglish: "A|B",
  });
  // One text too few: then it is as if there were none.
  expect(fieldOf({ ...radio, field: { ...radio.field, ...spa("¿Cuál?|Uno") } }, "spa").ValueLabel).toBe("Which?");
  const child = text(under("Which?", "B"));
  const shown = (answer: string) => {
    const fields = [fieldOf(radio, "spa"), fieldOf(child, "spa")];
    return !hiddenIn(fields, new Map([[radio.key, answer]]), { isMinor: null, day: "2027-01-12" }).has(child.key);
  };
  expect([shown("Dos"), shown("Uno")]).toEqual([true, false]);
  const list = item(
    "MedicationList",
    '{"Title":"Medications","IsCol2Visible":false}',
    spa("Medicinas|M|F|Quitar|Más|Nada"),
  );
  expect(JSON.parse(fieldOf(list, "spa").ValueLabel)).toMatchObject({
    Title: "Medicinas",
    StrNone: "Nada",
    IsCol2Visible: false,
  });
  expect(titleOf(list)).toBe("Medications");
  expect(titleOf(item("PatientList", '{"Label":"Who"}'))).toBe("Who");
  expect(languagesIn([radio.field, list.field, smoke.field])).toEqual(["spa"]);
});

test("a choice without words is called by what is stored for it, as the program does", () => {
  const plain = item("RadioButtons", "Allergic?", {
    PickListVis: "|",
    PickListDb: "Y|N",
    DbLink: "allergy:Made-up pills",
  });
  const child = text(under("Allergic?", "Y"));
  expect(marks(child, plain)).toEqual([]);
  expect(isShown(child, [plain, child], { "Allergic?": "Y" })).toBe(true);
  expect(isShown(child, [plain, child], { "Allergic?": "N" })).toBe(false);
});

test("who can decide: none that hangs on these, nor one whose label isn't its own", () => {
  const child = item("CheckBox", "Child", under("Smoke?", "X"));
  const grandchild = item("CheckBox", "Grandchild", under("Child", "X"));
  const items = [...leads, child, grandchild, item("CheckBox", "")];
  const labels = (...chosen: readonly Item[]) => parentsFor(chosen, items).offered.map((one) => one.field.ValueLabel);
  expect(labels(smoke)).toEqual(["Which?", "Birth date", "Insurance"]);
  expect(labels(grandchild)).toEqual(["Smoke?", "Which?", "Birth date", "Insurance", "Child"]);
  expect(labels(grandchild, kind)).not.toContain("Which?");
  const again = item("CheckBox", "Smoke?", { ReportableName: "again" });
  const both = parentsFor([plan], [...items, again]);
  expect([both.offered.includes(smoke), both.twice]).toEqual([false, ["Smoke?"]]);
  // All that is offered can be set without a mark.
  for (const one of parentsFor([grandchild], items).offered) {
    const value = one === kind ? "Pipe" : usualValue(one);
    const set = withCondition(items, new Set([grandchild.key]), { parent: one.field.ValueLabel ?? "", value });
    expect(marksOf(set)).toEqual([]);
  }
  expect(lacksValue(text(under("Which?", "")), leads)).toBe(true);
  expect(lacksValue(text(under("Smoke?", "")), leads)).toBe(false);
});
