// SPDX-License-Identifier: AGPL-3.0-or-later
// Add Procs: rows of a code with the teeth and the surfaces or the area that one types, and what is sent of them. Which procedures come of a
// row, with which fees, and what it lacks, the API says; here stands only what one would see in the row anyway.
import type { Schemas } from "../../api/types";
import type { Numbering } from "../../ui/tooth-chart/teeth";
import type { Code } from "./lists";
import { readTeeth } from "./typing";

// What `createProcedures` takes and answers with the feature `ProcedurePicks`. These types go when the page's specification has them.

export interface Picked {
  ProcButtonQuickNum?: number;
  CodeNum?: number;
  TeethSelected?: readonly string[];
  Surfaces?: string;
  IsLingualClassV?: boolean;
  Area?: string;
}
export type Entry = Schemas["ProcedureEntry"] & { Pick?: number };
interface Lacking {
  Entry: number;
  Kind: string;
}
/** A refusal with the entries it is about. */
export type PickProblem = Schemas["Problem"] & {
  Entries?: readonly Entry[];
  Lacking?: readonly Lacking[];
  Pick?: number;
};

export interface AddRow {
  key: number;
  code: Code;
  /** The quick button that it came from. */
  quick: number | null;
  teeth: string;
  /** Surfaces, or a quadrant, an arch or a sextant, by what the code is for. */
  place: string;
}

const places: ReadonlySet<string> = new Set(["Surf", "Quad", "Arch", "Sextant"]);
export const takesTeeth = ({ TreatArea, AreaAlsoToothRange }: Code): boolean =>
  TreatArea === "Surf" || TreatArea === "Tooth" || TreatArea === "ToothRange" || Boolean(AreaAlsoToothRange);
export const takesPlace = ({ TreatArea }: Code): boolean => places.has(TreatArea);

const areaNames: Readonly<Record<string, string>> = {
  Surf: "Surface",
  Tooth: "Tooth",
  Mouth: "Mouth",
  Quad: "Quadrant",
  Sextant: "Sextant",
  Arch: "Arch",
  ToothRange: "Tooth range",
};
export const areaName = ({ TreatArea }: Code): string => areaNames[TreatArea] ?? "";

// ---- What is typed ----------------------------------------------------------------------------------------------------------------

export interface Surfaces {
  letters: string;
  isLingualClassV: boolean;
}

/** "mo", "b5", "mol5", as they are stored. Null for what is none. The same as the Chart reads them (chart/enter/surfaces.ts). */
export function readSurfaces(word: string): Surfaces | null {
  const found = word.toUpperCase().match(/^(?:[BF]5|L5|[MOIDBFVL]|5$)+$/);
  if (!found) return null;
  const parts: readonly string[] = word.toUpperCase().match(/[BFL]5|[MOIDBFVL5]/g) ?? [];
  const letters = new Set(parts.map((part) => (/^([BF]?5|V)$/.test(part) ? "V" : (part[0] ?? ""))));
  if (letters.size !== parts.length) return null;
  return { letters: [...letters].join(""), isLingualClassV: parts.includes("L5") };
}

const areas: Readonly<Record<string, ReadonlyMap<string, string>>> = {
  Quad: new Map(["UR", "UL", "LR", "LL"].map((one) => [one, one])),
  Arch: new Map([
    ["U", "U"],
    ["L", "L"],
    ["UPPER", "U"],
    ["LOWER", "L"],
  ]),
  Sextant: new Map([1, 2, 3, 4, 5, 6].flatMap((one) => [`${one}`, `S${one}`].map((name) => [name, `${one}`] as const))),
};
const examples: Readonly<Record<string, string>> = {
  Surf: "surfaces, for example MOD",
  Quad: "a quadrant: UR, UL, LR or LL",
  Arch: "an arch: U or L",
  Sextant: "a sextant: 1 to 6",
};

/** What a row comes to. */
export interface ReadRow {
  picks: readonly Picked[];
  /** So many procedures one sees in it. */
  count: number;
  /** What one still has to type. */
  missing: string | null;
  faults: { teeth: string | null; place: string | null };
}

