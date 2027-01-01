// SPDX-License-Identifier: AGPL-3.0-or-later
// What auto codes, code groups and procedure buttons can't be saved with (FormAutoCodeEdit.cs, AutoCodeEdit.cs, FormCodeGroupEdit.cs,
// CodeGroupHistoryOptions.cs, FormProcButtonEdit.cs).
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";

type Code = ListRows["ProcedureCodes"];

// ---- Auto codes ----------------------------------------------------------------------------------------------------------------------

export type Condition = Schemas["AutoCondition"];
/** By what they say: of a kind an item has one condition at most. */
export const kindsOfCondition: readonly { name: string; conditions: readonly Condition[] }[] = [
  { name: "Tooth", conditions: ["Anterior", "Posterior", "Premolar", "Molar"] },
  { name: "Surfaces", conditions: ["One_Surf", "Two_Surf", "Three_Surf", "Four_Surf", "Five_Surf"] },
  { name: "Unit", conditions: ["First", "EachAdditional"] },
  { name: "Arch", conditions: ["Maxillary", "Mandibular"] },
  { name: "Dentition", conditions: ["Primary", "Permanent"] },
  { name: "Bridge", conditions: ["Pontic", "Retainer"] },
  { name: "Age", conditions: ["AgeOver18"] },
];
const all = kindsOfCondition.flatMap(({ conditions }) => conditions);
/** In the order of the program. */
const inOrder = (conditions: readonly Condition[]) => all.filter((one) => conditions.includes(one));

export interface CodeItem {
  /** Its row in the database, where it has one. */
  item: number | null;
  code: number;
  conditions: readonly Condition[];
}

/** Together the items have to answer for each tooth, and each only once. */
export function itemsFault(items: readonly CodeItem[]): string | null {
  if (items.length === 0) return "Must have at least one item in the list.";
  const count = items[0]?.conditions.length ?? 0;
  if (items.some(({ conditions }) => conditions.length !== count))
    return "All AutoCode items must have the same number of conditions.";
  if (count === 0) return null;
  const keys = items.map(({ conditions }) => inOrder(conditions).join());
  if (new Set(keys).size < keys.length) return "Cannot have two AutoCode Items with duplicate conditions.";
  const used = new Set(items.flatMap(({ conditions }) => conditions));
  const has = (...some: readonly Condition[]) => some.some((one) => used.has(one));
  const isBack = has("Posterior");
  const isMolar = has("Premolar", "Molar");
  const isSurface = has("One_Surf", "Two_Surf", "Three_Surf", "Four_Surf", "Five_Surf");
  const isUnit = has("First", "EachAdditional");
  const isArch = has("Maxillary", "Mandibular");
  const isDentition = has("Primary", "Permanent");
  const isBridge = has("Pontic", "Retainer");
  if (isBack && isMolar) return "Cannot have both Posterior and Premolar/Molar categories.";
  if (has("Anterior") && !isBack && !isMolar)
    return "Anterior condition is present without any corresponding posterior or premolar/molar condition.";
  const kinds = [isBack, isMolar, isSurface, isUnit, isArch, isDentition, isBridge].filter(Boolean).length;
  if (kinds !== count)
    return `When using ${count} condition(s), you must use conditions from ${count} logical categories. You are using conditions from ${kinds} logical categories.`;
  // Primary premolars don't exist, so these are five and not six.
  const teeth = isMolar ? (isDentition ? 5 : 3) : (isBack ? 2 : 1) * (isDentition ? 2 : 1);
  const needed = teeth * (isSurface ? 5 : 1) * (isUnit ? 2 : 1) * (isArch ? 2 : 1) * (isBridge ? 2 : 1);
  return needed === items.length
    ? null
    : `For the condition categories you are using, you should have ${needed} entries in your list. You have ${items.length}.`;
}

/** The auto code that has the procedure code already, when it is another one. */
export const otherWith = (
  code: number,
  own: number,
  items: readonly ListRows["AutoCodeItems"][],
  codes: readonly ListRows["AutoCodes"][],
): string | undefined => {
  const other = items.find(({ CodeNum, AutoCodeNum }) => CodeNum === code && AutoCodeNum !== own);
  return codes.find(({ AutoCodeNum }) => AutoCodeNum === other?.AutoCodeNum)?.Description;
};

// ---- Code groups ---------------------------------------------------------------------------------------------------------------------

export type Group = Required<Schemas["CodeGroup"]>;
export const fixedGroups: readonly { value: Group["CodeGroupFixed"]; text: string }[] = [
  { value: "None", text: "None" },
  { value: "BW", text: "Bitewing" },
  { value: "PanoFMX", text: "Pano/FMX" },
  { value: "Exam", text: "Exam" },
  { value: "Perio", text: "Perio Maintenance" },
  { value: "Prophy", text: "Prophylaxis" },
  { value: "SRP", text: "SRP" },
  { value: "FMDebride", text: "Full Debridement" },
  { value: "Fluoride", text: "Fluoride" },
  { value: "Sealant", text: "Sealant" },
];

