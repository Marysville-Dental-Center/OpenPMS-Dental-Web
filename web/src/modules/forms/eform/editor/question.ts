// SPDX-License-Identifier: AGPL-3.0-or-later
// Changing what a field asks: its label, its choices and where its answer belongs (FrmEFormTextBoxEdit, …DateFieldEdit, …CheckBoxEdit, …RadioButtonsEdit,
// …SigBoxEdit). A condition names its parent by the label, and the answer by its words: so what hangs on a field goes along when these change.
import type { Schemas } from "../../../../api/types";
import { mayLead, minor } from "../rules";
import { choicesOf, hangingOn, type OfPractice, practiceSigner, signerUse } from "./conditions";
import type { FieldDef, Item } from "./draft";
import type { Link } from "./kinds";
import { labelOf, sheetsOf } from "./order";

const change = (items: readonly Item[], key: string, to: (field: FieldDef) => FieldDef): readonly Item[] =>
  items.map((item) => (item.key === key ? { key, field: to(item.field) } : item));
export const withField = (items: readonly Item[], key: string, members: Partial<FieldDef>): readonly Item[] =>
  change(items, key, (field) => ({ ...field, ...members }));

// ---- What hangs on it goes along ------------------------------------------------------------------------------------------------------

/**
 * Fields that go by a word, and the word as they have it now. It is looked up when somebody begins to type and kept until they are done: on the way
 * the word can be empty, or that of another one.
 */
export interface Followers {
  keys: ReadonlySet<string>;
  word: string;
}
const isLead = ({ field }: Item) => field.FieldType !== undefined && mayLead.includes(field.FieldType);

/** Those that hang on it by its label. None when another one has the same: then nobody can say on which of them. */
export function followersOfLabel(items: readonly Item[], item: Item): Followers {
  const word = labelOf(item);
  const isAlone = items.filter((one) => isLead(one) && labelOf(one) === word).length === 1;
  return { keys: new Set(isAlone ? hangingOn(item, items).map(({ key }) => key) : []), word };
}
/** A label by which nothing can go: they keep the one from before, and are marked. */
const isName = (word: string) => word.trim() !== "" && word.toLowerCase() !== minor.toLowerCase();

export function withLabel(
  items: readonly Item[],
  key: string,
  ValueLabel: string,
  followers: Followers,
): { items: readonly Item[]; followers: Followers } {
  const named = withField(items, key, { ValueLabel });
  const word = ValueLabel.slice(0, 255);
  if (!isName(word)) return { items: named, followers };
  return {
    items: named.map((one) =>
      followers.keys.has(one.key) ? { key: one.key, field: { ...one.field, ConditionalParent: word } } : one,
    ),
    followers: { ...followers, word },
  };
}

// ---- Choices ---------------------------------------------------------------------------------------------------------------------------

/** What the patient reads, and what is stored for it. */
export interface Row {
  shown: string;
  stored: string;
}
export function rowsOf({ PickListVis = "", PickListDb = "" }: FieldDef): readonly Row[] {
  if (PickListVis === "" && PickListDb === "") return [];
  const stored = PickListDb.split("|");
  return PickListVis.split("|").map((shown, at) => ({ shown, stored: stored[at] ?? "" }));
}
/** The sign stands between two of them, so none can have it. */
const bare = (text: string) => text.replaceAll("|", "");

/** `from`: where each of them stood; `null` for a new one. Their texts in other languages go along, and a new one begins with the usual words. */
export function withRows(field: FieldDef, rows: readonly (Row & { from: number | null })[]): FieldDef {
  const before = rowsOf(field);
  return {
    ...field,
    PickListVis: rows.map(({ shown }) => bare(shown)).join("|"),
    PickListDb: rows.map(({ stored }) => bare(stored)).join("|"),
    Translations: field.Translations.map((one) => {
      const [label = "", ...texts] = one.Translation.split("|");
      if (texts.length !== before.length) return one;
      // What nobody has said in that language yet are the usual words, and stays so.
      const isUsual = (from: number) => texts[from] === before[from]?.shown;
      const moved = rows.map(({ from, shown }) => (from === null || isUsual(from) ? bare(shown) : (texts[from] ?? "")));
      return { ...one, Translation: [label, ...moved].join("|") };
    }),
  };
}
export const keptRows = (field: FieldDef): readonly (Row & { from: number })[] =>
  rowsOf(field).map((row, from) => ({ ...row, from }));

