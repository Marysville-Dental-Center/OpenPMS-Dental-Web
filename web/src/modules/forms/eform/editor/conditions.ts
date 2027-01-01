// SPDX-License-Identifier: AGPL-3.0-or-later
// What shows when, in words, and what can't be right about it. A condition names its parent by the label and by nothing else, so both ends of it
// are looked up here. What shows is worked out in rules.ts, by the same rules.
import { insuranceItems, mayLead, minor } from "../rules";
import type { Item } from "./draft";
import { kindOf, titleOf } from "./layout";
import { isForMinor, labelOf } from "./order";

const isLead = ({ field }: Item): boolean => field.FieldType !== undefined && mayLead.includes(field.FieldType);
const parentLabel = ({ field }: Item): string => field.ConditionalParent ?? "";
const values = ({ field }: Item): readonly string[] => (field.ConditionalValue ?? "").split("|");

/** Those by whose answer it shows: one, unless several have the same label. */
export const parentsOf = (item: Item, items: readonly Item[]): readonly Item[] => {
  const label = parentLabel(item);
  return label && !isForMinor(item) ? items.filter((one) => isLead(one) && labelOf(one) === label) : [];
};
/** What hangs on it. */
export const hangingOn = (item: Item, items: readonly Item[]): readonly Item[] => {
  const label = labelOf(item);
  return label && isLead(item) ? items.filter((one) => one !== item && parentLabel(one) === label) : [];
};

const listed = (words: readonly string[]): string =>
  words.length > 1 ? `${words.slice(0, -1).join(", ")} or ${words.at(-1)}` : (words[0] ?? "");
const age = /^([<>])\s*(\d+)\s*$/;
/** By what a condition calls them: what the patient reads, and of a choice without words what is stored for it. */
export function choicesOf({ field }: Item): readonly string[] {
  if (field.FieldType === "InsPick") return insuranceItems(field.PickListVis ?? "");
  const stored = field.DbLink ? (field.PickListDb ?? "").split("|") : [];
  return (field.PickListVis ?? "").split("|").map((words, at) => words || (stored[at] ?? ""));
}

/** "Shows when “Do you smoke?” is checked". Nothing for a field that always shows. */
export function whenText(item: Item, items: readonly Item[]): string {
  if (isForMinor(item)) return "Shows only for a patient who is a minor";
  const label = parentLabel(item);
  if (!label) return "";
  const [parent] = parentsOf(item, items);
  const named = `“${label}”`;
  if (!parent) return `Always shows, as this form has no ${named} to go by`;
  const value = item.field.ConditionalValue ?? "";
  switch (parent.field.FieldType) {
    case "CheckBox":
      return value === "X"
        ? `Shows when ${named} is checked`
        : value === ""
          ? `Shows when ${named} isn't checked`
          : `Never shows: ${named} is checked or not, and can't be “${value}”`;
    case "DateField": {
      const [, sign, years] = age.exec(value) ?? [];
      if (!years) return `Always shows, as “${value}” is no age by ${named}`;
      return `Shows when the age by ${named} is ${sign === "<" ? "under" : "over"} ${years}`;
    }
    default:
      return value === "" ? `Shows when ${named} isn't answered` : `Shows when ${named} is ${listed(values(item))}`;
  }
}

export interface Mark {
  key: string;
  text: string;
}

/** The value is one that the parent can't have, so the field never shows. */
function isImpossible(item: Item, parent: Item): boolean {
  const value = item.field.ConditionalValue ?? "";
  if (parent.field.FieldType === "CheckBox") return value !== "X" && value !== "";
  if (parent.field.FieldType === "DateField" || value === "") return false;
  return !values(item).some((one) => choicesOf(parent).includes(one));
}

type Use = "SignerName" | "SignerRelationship";
/** A text box whose answer is who signs, or what they are to the patient: by its name for reports, whatever its capitals. */
export function signerUse({ field }: Item): Use | null {
  if (field.FieldType !== "TextField") return null;
  const name = (field.ReportableName ?? "").trim().toLowerCase();
  return name === "signername" ? "SignerName" : name === "signerrelationship" ? "SignerRelationship" : null;
}
export const useWords: Readonly<Record<Use, string>> = {
  SignerName: "the signer's name",
  SignerRelationship: "the signer's relationship",
};

