// SPDX-License-Identifier: AGPL-3.0-or-later
// What a definition's value may be, and the checks before it is saved (FormDefEdit, FormDefEditBlockout, FormDefEditImages).
import type { Schemas } from "../../api/types";
import type { ListRows } from "../../app/lists";
import { type Category, categories } from "./categories";

export type Def = ListRows["Defs"];
type DefCat = Schemas["DefCat"];

/** In the address: "Appt Confirmed" is appt-confirmed. */
const slugOf = (name: string): string => (name.toLowerCase().match(/[a-z0-9]+/g) ?? []).join("-");
export const addressOf = ({ name }: Category): string => `/setup/definitions/${slugOf(name)}`;
export const categoryAt = (word: string | undefined): Category | undefined =>
  categories.find(({ name }) => slugOf(name) === word);

export const rowsOf = (defs: readonly Def[], category: DefCat): readonly Def[] =>
  defs
    .filter((one) => one.Category === category && !isGone(one))
    .sort((one, other) => one.ItemOrder - other.ItemOrder || one.DefNum - other.DefNum);

/** Rows that the program doesn't use any more. */
const isGone = ({ Category, ItemName, ItemValue }: Def): boolean =>
  (Category === "AccountColors" && ItemName === "Received Pre-Auth") || ItemValue === "ODHQ";

export interface Choice {
  value: string;
  text: string;
}
const notForDeposit: readonly Choice[] = [
  { value: "", text: "Selected for deposit" },
  { value: "N", text: "Not selected for deposit" },
];
const choices: Partial<Record<DefCat, readonly Choice[]>> = {
  AdjTypes: [
    { value: "+", text: "+ increases the balance" },
    { value: "-", text: "- decreases the balance" },
    { value: "dp", text: "dp, discount plan" },
  ],
  BillingTypes: [
    { value: "", text: "None" },
    { value: "E", text: "E, email bill" },
    { value: "C", text: "C, collection" },
    { value: "CE", text: "CE, collection excluded" },
  ],
  CommLogTypes: ["", "APPT", "FIN", "RECALL", "MISC", "TEXT", "REACT", "FHIR"].map((value) => ({
    value,
    text: value || "None",
  })),
  TaskPriorities: [
    { value: "", text: "None" },
    { value: "D", text: "D, default" },
    { value: "R", text: "R, reminder" },
  ],
  PaymentTypes: notForDeposit,
  InsurancePaymentType: notForDeposit,
  PaySplitUnearnedType: [
    { value: "", text: "Shows in Account" },
    { value: "X", text: "Does not show in Account or on reports" },
  ],
};

/** The choices of a category, and a value from elsewhere as it is, so that nobody loses it unseen. */
export function choicesOf(category: DefCat, own: string): readonly Choice[] {
  const all = choices[category] ?? [];
  const isKnown = all.some(({ value }) => value.toLowerCase() === own.toLowerCase());
  return isKnown ? all : [...all, { value: own, text: own }];
}
/** As the list has it: written small it means the same. */
export const chosenIn = (category: DefCat, own: string): string =>
  choicesOf(category, own).find(({ value }) => value.toLowerCase() === own.toLowerCase())?.value ?? own;

export interface Flag {
  value: string;
  text: string;
  /** Only one category can have it, and that one has none of the others like it. */
  isSingle?: boolean;
  /** A letter that older data has and nothing reads. It is shown nowhere and stays where it is stored. */
  isPast?: boolean;
}
export const blockoutFlags: readonly Flag[] = [
  { value: "DC", text: "Disable Cut/Copy/Paste" },
  { value: "NS", text: "Block appointments scheduling" },
];
export const imageFlags: readonly Flag[] = [
  { value: "X", text: "Show in Chart module" },
  { value: "M", text: "Show Thumbnails" },
  { value: "F", text: "Show these documents in Patient Forms" },
  // What a patient sees is shared image by image (docs/pages/before-and-after.md).
  { value: "L", text: "Show in Patient Portal", isPast: true },
  { value: "P", text: "Patient Pictures", isSingle: true },
  { value: "S", text: "Statements", isSingle: true },
  { value: "T", text: "Graphical Tooth Charts", isSingle: true },
  { value: "R", text: "Treatment Plans", isSingle: true },
  { value: "A", text: "Payment Plans", isSingle: true },
  { value: "C", text: "Claim Attachments", isSingle: true },
  { value: "B", text: "Lab Cases", isSingle: true },
  { value: "U", text: "Auto Save Forms", isSingle: true },
  { value: "Y", text: "Task Attachments", isSingle: true },
  { value: "N", text: "Claim Responses", isSingle: true },
];
export const flagsOf = (category: DefCat): readonly Flag[] => (category === "ImageCats" ? imageFlags : blockoutFlags);
/** Those that one can choose. */
export const offeredIn = (category: DefCat): readonly Flag[] => flagsOf(category).filter((one) => !one.isPast);

export const hasFlag = (value: string, flag: Flag): boolean => value.includes(flag.value);

/** Written in the order of the window, which the program reads too. Of those that only one can have, the new one takes the place. */
export function withFlag(category: DefCat, value: string, flag: Flag, isOn: boolean): string {
  const kept = flagsOf(category).filter((one) => {
    if (one.value === flag.value) return isOn;
    return hasFlag(value, one) && !(isOn && flag.isSingle && one.isSingle);
  });
  return kept.map((one) => one.value).join(category === "BlockoutTypes" ? "," : "");
}

/** In a row: what it is used for. */
export const flagWords = (category: DefCat, value: string): string =>
  offeredIn(category)
    .filter((one) => hasFlag(value, one))
    .map(({ text }) => text)
    .join(", ");

