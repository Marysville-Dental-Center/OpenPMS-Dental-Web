// SPDX-License-Identifier: AGPL-3.0-or-later
// What can be entered, and how it is found by what somebody types: a code, the short name of a code, or the beginning of a name.
import type { Schemas } from "../../api/types";
import type { ListRows } from "../lists";

export type Code = ListRows["ProcedureCodes"];

/** The code of a note for several procedures. It is no treatment. */
export const groupCode = "~GRP~";

/** What is asked of the practice's lists. */
export interface PickLists {
  codes: readonly Code[];
  /** In their order. */
  buttons: readonly ListRows["ProcButtons"][];
  def: (number: number | null | undefined) => ListRows["Defs"] | undefined;
  /** All of a category, hidden ones too. */
  defsOf: (category: string) => readonly ListRows["Defs"][];
}

export type QuickButton = Schemas["ProcButtonQuick"];

export type Choice =
  | { kind: "button"; num: number; name: string }
  | { kind: "quick"; num: number; name: string; code: Code | undefined }
  | { kind: "code"; num: number; name: string; code: Code };

export interface Catalog {
  /** The quick buttons in their lines, labels among them. */
  quick: readonly (readonly QuickButton[])[];
  /** The practice's categories, each with its buttons. */
  categories: readonly { num: number; name: string; buttons: readonly (Choice & { kind: "button" })[] }[];
  choices: readonly Choice[];
}

const nameOf = (code: Code) => code.LaymanTerm || code.Descript;

export function catalogOf(lists: PickLists, quicks: readonly QuickButton[]): Catalog {
  const inLines = new Map<number, QuickButton[]>();
  for (const one of quicks.toSorted((a, b) => (a.ItemOrder ?? 0) - (b.ItemOrder ?? 0)))
    inLines.set(one.YPos ?? 0, [...(inLines.get(one.YPos ?? 0) ?? []), one]);
  const quick = [...inLines].toSorted(([one], [other]) => one - other).map(([, line]) => line);
  const isVisible = (code: Code) => code.ProcCode !== groupCode && !lists.def(code.ProcCat)?.IsHidden;
  const codes = lists.codes.filter(isVisible);
  const categories = lists
    .defsOf("ProcButtonCats")
    .filter((one) => !one.IsHidden)
    .map(({ DefNum, ItemName }) => ({
      num: DefNum,
      name: ItemName,
      buttons: lists.buttons
        .filter((one) => one.Category === DefNum)
        .map((one) => ({ kind: "button" as const, num: one.ProcButtonNum, name: one.Description })),
    }));
  return {
    quick,
    categories,
    choices: [
      ...quick
        .flat()
        .filter((one) => !one.IsLabel && one.Description && one.CodeValue)
        .map((one) => ({
          kind: "quick" as const,
          num: one.ProcButtonQuickNum ?? 0,
          name: one.Description ?? "",
          code: codes.find((code) => code.ProcCode === one.CodeValue),
        })),
      ...categories.flatMap(({ buttons }) => buttons),
      ...codes.map((code) => ({ kind: "code" as const, num: code.CodeNum, name: nameOf(code), code })),
    ],
  };
}

const plain = (text: string) => text.toLowerCase().trim();
const wordsOf = (text: string) =>
  plain(text)
    .split(/[\s,./()-]+/)
    .filter(Boolean);

/** How well it fits, 0 for best; null when it doesn't. */
function rankOf(choice: Choice, wanted: string): number | null {
  const name = plain(choice.name);
  const code = choice.kind === "code" ? choice.code : undefined;
  const short = plain(code?.AbbrDesc ?? "");
  // Four digits are a code of the United States, whose letter one leaves out.
  if (code && (plain(code.ProcCode) === wanted || (/^\d{4}$/.test(wanted) && plain(code.ProcCode) === `d${wanted}`)))
    return 0;
  if (name === wanted || short === wanted) return 1;
  if (name.startsWith(wanted) || short.startsWith(wanted)) return 2;
  const all = [...wordsOf(choice.name), ...wordsOf(code?.Descript ?? ""), ...wordsOf(short)];
  return wordsOf(wanted).every((word) => all.some((one) => one.startsWith(word))) ? 3 : null;
}

const most = 8;

/**
 * Those that fit best, the buttons first. One: that is meant. Several: the person chooses. With surfaces typed, a quick button gives way to its
 * code, as a button brings its own.
 */
export function findChoices(
  { choices }: Catalog,
  name: string,
  hasSurfaces: boolean,
  /** Only what it is the beginning of, or the whole. */
  isBeginning = false,
): readonly Choice[] {
  const wanted = plain(name);
  if (!wanted) return [];
  let best: readonly Choice[] = [];
  let rank = isBeginning ? 2 : 3;
  for (const choice of choices) {
    const own = rankOf(choice, wanted);
    if (own === null || own > rank) continue;
    best = own < rank ? [choice] : [...best, choice];
    rank = own;
  }
  const meant = best.map(
    (one): Choice =>
      hasSurfaces && one.kind === "quick" && one.code
        ? { kind: "code", num: one.code.CodeNum, name: nameOf(one.code), code: one.code }
        : one,
  );
  const quick = new Set(meant.flatMap((one) => (one.kind === "quick" && one.code ? [one.code.CodeNum] : [])));
  const seen = new Set<string>();
  return meant
    .filter((one) => !(one.kind === "code" && quick.has(one.num)))
    .filter((one) => !seen.has(`${one.kind} ${one.num}`) && seen.add(`${one.kind} ${one.num}`))
    .slice(0, most);
}
