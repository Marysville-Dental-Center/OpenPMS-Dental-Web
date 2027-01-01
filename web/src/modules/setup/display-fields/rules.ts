// SPDX-License-Identifier: AGPL-3.0-or-later
// Display Fields (DisplayFields.cs, FormDisplayFields.cs, FormDisplayFieldsOrthoChart.cs, FormDisplayFieldOrthoEdit.cs): which columns a list
// shows, in which order, under which heading and how wide.
import type { Operations, Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";
import { Letters, screenInch } from "../../../app/sheets/letters";
import { available, type Condition, usual } from "./columns.data";

export type Category = Schemas["DisplayFieldCategory"];
type Stored = ListRows["DisplayFields"];

/** By their names. Patient Search is the Central Manager's, and None are the views of the Chart. */
export const categories: readonly { value: Category; text: string }[] = [
  { value: "ArManagerExcludedGrid", text: "A/R Manager Excluded Grid" },
  { value: "ArManagerSentGrid", text: "A/R Manager Sent Grid" },
  { value: "ArManagerUnsentGrid", text: "A/R Manager Unsent Grid" },
  { value: "AccountModule", text: "Account Module" },
  { value: "AccountModuleServiceDateView", text: "Account Module Service Date View" },
  { value: "AccountPatientInformation", text: "Account Patient Information" },
  { value: "AppointmentBubble", text: "Appointment Bubble" },
  { value: "AppointmentEdit", text: "Appointment Edit" },
  { value: "ChartPatientInformation", text: "Chart Patient Information" },
  { value: "ERA", text: "ERA" },
  { value: "FamilyRecallGrid", text: "Family Recall Grid" },
  { value: "LimitedCustomStatement", text: "Limited Custom Statement" },
  { value: "OrthoChart", text: "Ortho Chart" },
  { value: "OutstandingInsReport", text: "Outstanding Ins Report" },
  { value: "PatientInformation", text: "Patient Information" },
  { value: "PatientSelect", text: "Patient Select" },
  { value: "PlannedAppointmentEdit", text: "Planned Appointment Edit" },
  { value: "ProcedureGroupNote", text: "Procedure Group Note" },
  { value: "RecallList", text: "Recall List" },
  { value: "StatementMainGrid", text: "Statement Main Grid" },
  { value: "SuperFamilyGridCols", text: "SuperFamily Grid Columns" },
  { value: "TreatmentPlanModule", text: "Treatment Plan Module" },
];

/** What the practice uses. */
export type Uses = Readonly<Record<"clinics" | "hospitals" | "ehr" | "medical" | "ecw", boolean>>;
const holds = (only: Condition, uses: Uses): boolean =>
  ({
    "": true,
    clinics: uses.clinics,
    noClinics: !uses.clinics,
    hospitals: uses.hospitals,
    ehr: uses.ehr,
    medical: uses.medical,
    dental: !uses.medical,
    noEcw: !uses.ecw,
  })[only];

export interface Column {
  InternalName: string;
  /** Another heading. Of a patient field: its name. */
  Description: string;
  /** The heading of a patient field, where it isn't its name. */
  DescriptionOverride: string;
  ColumnWidth: number;
}
const column = (InternalName: string, ColumnWidth: number, Description = ""): Column => ({
  InternalName,
  Description,
  DescriptionOverride: "",
  ColumnWidth,
});

const listed = (all: typeof available, category: Category, uses: Uses): readonly Column[] =>
  (all[category] ?? []).flatMap(([name, width, only = "", text]) =>
    holds(only, uses) ? column(name, width, text) : [],
  );
export const usualColumns = (category: Category, uses: Uses): readonly Column[] => listed(usual, category, uses);
/** All that the program knows, with the practice's own fields of patients where they can be chosen. */
export const allColumns = (category: Category, uses: Uses, fields: readonly string[]): readonly Column[] => [
  ...listed(available, category, uses),
  ...(category === "SuperFamilyGridCols" ? fields.map((name) => column("", 100, name)) : []),
];
const isSame = (one: Column, other: Column): boolean =>
  one.InternalName === other.InternalName && (one.InternalName !== "" || one.Description === other.Description);
export const without = (all: readonly Column[], shown: readonly Column[]): readonly Column[] =>
  all.filter((one) => !shown.some((other) => isSame(one, other)));

/** What belongs to a feature that was switched off since. */
const ofFeatures: Partial<Record<string, "hospitals" | "ehr">> = {
  "Tobacco Use": "ehr",
  "Admit Date": "hospitals",
  "Discharge Date": "hospitals",
};
/** As stored, or the usual ones where nothing is. */
export function shownColumns(category: Category, rows: readonly Partial<Stored>[], uses: Uses): readonly Column[] {
  if (rows.length === 0) return usualColumns(category, uses);
  return rows
    .map((one) => ({
      ...column(one.InternalName ?? "", one.ColumnWidth ?? 0, one.Description ?? ""),
      DescriptionOverride: one.DescriptionOverride ?? "",
    }))
    .filter(({ InternalName }) => {
      const feature = category === "ChartPatientInformation" ? ofFeatures[InternalName] : undefined;
      return !feature || uses[feature];
    });
}

/** These can't be taken away. */
export const isNeeded = (category: Category, { InternalName }: Column): boolean =>
  category === "ERA" && ["Recd", "Patient"].includes(InternalName);
export const headOf = ({ InternalName, Description, DescriptionOverride }: Column): string =>
  DescriptionOverride.trim() || Description || InternalName;

/** Without rows of its own a list follows the program, also when that changes. */
export function isUsual(category: Category, columns: readonly Column[], uses: Uses): boolean {
  const all = usualColumns(category, uses);
  return (
    columns.length === all.length &&
    columns.every(
      (one, at) =>
        one.Description === "" &&
        one.InternalName === all[at]?.InternalName &&
        one.ColumnWidth === all[at]?.ColumnWidth,
    )
  );
}
export function columnsFault(columns: readonly Column[]): string | null {
  const texts = columns.map(({ Description }) => Description).filter(Boolean);
  const isTwice = new Set(texts).size < texts.length;
  return isTwice || texts.some((text) => columns.some(({ InternalName }) => InternalName === text))
    ? "Display Fields cannot have duplicate descriptions or descriptions matching FieldName. Fix all entries before saving."
    : null;
}
/**
 * One line of a pick list changes places with the one above or below it. `at`: where the cursor stands; afterwards it stands in the same line.
 */
export function withLineMoved(text: string, at: number, by: -1 | 1): { text: string; at: number } {
  const lines = text.split("\n");
  const before = text.slice(0, at).split("\n");
  const from = before.length - 1;
  const [moved, other] = [lines[from], lines[from + by]];
  if (moved === undefined || other === undefined) return { text, at };
  const next = lines.map((line, place) => (place === from ? other : place === from + by ? moved : line));
  const column = before.at(-1)?.length ?? 0;
  return {
    text: next.join("\n"),
    at: next.slice(0, from + by).reduce((sum, { length }) => sum + length + 1, column),
  };
}
const headings = Letters.of({ family: "Microsoft Sans Serif", size: 8.25, isBold: false }, screenInch);
/** As wide as a heading is in the letters of the Windows app's lists. */
export const leastWidth = (heading: string): number =>
  Math.ceil(headings?.lines(heading, null, null, "word")[0]?.width ?? 0);

export const widthFault = (text: string): string | null =>
  /^\d{1,4}$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= 2000 ? null : "1 to 2000";

// ---- The ortho chart --------------------------------------------------------------------------------------------------------------------

/** `key` is its number; below zero while it isn't saved. */
export interface Field {
  key: number;
  InternalName: string;
  /** What the charts of patients name it by. */
  Description: string;
  DescriptionOverride: string;
  ColumnWidth: number;
  PickList: string;
}
/** A field on a tab. Without a width of its own it has that of the field. */
export interface Placed {
  field: number;
  width: number;
}
export interface Ortho {
  fields: readonly Field[];
  /** By the number of the tab. */
  tabs: Readonly<Record<number, readonly Placed[]>>;
}
type Tab = ListRows["OrthoChartTabs"];
type Link = ListRows["OrthoChartTabLinks"];

/** All fields: those stored, and the names that patients have in their charts. */
export function orthoOf(
  stored: readonly Stored[],
  tabs: readonly Tab[],
  links: readonly Link[],
  names: readonly string[],
): Ortho {
  const own = stored
    .filter(({ Category: category }) => category === "OrthoChart")
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
    .map((one) => ({
      key: one.DisplayFieldNum,
      InternalName: one.InternalName,
      Description: one.Description,
      DescriptionOverride: one.DescriptionOverride ?? "",
      ColumnWidth: one.ColumnWidth,
      PickList: one.PickList ?? "",
    }));
  const others = [...new Set([...names, "Signature"])].filter((name) => !own.some((one) => one.Description === name));
  return {
    fields: [...own, ...others.map((name, at) => ({ ...blank, key: -1 - at, Description: name, ColumnWidth: 20 }))],
    tabs: Object.fromEntries(
      tabs.map(({ OrthoChartTabNum }) => [OrthoChartTabNum, placedOn(OrthoChartTabNum, links, own)]),
    ),
  };
}
const blank = { InternalName: "", Description: "", DescriptionOverride: "", ColumnWidth: 100, PickList: "" };
export const placedOn = (tab: number, links: readonly Link[], fields: readonly Field[]): readonly Placed[] =>
  links
    .filter((one) => one.OrthoChartTabNum === tab && fields.some(({ key }) => key === one.DisplayFieldNum))
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
    .map((one) => ({ field: one.DisplayFieldNum ?? 0, width: one.ColumnWidthOverride }));

export const typeOf = ({ InternalName, PickList }: Field): "Text" | "Pick List" | "Signature" | "Provider" =>
  PickList ? "Pick List" : InternalName === "Signature" || InternalName === "Provider" ? InternalName : "Text";

/** By a name: one that is there already, or a new one. */
export function withField(
  { fields, tabs }: Ortho,
  tab: number,
  name: string,
): { ortho: Ortho; fault: null } | { ortho: null; fault: string } {
  const now = tabs[tab] ?? [];
  const known = fields.find(({ Description }) => Description === name);
  if (known && now.some(({ field }) => field === known.key))
    return { ortho: null, fault: "That field is already displaying." };
  const field = known ?? { ...blank, key: Math.min(0, ...fields.map(({ key }) => key)) - 1, Description: name };
  return {
    ortho: {
      fields: known ? fields : [...fields, field],
      tabs: { ...tabs, [tab]: [...now, { field: field.key, width: 0 }] },
    },
    fault: null,
  };
}
/** A field by its number, or by its name while it has none: the numbers below zero are only this page's. */
const idOf = ({ key, Description }: Field): string => (key > 0 ? `#${key}` : `+${Description}`);
const textOfField = ({ key: _, ...field }: Field): string => JSON.stringify(field);

/**
 * What somebody else has stored while one changed the fields here: each field and each tab is as whoever changed it has it. What both changed
 * stays as it is here, and is named in `both`. `base`: as it was stored when one began.
 */
export function joinedOrtho(
  base: Ortho,
  mine: Ortho,
  theirs: Ortho,
  tabNames: Readonly<Record<number, string>>,
): { ortho: Ortho; both: readonly string[] } {
  const both: string[] = [];
  const pick = <T>(was: T, own: T, now: T, textOf: (one: T) => string, name: string): T => {
    const [before, here, there] = [was, own, now].map(textOf);
    if (here === before || here === there) return now;
    if (there !== before) both.push(name);
    return own;
  };
  const columnsOf = ({ fields, tabs }: Ortho, tab: number) =>
    tabs[tab]?.flatMap(({ field, width }) => {
      const of = fields.find(({ key }) => key === field);
      return of ? [{ of, width }] : [];
    });
  const idNow = (field: Field): string => {
    const known = theirs.fields.find((one) => idOf(one) === idOf(field));
    // One that is new here, and that somebody else has stored by the same name.
    return idOf(known ?? theirs.fields.find(({ Description }) => Description === field.Description) ?? field);
  };
  const columnsText = (columns: ReturnType<typeof columnsOf>) =>
    JSON.stringify(columns?.map(({ of, width }) => [idNow(of), width]));
  const tabs = Object.keys(theirs.tabs).map(Number);
  const placed = tabs.map((tab) => {
    const now = columnsOf(theirs, tab);
    const own = columnsOf(mine, tab);
    return own ? pick(columnsOf(base, tab), own, now, columnsText, tabNames[tab] ?? "") : now;
  });
  const fields = theirs.fields.map((now) => {
    const at = ({ fields }: Ortho) => fields.find((one) => idNow(one) === idOf(now));
    const [was, own] = [at(base), at(mine)];
    return own && was ? { ...pick(was, own, now, textOfField, now.Description), key: now.key } : now;
  });
  // What one has added, and what somebody else has deleted while one put it on a tab: it is made anew.
  for (const { of } of placed.flatMap((columns) => columns ?? [])) {
    if (fields.some((one, at) => idOf(theirs.fields[at] ?? one) === idNow(of))) continue;
    fields.push({ ...of, key: Math.min(0, ...fields.map(({ key }) => key)) - 1 });
  }
  const keyOf = (field: Field): number => {
    const at = theirs.fields.findIndex((one) => idOf(one) === idNow(field));
    return (at < 0 ? fields.find(({ Description }) => Description === field.Description) : fields[at])?.key ?? 0;
  };
  return {
    ortho: {
      fields,
      tabs: Object.fromEntries(
        tabs.map((tab, at) => [tab, (placed[at] ?? []).map(({ of, width }) => ({ field: keyOf(of), width }))]),
      ),
    },
    both,
  };
}

export const isOnOther = ({ tabs }: Ortho, tab: number, field: number): boolean =>
  Object.entries(tabs).some(([key, placed]) => Number(key) !== tab && placed.some((one) => one.field === field));

export function fieldFault(field: Field, isPickList: boolean, others: readonly Field[]): string | null {
  if (!field.Description.trim()) return "Internal Name cannot be blank.";
  if (others.some((one) => one.key !== field.key && one.Description === field.Description))
    return "An ortho chart field with that Internal Name already exists.";
  return isPickList && !field.PickList.trim() ? "Pick list values must be entered first" : null;
}

const onTabs = ({ fields, tabs }: Ortho): readonly Field[] =>
  fields.filter(({ key }) => Object.values(tabs).some((placed) => placed.some(({ field }) => field === key)));
export function orthoFault(ortho: Ortho): string | null {
  const signatures = onTabs(ortho).filter(({ InternalName }) => InternalName === "Signature");
  return signatures.length > 1
    ? `Only one display field can be a signature field. These are: ${signatures.map(({ Description }) => Description).join(", ")}`
    : null;
}

/** What is saved. `tabs` are those that aren't hidden: of the others everything stays. */
export function orthoBody(ortho: Ortho, tabs: readonly number[]): Operations["saveOrthoChartColumns"]["Body"] {
  const used = onTabs({ ...ortho, tabs: Object.fromEntries(tabs.map((tab) => [tab, ortho.tabs[tab] ?? []])) });
  const nameOf = (key: number) => ortho.fields.find((one) => one.key === key)?.Description ?? "";
  return {
    Fields: used.map(({ key, InternalName, ...one }, ItemOrder) => ({
      ...(key > 0 && { DisplayFieldNum: key }),
      ...one,
      InternalName: InternalName === "Signature" || InternalName === "Provider" ? InternalName : "",
      ItemOrder,
    })),
    DeletedFields: ortho.fields.filter((one) => one.key > 0 && !used.includes(one)).map(({ key }) => key),
    Tabs: tabs.map((OrthoChartTabNum) => ({
      OrthoChartTabNum,
      Columns: (ortho.tabs[OrthoChartTabNum] ?? []).map(({ field, width }) => ({
        Description: nameOf(field),
        ColumnWidthOverride: width,
      })),
    })),
  };
}