/** Another category that has a use already which only one can have: the program takes the first it finds. */
export const alsoUsedBy = (rows: readonly Def[], own: number, flag: Flag): Def | undefined =>
  flag.isSingle ? rows.find((one) => one.DefNum !== own && !one.IsHidden && hasFlag(one.ItemValue, flag)) : undefined;

export interface Draft {
  name: string;
  value: string;
  /** As the API has it; 0 for none. */
  color: number;
  isHidden: boolean;
  /** Only of an adjustment type: its default percent. */
  percent: string;
}

export const draftOf = (row: Def | undefined, category: DefCat): Draft => ({
  name: row?.ItemName ?? "",
  value: row?.ItemValue ?? (category === "InsurancePaymentType" ? "N" : ""),
  color: row?.ItemColor ?? 0,
  isHidden: row?.IsHidden ?? false,
  percent: row?.Supp ?? "",
});

/** What a code list may look like: "EX001,EX002", with teeth "EX001#14,EX002". Whether the codes exist says the API. */
const codes = /^[^,\s#]+(,[^,\s#]+)*$/;
const codesWithTeeth = /^[^,\s#]+(#[^,\s#]+)?(,[^,\s#]+(#[^,\s#]+)?)*$/;

export function faultOf(draft: Draft, { category, kind }: Category): string | null {
  const { name, value, percent } = draft;
  if (!name.trim()) return "Name required.";
  if (kind === "choice" && category === "AdjTypes" && !["+", "-", "dp"].includes(value))
    return "Valid values are +, -, or dp.";
  if (category === "AdjTypes" && percent.trim() && !isPercent(percent))
    return "Default % must be blank, or a number from 0 to 1000 with at most 2 decimal places.";
  if (kind === "days" && !/^\d{1,9}$/.test(value.trim())) return "Days Suppressed must be a valid non-negative number.";
  if (kind === "short" && value.length > 7) return "Maximum length is 7.";
  if (kind === "codes" && !codes.test(value)) return "Enter procedure codes, apart by commas and without blanks.";
  if (kind === "codesWithTeeth" && !codesWithTeeth.test(value))
    return "Enter procedure codes, apart by commas and without blanks. A tooth stands behind its code: EX001#14.";
  return null;
}
const isPercent = (text: string): boolean => /^\d+(\.\d{1,2})?$/.test(text.trim()) && Number(text) <= 1000;

/** Only what differs, in the fields that the category has. */
export function changesOf(
  draft: Draft,
  row: Def,
  { category, kind, hasColor, isFixed }: Category,
): Schemas["DefUpdate"] {
  const before = draftOf(row, category);
  return {
    ...(!isFixed && draft.name !== before.name && { ItemName: draft.name }),
    // The type of an adjustment is in the balances of all patients, so it stays.
    ...(kind &&
      kind !== "order" &&
      category !== "AdjTypes" &&
      draft.value !== before.value && { ItemValue: draft.value }),
    ...(hasColor && draft.color !== before.color && { ItemColor: draft.color }),
    ...(draft.isHidden !== before.isHidden && { IsHidden: draft.isHidden }),
    ...(category === "AdjTypes" && draft.percent.trim() !== before.percent && { Supp: draft.percent.trim() }),
  };
}

export const newBody = (draft: Draft, { category, kind, hasColor }: Category): Schemas["DefCreate"] => ({
  Category: category,
  ItemName: draft.name,
  ...(kind && kind !== "order" && { ItemValue: draft.value }),
  ...(hasColor && { ItemColor: draft.color }),
  ...(draft.isHidden && { IsHidden: true }),
  ...(category === "AdjTypes" && draft.percent.trim() && { Supp: draft.percent.trim() }),
});

/** A category of auto notes can't be below itself, nor below one that is below it. */
export function parentsFor(rows: readonly Def[], own: number): readonly Def[] {
  const isBelow = (row: Def): boolean => {
    const seen = new Set<number>();
    for (let one: Def | undefined = row; one && !seen.has(one.DefNum); ) {
      if (one.DefNum === own) return true;
      seen.add(one.DefNum);
      const parent: number = Number(one.ItemValue);
      one = rows.find(({ DefNum }) => DefNum === parent);
    }
    return false;
  };
  return rows.filter((row) => !isBelow(row));
}

/** Why a row can't be hidden, as far as the page knows it. What uses it elsewhere says the API. */
export function hideFault(
  row: Def,
  rows: readonly Def[],
  { isNeverHidden, isFixed, needsOne }: Category,
): string | null {
  if (isNeverHidden || isFixed) return "Definitions of this category cannot be hidden.";
  const shown = rows.filter(({ IsHidden }) => !IsHidden);
  if (needsOne && shown.length === 1 && !row.IsHidden) return "You cannot hide the last definition in this category.";
  if (row.Category === "PaySplitUnearnedType" && !row.ItemValue && shown.filter((one) => !one.ItemValue).length === 1)
    return "Must have at least one definition that shows in Account";
  return null;
}

/** What the API asks before it saves, in the words of the Windows app. */
export const questions: Readonly<Record<string, string>> = {
  definition_in_use: "This definition is currently in use within the program.",
  billing_type_in_use: "Billing type is currently in use by patients, insurance plans, or preferences.",
  auto_notes_uncategorized: "Deleting this Auto Note Category will uncategorize some auto notes. Delete anyway?",
  task_attachment_category:
    "This image category is currently being used to store task attachments. Without it nothing can be attached to tasks until another one is chosen.",
};
