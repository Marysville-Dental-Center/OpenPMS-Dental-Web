// SPDX-License-Identifier: AGPL-3.0-or-later
// What is filled in on a form: boxes that belong together, the choices of a list, the order of the Tab key, and what has to be right before a form is saved
// (FormSheetFieldInput, …CheckBox, …ComboBox, …SigBox, and ValidateInOK of FormSheetDefEdit.cs).
import type { Draft, FieldDef, Item } from "./draft";

const languageOf = ({ Language }: FieldDef): string => Language ?? "";
const small = (text: string | undefined): string => (text ?? "").toLowerCase();

// ---- Boxes that belong together ----------------------------------------------------------------------------------------------------------

/** A box of the practice's own, whose group and name it gives itself. */
export const own = "misc";
/** Allergies and problems go by their name, and have a box for Yes and one for No. */
const medical = /^(allergy|problem):/;
export const isMedical = ({ FieldName = "" }: FieldDef): boolean => medical.test(FieldName);

/** What the boxes of one group have alike; `null` for a box that stands alone. Capitals make no difference, as in the program. */
export function groupOf({ FieldType, FieldName, RadioButtonGroup, RadioButtonValue }: FieldDef): string | null {
  if (FieldType !== "CheckBox") return null;
  if (RadioButtonGroup) return `${small(FieldName)}\n${small(RadioButtonGroup)}`;
  return RadioButtonValue && small(FieldName) !== own ? small(FieldName) : null;
}
/** The others of its group, in its language. */
export function matesOf({ items }: Draft, field: FieldDef): readonly Item[] {
  const group = groupOf(field);
  return group === null
    ? []
    : items.filter((one) => languageOf(one.field) === languageOf(field) && groupOf(one.field) === group);
}
/** What all boxes of a group have alike: required all or none, and one caption. */
const shared = ["IsRequired", "UiLabelMobile"] as const;
/** What is set of some fields, and with it of the boxes that belong to them. */
export function alsoOfGroup(draft: Draft, keys: ReadonlySet<string>, to: Partial<FieldDef>): Draft {
  const common = Object.fromEntries(shared.flatMap((name) => (name in to ? [[name, to[name]]] : [])));
  if (Object.keys(common).length === 0) return draft;
  const mates = new Set(
    draft.items.filter(({ key }) => keys.has(key)).flatMap(({ field }) => matesOf(draft, field).map(({ key }) => key)),
  );
  return {
    ...draft,
    items: draft.items.map((item) => (mates.has(item.key) ? { ...item, field: { ...item.field, ...common } } : item)),
  };
}
/** A box that joins a group takes over what the group has alike. */
export function joinedGroup(draft: Draft, field: FieldDef): FieldDef {
  const [mate] = matesOf(draft, field).filter((one) => one.field !== field);
  return mate
    ? { ...field, IsRequired: mate.field.IsRequired ?? false, UiLabelMobile: mate.field.UiLabelMobile ?? "" }
    : field;
}
/** The names of one's own groups, for the next box. */
export const groupNames = ({ items }: Draft): readonly string[] => [
  ...new Set(items.flatMap(({ field }) => (field.FieldType === "CheckBox" && field.RadioButtonGroup) || [])),
];

/** Whether somebody can be made to fill it. A list, and a box of the program's that stands alone, never. */
export function mayBeRequired(field: FieldDef): boolean {
  const { FieldType, FieldName } = field;
  if (FieldType === "CheckBox") return small(FieldName) === own || isMedical(field) || groupOf(field) !== null;
  return FieldType === "InputField" || FieldType === "SigBox" || FieldType === "SigBoxPractice";
}

// ---- Captions ----------------------------------------------------------------------------------------------------------------------------

const captions: Readonly<Record<string, string>> = {
  [own]: "Misc",
  FName: "First Name",
  LName: "Last Name",
  MiddleI: "Middle Initial",
  Preferred: "Preferred Name",
  ICEName: "Emergency Contact Name",
  ICEPhone: "Emergency Phone",
  toothNum: "Tooth Number(s)",
};
/** With which caption for phones the program begins a text to fill. */
export const captionOf = (FieldName: string): string =>
  captions[FieldName] ?? FieldName.replace(/^inputMed(\d+)$/, "Input Medication $1");
/** What a box stands for, in words: "Y" is "Yes". */
export const answerOf = (value: string): string => ({ Y: "Yes", N: "No" })[value] ?? value;

// ---- An auto note that one fills ----------------------------------------------------------------------------------------------------------