const isTwin = ({ field: one }: Item, { field: other }: Item): boolean =>
  one.DbLink === other.DbLink &&
  one.FieldType === other.FieldType &&
  (one.ConditionalParent ?? "") === (other.ConditionalParent ?? "") &&
  (one.ConditionalValue ?? "") === (other.ConditionalValue ?? "");

/** Who of the practice signs in a box, by the end of its name for reports: that is how the patients' own app tells its boxes apart. */
export type OfPractice = "dentist" | "witness" | "staff";
export const practiceSigner = ({ FieldType, ReportableName = "" }: Item["field"]): OfPractice | null =>
  FieldType === "SigBox"
    ? ((/_(dentist|witness|staff)_signature$/.exec(ReportableName.trim().toLowerCase())?.[1] as OfPractice) ?? null)
    : null;

/** Everything that can't be meant so, each at its field. One can save all the same. */
export function marksOf(items: readonly Item[]): readonly Mark[] {
  const marks: Mark[] = [];
  const say = ({ key }: Item, text: string) => void marks.push({ key, text });
  const parents = new Map(items.map((item) => [item, parentsOf(item, items)]));

  /** Those that never show, whatever somebody answers: by their own value, or as they hang on one of them. */
  const never = new Set(
    items.filter((item) => parents.get(item)?.some((one) => one !== item && isImpossible(item, one))),
  );
  for (let before = -1; before !== never.size; ) {
    before = never.size;
    for (const item of items) if (parents.get(item)?.some((one) => one !== item && never.has(one))) never.add(item);
  }
  const isOnItself = (item: Item): boolean => {
    const seen = new Set<Item>();
    const look = (one: Item): boolean =>
      (parents.get(one) ?? []).some((parent) => {
        if (parent === item) return true;
        if (seen.has(parent)) return false;
        seen.add(parent);
        return look(parent);
      });
    return look(item);
  };

  const signatures = items.filter(({ field }) => field.FieldType === "SigBox");
  if (signatures.length > 1 && !signatures.some(({ field }) => practiceSigner(field)) && signatures[0])
    say(
      signatures[0],
      "Two or more signature boxes, and none is the practice's: the patient will be asked to sign all of them. Choose at a box who signs in it.",
    );
  const uses = new Map<Use, Item>();
  for (const item of items) {
    const { field } = item;
    const label = parentLabel(item);
    const own = parents.get(item) ?? [];
    if (label && !isForMinor(item)) {
      const [parent] = own;
      if (!parent) say(item, `Always shows: no check box, choice, date or insurance here is called “${label}”.`);
      else if (own.includes(item)) say(item, "It hangs on itself, and so it always shows.");
      else if (isOnItself(item)) say(item, "It hangs on a field that hangs on this one.");
      else if (own.length > 1)
        say(item, `${own.length} fields are called “${label}”, and this one hangs on all of them at once.`);
      if (parent && parent !== item) {
        if (isImpossible(item, parent))
          say(item, `Never shows: “${label}” can't be ${listed(values(item).map((one) => `“${one}”`))}.`);
        else if (parent.field.FieldType === "DateField" && !age.test(field.ConditionalValue ?? ""))
          say(item, `Always shows: “${field.ConditionalValue ?? ""}” is no age. It would be <18 or >65.`);
        else if (["RadioButtons", "InsPick"].includes(parent.field.FieldType ?? "") && field.ConditionalValue) {
          const lacking = values(item).filter((one) => !choicesOf(parent).includes(one));
          if (lacking.length > 0)
            say(item, `“${label}” has no choice ${listed(lacking.map((one) => `“${one}”`))} any more.`);
        }
      }
    }
    if (never.has(item) && !own.some((one) => isImpossible(item, one)))
      say(item, `Never shows, as “${label}” never shows either.`);
    if (never.has(item) && field.IsRequired) say(item, "It is required, and nobody ever sees it.");

    if (field.FieldType === "RadioButtons") {
      const shown = (field.PickListVis ?? "").split("|");
      const without = shown.flatMap((words, at) => (words.trim() ? [] : [at + 1]));
      // None of them with words is meant so: yes and no below each other, with the words in the first row only.
      if (without.length > 0 && without.length < shown.length)
        say(
          item,
          without.length === 1
            ? `Choice ${without[0]} of “${titleOf(item)}” has no words.`
            : `Choices ${listed(without.map(String)).replace(" or ", " and ")} of “${titleOf(item)}” have no words.`,
        );
    }
    // The same place in the chart twice. By other conditions it is meant so, as for adults and children.
    const twin = items.slice(0, items.indexOf(item)).find((one) => one.field.DbLink && isTwin(one, item));
    if (twin)
      say(item, `“${titleOf(twin)}” has the same Db Link, and both show. Only one answer can go into the chart.`);

    const use = signerUse(item);
    if (!use) continue;
    const other = uses.get(use);
    if (other) say(item, `“${titleOf(other)}” is ${useWords[use]} already. Only one answer can be.`);
    else uses.set(use, item);
    const isSameCondition = (one: Item) =>
      parentLabel(one) === label && (one.field.ConditionalValue ?? "") === (field.ConditionalValue ?? "");
    if (label && signatures.some((one) => !isSameCondition(one)))
      say(item, `It is ${useWords[use]}, and can be hidden while the signature shows.`);
  }
  return marks;
}