const answersIn = ({ field }: Item) => (field.ConditionalValue ?? "").split("|");
/** Those that show by this choice. None when two choices have the same words. */
export function followersOfChoice(items: readonly Item[], item: Item, at: number): Followers {
  const words = choicesOf(item);
  const word = words[at] ?? "";
  const isAlone = word !== "" && words.filter((one) => one === word).length === 1;
  const children = isAlone ? hangingOn(item, items).filter((one) => answersIn(one).includes(word)) : [];
  return { keys: new Set(children.map(({ key }) => key)), word };
}
export function withWords(
  items: readonly Item[],
  key: string,
  at: number,
  shown: string,
  followers: Followers,
): { items: readonly Item[]; followers: Followers } {
  const named = change(items, key, (field) =>
    withRows(
      field,
      keptRows(field).map((row) => (row.from === at ? { ...row, shown } : row)),
    ),
  );
  const item = named.find((one) => one.key === key);
  const word = item ? (choicesOf(item)[at] ?? "") : "";
  if (!word.trim()) return { items: named, followers };
  return {
    items: named.map((one) =>
      followers.keys.has(one.key)
        ? {
            key: one.key,
            field: {
              ...one.field,
              ConditionalValue: answersIn(one)
                .map((answer) => (answer === followers.word ? word : answer))
                .join("|"),
            },
          }
        : one,
    ),
    followers: { ...followers, word },
  };
}

// ---- Where the answer belongs -----------------------------------------------------------------------------------------------------------

/** Choices that somebody has made here, and that another link would take away. */
export function hasOwnChoices(field: FieldDef, now: Link | undefined): boolean {
  const rows = rowsOf(field);
  const usual = now?.Choices ?? [];
  const isUsual =
    rows.length === usual.length &&
    rows.every(({ shown, stored }, at) => shown === usual[at]?.Shown && stored === usual[at]?.Stored);
  return rows.some(({ shown }) => shown.trim() !== "") && !isUsual;
}

/** Another link. What it doesn't allow goes with it: importing by itself, the guarantor's answer, being required. */
export function withLink(field: FieldDef, link: Link, name: string, keepsChoices: boolean): FieldDef {
  const linked: FieldDef = {
    ...field,
    DbLink: link.DbLink + (link.NeedsName ? name : ""),
    ValueLabel: field.ValueLabel?.trim() ? field.ValueLabel : link.NeedsName ? name : link.Label,
    ...(field.AutoImport && !link.CanAutoImport && { AutoImport: false }),
    ...(field.PrefillFromGuar && !link.CanPrefillFromGuar && { PrefillFromGuar: false }),
    ...(field.IsRequired && !link.CanBeRequired && { IsRequired: false }),
  };
  if (field.FieldType !== "RadioButtons") return linked;
  // What was stored for a choice belonged to the other link.
  if (keepsChoices || link.Choices.length === 0)
    return withRows(
      linked,
      keptRows(linked).map((row) => ({
        ...row,
        stored: link.StoredValues.includes(row.stored) ? row.stored : "",
      })),
    );
  return withRows(
    linked,
    link.Choices.map(({ Shown, Stored }) => ({ shown: Shown, stored: Stored, from: null })),
  );
}

/** What goes into the chart by itself has to be answered, but for a check box and insurance: nothing could be told from empty. */
export const withAutoImport = (field: FieldDef, AutoImport: boolean): FieldDef => ({
  ...field,
  AutoImport,
  IsRequired: Boolean(field.IsRequired) || (AutoImport && mustBeAnswered(field)),
});
export const mustBeAnswered = ({ FieldType }: FieldDef): boolean => FieldType !== "CheckBox" && FieldType !== "InsPick";

type Use = NonNullable<ReturnType<typeof signerUse>>;
/** None takes only the two names away that say who signs, and leaves any other. */
export const withUse = (field: FieldDef, use: Use | null): FieldDef => ({
  ...field,
  ReportableName: use ?? (signerUse({ key: "", field }) ? "" : (field.ReportableName ?? "")),
});
/** As it is typed. One of the two is written as the server knows it. */
export const withReportableName = (field: FieldDef, ReportableName: string): FieldDef => ({
  ...field,
  ReportableName: signerUse({ key: "", field: { ...field, ReportableName } }) ?? ReportableName,
});