const noteName = "AutoNote: ";
const noteNumber = "AutoNoteNum:";
export const isAutoNote = ({ FieldType, FieldName }: FieldDef): boolean =>
  FieldType === "InputField" && (FieldName ?? "").startsWith(noteName.trimEnd());
export const autoNoteOf = ({ FieldValue = "" }: FieldDef): number =>
  FieldValue.startsWith(noteNumber) ? Number(FieldValue.slice(noteNumber.length)) || 0 : 0;
export const withAutoNote = (AutoNoteNum: number, name: string): Pick<FieldDef, "FieldName" | "FieldValue"> => ({
  FieldName: `${noteName}${name}`,
  FieldValue: `${noteNumber}${AutoNoteNum}`,
});

// ---- Lists -------------------------------------------------------------------------------------------------------------------------------

/** They are stored in one text with what is chosen at first: "chosen;one|two|three". */
export function choicesOf({ FieldValue = "" }: FieldDef): { chosen: string; options: readonly string[] } {
  const at = FieldValue.indexOf(";");
  if (at < 0) return { chosen: FieldValue, options: [] };
  const options = FieldValue.slice(at + 1)
    .split("|")
    .filter((one) => one.trim() !== "");
  return { chosen: FieldValue.slice(0, at), options };
}
export const withChoices = (field: FieldDef, options: readonly string[]): string => {
  const { chosen } = choicesOf(field);
  return `${options.includes(chosen) ? chosen : ""};${options.join("|")}`;
};
/** What can't be a choice. */
export function choiceFault(text: string, options: readonly string[]): string | null {
  if (/[;|]/.test(text))
    return "A choice can't have a semicolon or a vertical bar in it: they stand between the choices.";
  return options.includes(text.trim()) ? "It is among them already." : null;
}

// ---- The order of the Tab key ------------------------------------------------------------------------------------------------------------

const typed: readonly FieldDef["FieldType"][] = ["InputField", "CheckBox", "ComboBox"];
export const hasTabOrder = ({ FieldType }: FieldDef): boolean => typed.includes(FieldType);

/** Those that have a place in the order, first to last. Two of one number: as they stand in the layout. */
const inOrder = ({ items }: Draft, language: string): readonly Item[] =>
  items
    .filter(({ field }) => languageOf(field) === language && hasTabOrder(field) && (field.TabOrder ?? 0) > 0)
    .toSorted((one, other) => (one.field.TabOrder ?? 0) - (other.field.TabOrder ?? 0));
/** The field gets this place, counted from 1, and pushes the others on; 0 takes it out. The others close up. */
export function withTabPlace(draft: Draft, key: string, place: number): Draft {
  const item = draft.items.find((one) => one.key === key);
  if (!item || !hasTabOrder(item.field)) return draft;
  const order = inOrder(draft, languageOf(item.field)).map((one) => one.key);
  const next = order.filter((one) => one !== key);
  if (place > 0) next.splice(Math.min(place - 1, next.length), 0, key);
  const placeOf = new Map(next.map((one, at) => [one, at + 1]));
  return {
    ...draft,
    items: draft.items.map((one) => {
      const isMeant = one.key === key || order.includes(one.key);
      const TabOrder = placeOf.get(one.key) ?? 0;
      return isMeant && (one.field.TabOrder ?? 0) !== TabOrder ? { ...one, field: { ...one.field, TabOrder } } : one;
    }),
  };
}
/** No order at all: then the Tab key goes from top to bottom. */
export const withoutTabOrder = (draft: Draft, language: string): Draft => ({
  ...draft,
  items: draft.items.map((one) =>
    languageOf(one.field) === language && hasTabOrder(one.field) && one.field.TabOrder
      ? { ...one, field: { ...one.field, TabOrder: 0 } }
      : one,
  ),
});

// ---- Before it is saved ------------------------------------------------------------------------------------------------------------------

export interface Wrong {
  key: string;
  text: string;
}
const isOf = (type: FieldDef["FieldType"], start: string) => (field: FieldDef) =>
  field.FieldType === type && (field.FieldName ?? "").startsWith(start);
const isMedicationField = isOf("InputField", "inputMed");
const isMedicationBox = isOf("CheckBox", "checkMed");

