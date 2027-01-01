// SPDX-License-Identifier: AGPL-3.0-or-later
// A form on a phone (SheetEditMobileCtrl.cs): a list and no paper. Each entry is a field with its caption, or the boxes that belong together; headers and some of
// the fixed texts stand between them. `TabOrderMobile` is the place of each field, from 1; one of 0 has none yet, or isn't there.
import type { Draft, FieldDef, Item } from "./draft";
import { answerOf, own } from "./forms";
import { counterparts, fieldsIn } from "./translated";

const placeOf = ({ TabOrderMobile }: FieldDef): number => TabOrderMobile ?? 0;
const always: readonly FieldDef["FieldType"][] = [
  "ComboBox",
  "InputField",
  "MobileHeader",
  "SigBox",
  "OutputText",
  "CheckBox",
];
const isMedicationBox = ({ FieldType, FieldName }: FieldDef): boolean =>
  FieldType === "CheckBox" && (FieldName ?? "").includes("checkMed");
/** Whether it stands in the list at all. A medication's box shows with the field for the medication. */
export const isOnPhone = (field: FieldDef): boolean =>
  (always.includes(field.FieldType) && !isMedicationBox(field)) ||
  (field.FieldType === "StaticText" && placeOf(field) >= 1);

export interface Entry {
  /** Of its first field. */
  key: string;
  items: readonly Item[];
  /** `one`: of its boxes one can be checked; `some`: several. */
  kind: "header" | "text" | "field" | "one" | "some";
  caption: string;
  /** It would have no words on a phone. */
  isLacking: boolean;
}
/** What boxes have alike that are one entry, and whether several of them can be checked. */
function togetherOf(field: FieldDef): { by: string; kind: "one" | "some" } | null {
  const { FieldType, FieldName = "", RadioButtonGroup, RadioButtonValue, UiLabelMobile } = field;
  if (FieldType !== "CheckBox") return null;
  if (FieldName === own && RadioButtonGroup) return { by: `group ${RadioButtonGroup}`, kind: "one" };
  if (FieldName !== own && RadioButtonValue) return { by: `name ${FieldName}`, kind: "one" };
  return FieldName === own && UiLabelMobile ? { by: `caption ${UiLabelMobile}`, kind: "some" } : null;
}
/** What stands beside one box. */
export const boxCaption = ({ UiLabelMobileRadioButton, RadioButtonValue }: FieldDef): string =>
  UiLabelMobileRadioButton || answerOf(RadioButtonValue ?? "");

function entryOf(items: readonly Item[], kind: Entry["kind"]): Entry {
  const [first] = items as readonly [Item, ...Item[]];
  const { field } = first;
  const isAlone = field.FieldType === "CheckBox" && items.length === 1;
  const caption =
    kind === "text"
      ? (field.FieldValue ?? "")
      : isAlone
        ? field.UiLabelMobile || boxCaption(field)
        : (field.UiLabelMobile ?? "");
  const boxes = field.FieldType === "CheckBox" ? items : [];
  return {
    key: first.key,
    items,
    kind,
    caption,
    isLacking: boxes.length > 0 ? boxes.some((one) => !boxCaption(one.field)) : !caption.trim(),
  };
}
const kindOf = ({ FieldType }: FieldDef): Entry["kind"] =>
  FieldType === "MobileHeader" ? "header" : FieldType === "StaticText" ? "text" : "field";

const compare = (one: number, other: number) => one - other;
/** The list, first to last. What has no place yet: headers at the top, the others at the end, by the order of the Tab key and then by their name. */
export function entriesOf(draft: Draft, language: string): readonly Entry[] {
  const fields = fieldsIn(draft, language)
    .filter(({ field }) => isOnPhone(field))
    .toSorted((one, other) => compare(placeOf(one.field) || Infinity, placeOf(other.field) || Infinity) || 0);
  const groups = new Map<string, Item[]>();
  for (const item of fields) {
    const by = togetherOf(item.field)?.by ?? item.key;
    groups.set(by, [...(groups.get(by) ?? []), item]);
  }
  const entries = [...groups.values()].map((items) => {
    const [first] = items as [Item, ...Item[]];
    const together = togetherOf(first.field);
    return entryOf(items, together && items.length > 1 ? together.kind : kindOf(first.field));
  });
  const last = ({ items }: Entry) => Math.max(...items.map(({ field }) => placeOf(field)));
  const tab = ({ items }: Entry) => Math.max(...items.map(({ field }) => field.TabOrder ?? 0));
  const isNewHeader = (entry: Entry) => entry.kind === "header" && last(entry) === 0;
  const nameOf = ({ items }: Entry) => items[0]?.field.FieldName ?? "";
  return entries.toSorted(
    (one, other) =>
      Number(isNewHeader(other)) - Number(isNewHeader(one)) ||
      compare(last(one) || 1e9, last(other) || 1e9) ||
      compare(tab(one) || 1e9, tab(other) || 1e9) ||
      nameOf(one).localeCompare(nameOf(other)),
  );
}