/** The patient, or somebody of the practice. What stands before the end of the name stays; any other name is nobody's business here. */
export function withSigner(field: FieldDef, who: OfPractice | null): FieldDef {
  const name = (field.ReportableName ?? "").trim();
  const now = practiceSigner(field);
  if (who === null) return now ? { ...field, ReportableName: "" } : field;
  const begins = now ? name.slice(0, -`_${now}_signature`.length) : "form";
  return { ...field, ReportableName: `${begins}_${who}_signature` };
}

// ---- Its place -------------------------------------------------------------------------------------------------------------------------

export const rowOf = (items: readonly Item[], key: string): readonly Item[] =>
  sheetsOf(items)
    .flatMap(({ rows }) => rows)
    .find((row) => row.some((one) => one.key === key)) ?? [];
/** A row has one kind of width: all of it changes. */
export function withPercent(items: readonly Item[], key: string, IsWidthPercentage: boolean): readonly Item[] {
  const row = new Set(rowOf(items, key).map((one) => one.key));
  return items.map((one) =>
    row.has(one.key)
      ? {
          key: one.key,
          field: { ...one.field, IsWidthPercentage, ...(!IsWidthPercentage && { MinWidth: 0 }) },
        }
      : one,
  );
}

/** How wide somebody has pulled it, and its row, in the units of the screen. */
export interface Pulled {
  width: number;
  row: number;
  /** The size of a letter, which the program has at 11.5 of its units. */
  letter: number;
  isAlone: boolean;
}
/** In the kind of width that its row has. Alone and pulled to the end, it has the full width, whatever the screen. */
export function withPulled(
  items: readonly Item[],
  key: string,
  { width, row, letter, isAlone }: Pulled,
): readonly Item[] {
  const field = items.find((one) => one.key === key)?.field;
  if (!field || row <= 0) return items;
  const Width =
    isAlone && width >= row - letter / 2
      ? 0
      : field.IsWidthPercentage
        ? Math.min(100, Math.max(5, Math.round((width / row) * 100)))
        : Math.max(20, Math.round(((Math.min(width, row) / letter) * 11.5) / 5) * 5);
  return Width === field.Width ? items : withField(items, key, { Width });
}

// ---- A new one -------------------------------------------------------------------------------------------------------------------------

const hasNoBorder: readonly (string | undefined)[] = ["SigBox", "MedicationList", "PageBreak"];
export type FieldType = Schemas["EnumEFormFieldType"];
/** As the program begins one (the buttons of FrmEFormDefEdit), with the border that most fields of this form have. `given`: what the server says of it. */
export function newField(FieldType: FieldType, items: readonly Item[], given: object = {}): FieldDef {
  const framed = items.filter(({ field }) => !hasNoBorder.includes(field.FieldType));
  const isMost = framed.filter(({ field }) => field.Border === "ThreeD").length * 2 > framed.length;
  const Border: Schemas["EnumEFormBorder"] = isMost && !hasNoBorder.includes(FieldType) ? "ThreeD" : "None";
  const { ItemOrder: _, EFormFieldDefNum: __, ...more } = given as FieldDef & { ItemOrder?: number };
  const usual = { FontScale: 100, SpaceBelow: -1, SpaceToRight: -1, Border };
  return { ...usual, ...begunAs(FieldType, items), ...more, FieldType, Translations: [] };
}
function begunAs(FieldType: FieldType, items: readonly Item[]): Partial<FieldDef> {
  if (FieldType === "SigBox") return { ValueLabel: "Signature" };
  if (FieldType === "PatientList") return { ValueLabel: '{"Label":"Subscriber"}' };
  if (FieldType !== "InsPick") return {};
  // The first place about which nothing asks yet.
  const isAsked = (link: string) => items.some(({ field }) => field.FieldType === "InsPick" && field.DbLink === link);
  const place = [
    { ValueLabel: "Primary Insurance", DbLink: "ins1PlanFromList" },
    { ValueLabel: "Secondary Insurance", DbLink: "ins2PlanFromList" },
  ].find(({ DbLink }) => !isAsked(DbLink));
  return { ...(place ?? { ValueLabel: "Insurance" }), PickListVis: "None|New|Existing" };
}
/** The questions about a new insurance: they show by the answer New of the one that was added. */
export const withInsuranceFields = (pick: FieldDef, fields: readonly object[], items: readonly Item[]): FieldDef[] =>
  fields.map((one) => ({
    ...newField((one as FieldDef).FieldType ?? "TextField", items, one),
    ConditionalParent: (pick.ValueLabel ?? "").slice(0, 255),
    ConditionalValue: (pick.PickListVis ?? "").split("|")[1] ?? "New",
  }));