// ---- Setting one -----------------------------------------------------------------------------------------------------------------------

export interface Condition {
  parent: string;
  value: string;
}
export const isSettable = ({ field }: Item): boolean => field.FieldType !== "PageBreak";
export const conditionOf = (item: Item): Condition => ({
  parent: parentLabel(item),
  value: item.field.ConditionalValue ?? "",
});

/** All that hangs on one of these, also by way of others. */
function below(chosen: readonly Item[], items: readonly Item[]): ReadonlySet<Item> {
  const all = new Set<Item>();
  const look = (one: Item) => {
    for (const child of hangingOn(one, items))
      if (!all.has(child)) {
        all.add(child);
        look(child);
      }
  };
  for (const one of chosen) look(one);
  return all;
}
/**
 * By whose answer these can show. Not by their own, nor by one that hangs on them: that would go in a circle. Two with the same label can't be told
 * apart, so they are only named.
 */
export function parentsFor(
  chosen: readonly Item[],
  items: readonly Item[],
): { offered: readonly Item[]; twice: readonly string[] } {
  const without = below(chosen, items);
  const leads = items.filter(
    (one) => isLead(one) && labelOf(one).trim() !== "" && labelOf(one).trim().toLowerCase() !== minor.toLowerCase(),
  );
  const count = (label: string) => leads.filter((one) => labelOf(one) === label).length;
  return {
    offered: leads.filter((one) => count(labelOf(one)) === 1 && !chosen.includes(one) && !without.has(one)),
    twice: [...new Set(leads.map(labelOf).filter((label) => count(label) > 1))],
  };
}
/** What one begins with. Of choices nobody can say it for somebody else. */
export const usualValue = ({ field }: Item): string =>
  field.FieldType === "CheckBox"
    ? "X"
    : field.FieldType === "DateField"
      ? "<18"
      : field.FieldType === "InsPick"
        ? "New"
        : "";
export const ageIn = (value: string): { isUnder: boolean; years: string } | null => {
  const [, sign, years] = age.exec(value) ?? [];
  return years ? { isUnder: sign === "<", years } : null;
};

export const withCondition = (
  items: readonly Item[],
  keys: ReadonlySet<string>,
  { parent, value }: Condition,
): readonly Item[] =>
  items.map((item) =>
    keys.has(item.key) && isSettable(item)
      ? { key: item.key, field: { ...item.field, ConditionalParent: parent, ConditionalValue: value } }
      : item,
  );

/** Hangs on choices, and on none of them. */
export const lacksValue = (item: Item, items: readonly Item[]): boolean =>
  (item.field.ConditionalValue ?? "") === "" &&
  parentsOf(item, items).some(({ field }) => field.FieldType === "RadioButtons" || field.FieldType === "InsPick");

/** What a mark or a list calls it: "Check Box “Do you smoke?”" */
export const spokenOf = (item: Item): string => `${kindOf(item.field)} “${titleOf(item)}”`;