const range = /^(.+)-(.+)$/;
/** Without spaces, and each only once. A code needs not exist. */
export function tidied(codes: string): { codes: string; fault: string | null } {
  const seen = new Set<string>();
  const entries = codes
    .replaceAll(/\s+/g, "")
    .split(",")
    .filter((one) => {
      const key = one.toUpperCase();
      if (!one || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  const wrong = entries.find((one) => {
    const [, from = "", to = ""] = range.exec(one) ?? [];
    return from.length === to.length && from.toUpperCase() > to.toUpperCase();
  });
  return { codes: entries.join(","), fault: wrong ? `The start of this range is after its end: ${wrong}` : null };
}

export const isIn = (code: string, codes: string): boolean =>
  codes.split(",").some((one) => {
    const [, from, to] = range.exec(one) ?? [];
    const sought = code.toUpperCase();
    if (from === undefined || to === undefined) return one.toUpperCase() === sought;
    return sought.length === from.length && sought >= from.toUpperCase() && sought <= to.toUpperCase();
  });

export function groupFault(group: Group, known: readonly Code[]): string | null {
  if (!group.GroupName.trim()) return "Group Name is required.";
  const { fault } = tidied(group.ProcCodes);
  if (fault) return fault;
  if (!group.ShowInHistory) return null;
  const code = group.HistProcCode.trim();
  if (!code) return "History Proc Code is required when Show In History is checked.";
  if (code.includes(",")) return "History Proc Code must be a single procedure code.";
  return known.some(({ ProcCode }) => ProcCode.toUpperCase() === code.toUpperCase())
    ? null
    : `History Proc Code is not a valid procedure code: ${code}`;
}

/** What is asked before the save: each by itself, and No ends it. */
export function groupQuestions(group: Group, before: Group | undefined): readonly string[] {
  const { codes } = tidied(group.ProcCodes);
  return [
    ...(group.ShowInHistory && !isIn(group.HistProcCode.trim(), codes)
      ? [
          "The History Proc Code is not in this group's Proc Codes, so frequency limitations that use the group will not count the history it creates. Save anyway?",
        ]
      : []),
    ...(before?.ShowInHistory && !group.ShowInHistory
      ? ["This code group's row disappears from Insurance History. Existing history procedures are kept. Continue?"]
      : []),
    ...(before && !before.IsHidden && group.IsHidden && group.ShowInHistory
      ? ["Hidden code groups keep their Insurance History row while Show In History is checked. Continue?"]
      : []),
  ];
}

/** As it is stored: history without its switch has neither code nor quadrants. */
export const groupRow = ({ ItemOrder: _, CodeGroupNum, ...group }: Group): Schemas["CodeGroupListItem"] => ({
  ...(CodeGroupNum && { CodeGroupNum }),
  ...group,
  ProcCodes: tidied(group.ProcCodes).codes,
  HistProcCode: group.ShowInHistory ? group.HistProcCode.trim() : "",
  IsPerioFourQuads: group.ShowInHistory && group.IsPerioFourQuads,
});

/** Those in use first, then the hidden ones. */
export const groupsInOrder = (groups: readonly Group[]): readonly Group[] => [
  ...groups.filter(({ IsHidden }) => !IsHidden),
  ...groups.filter(({ IsHidden }) => IsHidden),
];

// ---- Procedure buttons ---------------------------------------------------------------------------------------------------------------

export interface ButtonCode {
  code: number;
  /** Blank, or 1 to 99. */
  visit: string;
}
export interface ButtonDraft {
  Description: string;
  Category: number;
  ButtonImage: string;
  IsMultiVisit: boolean;
  codes: readonly ButtonCode[];
  autoCodes: readonly number[];
}

export function buttonFault(
  draft: ButtonDraft,
  items: readonly ListRows["AutoCodeItems"][],
  nameOf: (autoCode: number) => string,
): string | null {
  if (!draft.Description) return "You must type in a description.";
  if (draft.codes.length === 0 && draft.autoCodes.length === 0)
    return "You must pick at least one Auto Code or Procedure Code.";
  if (draft.codes.some(({ visit }) => visit.trim() && !/^[1-9]\d?$/.test(visit.trim())))
    return "A visit is blank, or a number from 1 to 99.";
  const empty = draft.autoCodes.find((one) => !items.some(({ AutoCodeNum }) => AutoCodeNum === one));
  return empty === undefined
    ? null
    : `The following AutoCode has no associated Procedure Codes: ${nameOf(empty)}. AutoCode must be setup correctly before it can be used with a Quick Proc Button.`;
}

export type Quick = Schemas["ProcButtonQuick"];
/** The quick buttons row by row, as they stand in the Chart. */
export function quickRows(quicks: readonly Quick[]): readonly { row: number; quicks: readonly Quick[] }[] {
  const rows = [...new Set(quicks.map(({ YPos = 0 }) => YPos))].toSorted((one, other) => one - other);
  return rows.map((row) => ({
    row,
    quicks: quicks
      .filter(({ YPos = 0 }) => YPos === row)
      .toSorted((one, other) => (one.ItemOrder ?? 0) - (other.ItemOrder ?? 0)),
  }));
}
/** Behind the last one of its row. */
export const placeIn = (quicks: readonly Quick[], row: number): { YPos: number; ItemOrder: number } => ({
  YPos: row,
  ItemOrder: Math.max(-1, ...quicks.filter(({ YPos = 0 }) => YPos === row).map(({ ItemOrder = 0 }) => ItemOrder)) + 1,
});