/** Gives the fields of these entries the places 1, 2, 3. */
function placed(draft: Draft, entries: readonly Entry[]): Draft {
  const places = new Map(entries.flatMap(({ items }) => items).map(({ key }, at) => [key, at + 1]));
  return {
    ...draft,
    items: draft.items.map((item) => {
      const place = places.get(item.key);
      return place === undefined || placeOf(item.field) === place
        ? item
        : { ...item, field: { ...item.field, TabOrderMobile: place } };
    }),
  };
}
/** The entries in this order, by their keys. One that isn't named stays at the end. */
export function withOrder(draft: Draft, language: string, keys: readonly string[]): Draft {
  const rank = (key: string) => (keys.includes(key) ? keys.indexOf(key) : keys.length);
  return placed(
    draft,
    entriesOf(draft, language).toSorted((one, other) => compare(rank(one.key), rank(other.key))),
  );
}
const moved = <T>(all: readonly T[], from: number, to: number): readonly T[] => {
  const next = [...all];
  const [one] = next.splice(from, 1);
  if (one !== undefined) next.splice(to, 0, one);
  return next;
};
/** A box goes up or down within its entry. */
export const withBoxAt = (draft: Draft, language: string, key: string, by: -1 | 1): Draft =>
  placed(
    draft,
    entriesOf(draft, language).map((entry) => {
      const from = entry.items.findIndex((one) => one.key === key);
      const to = from + by;
      return from < 0 || to < 0 || to >= entry.items.length ? entry : { ...entry, items: moved(entry.items, from, to) };
    }),
  );
/** Each has a place of its own. New fields get theirs at the end, as the list shows them. */
export const withPlaces = (draft: Draft, language: string): Draft => placed(draft, entriesOf(draft, language));
/** A new field needs its place, where the others have theirs. A layout of which nobody has ever set the order stays as it is. */
export const lacksPlaces = (draft: Draft, language: string): boolean => {
  const fields = entriesOf(draft, language).flatMap(({ items }) => items.map(({ field }) => field));
  return (
    fields.some((field) => placeOf(field) > 0) &&
    fields.some((field) => placeOf(field) === 0 && field.SheetFieldDefNum === undefined)
  );
};

const hasNoTabPlace = ({ items }: Entry) => items.some(({ field }) => !field.TabOrder);
/** In the order of the Tab key. What has no place in that comes first, and is given back, so that one sees what is to be moved. */
export function asOnPaper(draft: Draft, language: string): { draft: Draft; unplaced: readonly string[] } {
  const entries = entriesOf(draft, language);
  const unplaced = entries.filter(hasNoTabPlace);
  const first = ({ items }: Entry) => Math.min(...items.map(({ field }) => field.TabOrder ?? 0));
  const others = entries
    .filter((one) => !hasNoTabPlace(one))
    .toSorted((one, other) => compare(first(one), first(other)));
  return { draft: placed(draft, [...unplaced, ...others]), unplaced: unplaced.map(({ key }) => key) };
}

/** A fixed text comes to the phone, at the top, or goes from it. */
export function withTextOnPhone(draft: Draft, key: string, isThere: boolean): Draft {
  const item = draft.items.find((one) => one.key === key);
  if (!item || isOnPhone(item.field) === isThere) return draft;
  const language = item.field.Language ?? "";
  const set = (TabOrderMobile: number): Draft => ({
    ...draft,
    items: draft.items.map((one) => (one.key === key ? { ...one, field: { ...one.field, TabOrderMobile } } : one)),
  });
  if (!isThere) return set(0);
  const now = set(1);
  const entries = entriesOf(now, language);
  const own = entries.filter((one) => one.key === key);
  return placed(now, [...own, ...entries.filter((one) => one.key !== key)]);
}

/** The other languages in the same order as the usual one. What only they have stays behind what stands before it. */
export function alsoOrdered(draft: Draft, languages: readonly string[]): Draft {
  const ranks = new Map(entriesOf(draft, "").flatMap(({ items }, at) => items.map(({ key }) => [key, at] as const)));
  return languages.reduce((now, language) => {
    const pairs = counterparts(now, language);
    let before = -1;
    const ranked = entriesOf(now, language).map((entry) => {
      const rank = entry.items.flatMap(({ key }) => ranks.get(pairs.get(key) ?? "") ?? [])[0];
      before = rank ?? before;
      return { entry, rank: rank ?? before + 0.5 };
    });
    return placed(
      now,
      ranked.toSorted((one, other) => compare(one.rank, other.rank)).map(({ entry }) => entry),
    );
  }, draft);
}