export function readRow({ code, quick, teeth, place }: AddRow, numbering: Numbering): ReadRow {
  const nothing = { picks: [], count: 0 };
  const typed = takesTeeth(code) ? readTeeth(teeth, numbering) : { teeth: [], fault: null };
  const words = takesPlace(code) ? place.trim() : "";
  const isSurface = code.TreatArea === "Surf";
  const surfaces = isSurface && words ? readSurfaces(words.replaceAll(/[\s,]/g, "")) : null;
  const named = isSurface
    ? []
    : words
        .toUpperCase()
        .split(/[\s,;]+/)
        .filter(Boolean);
  const found = named.map((one) => areas[code.TreatArea]?.get(one));
  const isWrong = words !== "" && (isSurface ? surfaces === null : found.includes(undefined));
  const faults = { teeth: typed.fault, place: isWrong ? `This takes ${examples[code.TreatArea]}.` : null };
  if (typed.teeth === null || isWrong) return { ...nothing, missing: null, faults };
  const numbers = typed.teeth;
  const needsTeeth = code.TreatArea === "Surf" || code.TreatArea === "Tooth" || code.TreatArea === "ToothRange";
  const missing =
    needsTeeth && numbers.length === 0
      ? code.TreatArea === "ToothRange"
        ? "Teeth are missing"
        : "Tooth is missing"
      : takesPlace(code) && !words && !(numbers.length > 0 && !isSurface)
        ? `${areaName(code)} is missing`
        : null;
  if (missing) return { ...nothing, missing, faults };
  const what: Picked = {
    ...(quick === null ? { CodeNum: code.CodeNum } : { ProcButtonQuickNum: quick }),
    ...(numbers.length > 0 && { TeethSelected: numbers }),
    ...(surfaces && { Surfaces: surfaces.letters, ...(surfaces.isLingualClassV && { IsLingualClassV: true }) }),
  };
  const all = [...new Set(found as string[])];
  return {
    picks: all.length > 0 ? all.map((Area) => ({ ...what, Area })) : [what],
    count: all.length || (isSurface || code.TreatArea === "Tooth" ? numbers.length : 1),
    missing,
    faults,
  };
}

// ---- The codes --------------------------------------------------------------------------------------------------------------------

/** Group notes are no treatment. */
const groupCode = "~GRP~";
const most = 30;

/** By code or by any words of the name. A code that is typed whole comes first, then those that begin so. */
export function findCodes(codes: readonly Code[], typed: string): readonly Code[] {
  const wanted = typed.toLowerCase().trim();
  if (!wanted) return [];
  const words = wanted.split(/\s+/);
  const rank = (code: Code) => {
    const own = code.ProcCode.toLowerCase();
    if (own === wanted) return 0;
    if (own.startsWith(wanted)) return 1;
    const text = `${own} ${code.Descript} ${code.LaymanTerm} ${code.AbbrDesc}`.toLowerCase();
    return words.every((word) => text.includes(word)) ? 2 : null;
  };
  return codes
    .flatMap((code) => {
      const at = code.ProcCode === groupCode ? null : rank(code);
      return at === null ? [] : [{ code, at }];
    })
    .sort((one, other) => one.at - other.at || one.code.ProcCode.localeCompare(other.code.ProcCode))
    .slice(0, most)
    .map(({ code }) => code);
}

// ---- What the API says ------------------------------------------------------------------------------------------------------------

/** All picks in one request, and which row each belongs to. */
export function picksOf(rows: readonly (readonly [AddRow, ReadRow])[]): {
  picks: readonly Picked[];
  of: readonly number[];
} {
  const all = rows.flatMap(([row, { picks }]) => picks.map((pick) => [row.key, pick] as const));
  return { picks: all.map(([, pick]) => pick), of: all.map(([key]) => key) };
}

const lackWords: Readonly<Record<string, string>> = {
  Tooth: "Tooth is missing",
  Surfaces: "Surface is missing",
  Quadrant: "Quadrant is missing",
  Arch: "Arch is missing",
  Sextant: "Sextant is missing",
  ToothRange: "Teeth are missing",
};

/** What a refusal says about single rows. Empty when it is about all of them. */
export function rowsRefused(problem: PickProblem, of: readonly number[]): ReadonlyMap<number, string> {
  const said = new Map<number, string>();
  const say = (pick: number | undefined, text: string) => {
    const key = pick === undefined ? undefined : of[pick];
    if (key !== undefined && !said.has(key)) said.set(key, text);
  };
  for (const { Entry, Kind } of problem.Lacking ?? [])
    say(problem.Entries?.[Entry]?.Pick, lackWords[Kind] ?? "Something is missing");
  for (const { field, message } of problem.errors ?? []) {
    const at = /^Picks\[(\d+)\]/.exec(field)?.[1];
    if (at) say(Number(at), message || "This can't be entered so.");
  }
  if (said.size === 0) {
    const text = problem.detail || problem.title;
    if (typeof problem.Entry === "number") say(problem.Entries?.[problem.Entry]?.Pick, text);
    else say(problem.Pick, text);
  }
  return said;
}