/** What is wrong with one field alone. */
function wrongAlone(field: FieldDef, type: Draft["def"]["SheetType"]): string | null {
  const { FieldType, FieldName = "", ReportableName = "", RadioButtonGroup = "" } = field;
  if ((FieldType === "InputField" || FieldType === "CheckBox") && !FieldName)
    return "It isn't chosen which field it is.";
  if (isAutoNote(field) && autoNoteOf(field) === 0) return "No auto note is chosen.";
  if (FieldType === "CheckBox" && /^(allergy|problem):?$/.test(FieldName))
    return "It isn't chosen for which one it is.";
  if (FieldType === "ComboBox" && choicesOf(field).options.length === 0) return "It has no choices.";
  if (field.IsRequired && field.IsSigProvRestricted)
    return "A signature that only providers can give can't be required of the one who fills the form.";
  if (type === "ExamSheet" && /[:;]/.test(ReportableName))
    return "The reportable name of an exam has no colon and no semicolon, as letters name it with them.";
  if (type === "ExamSheet" && /[:;]/.test(RadioButtonGroup))
    return "The group's name of an exam has no colon and no semicolon, as letters name it with them.";
  return null;
}

/**
 * What the program refuses. `isNew`: whether somebody has just changed it; what has stood there for years holds nothing up. Each goes to one field that one
 * has changed.
 */
export function wrongForms(
  { def, items }: Draft,
  isNew: (item: Item) => boolean,
  gone: readonly FieldDef[],
): readonly Wrong[] {
  const found: Wrong[] = [];
  const changed = items.filter(isNew);
  const say = (key: string, text: string) => found.push({ key, text });
  const fields = items.map(({ field }) => field);
  const twice = new Set<string>();
  for (const { key, field } of changed) {
    const { FieldType, FieldName = "", RadioButtonValue = "" } = field;
    const alone = wrongAlone(field, def.SheetType);
    if (alone) say(key, alone);
    const sameLanguage = fields.filter((one) => languageOf(one) === languageOf(field));
    const like = sameLanguage.filter((one) => one.FieldType === FieldType);
    const isOnce = (FieldType === "CheckBox" && isMedical(field)) || isMedicationField(field) || isMedicationBox(field);
    const same = like.filter(
      (one) => one.FieldName === FieldName && (!isMedical(field) || (one.RadioButtonValue ?? "") === RadioButtonValue),
    );
    const name = `${languageOf(field)}\n${FieldType}\n${FieldName}\n${isMedical(field) ? RadioButtonValue : ""}`;
    if (isOnce && same.length > 1 && !twice.has(name)) {
      twice.add(name);
      say(
        key,
        `It stands there ${same.length} times. Once is right${RadioButtonValue && isMedical(field) ? ` for ${answerOf(RadioButtonValue)}` : ""}.`,
      );
    }
    const group = groupOf(field);
    if (
      group !== null &&
      like.some((one) => groupOf(one) === group && Boolean(one.IsRequired) !== Boolean(field.IsRequired))
    )
      say(key, "Boxes that belong together are required all or none.");
    if ((FieldType === "InputField" && FieldName === "State") || FieldName === "StateNoValidation") {
      const other = FieldName === "State" ? "StateNoValidation" : "State";
      if (fields.some((one) => one.FieldName === other)) say(key, `It can't stand on one form with ${other}.`);
    }
    const most =
      (FieldType === "SigBox" && mostForPatient.includes(def.SheetType)) ||
      (FieldType === "SigBoxPractice" && def.SheetType === "TreatmentPlan");
    if (most && like.length > 1 && !twice.has(name)) {
      twice.add(name);
      say(key, `There are ${like.length} of them, and one is the most here.`);
    }
  }
  // Each medication has its box, or none has one. So one that came or went counts for all of them.
  const isOfMedication = (field: FieldDef) => isMedicationField(field) || isMedicationBox(field);
  if (fields.some(isMedicationBox) && (changed.some(({ field }) => isOfMedication(field)) || gone.some(isOfMedication)))
    for (const { key, field } of items.filter((one) => isMedicationField(one.field))) {
      const box = (field.FieldName ?? "").replace("inputMed", "checkMed");
      if (!fields.some((one) => isMedicationBox(one) && one.FieldName === box))
        say(key, `Its box ${box} is missing. Either each medication has its box, or none has one.`);
    }
  return found;
}
const mostForPatient: readonly Draft["def"]["SheetType"][] = ["TreatmentPlan", "PaymentPlan"];

/** In which of its languages a treatment plan has no place for the patient's signature. */
export function unsigned({ def, items }: Draft): readonly string[] {
  if (def.SheetType !== "TreatmentPlan") return [];
  const languages = [...new Set(["", ...items.map(({ field }) => languageOf(field))])];
  return languages.filter(
    (one) => !items.some(({ field }) => field.FieldType === "SigBox" && languageOf(field) === one),
  );
}
export const isMainTable = ({ FieldType, FieldName }: FieldDef): boolean =>
  FieldType === "Grid" && FieldName === "TreatPlanMain";
