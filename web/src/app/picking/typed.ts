// SPDX-License-Identifier: AGPL-3.0-or-later
// The line in which treatment is typed: "11 b, 12, 13 mo fil". From left to right: a status if one likes, then teeth or an area with the surfaces
// behind them, as often as needed, then what is done there: a code, or the beginning of a name. It only reads what stands there; what becomes of it,
// the API decides.
import {
  isPrimary,
  isUpper,
  type Numbering,
  placeNumber,
  type ToothId,
  teethInDrawingOrder,
} from "../../ui/tooth-chart/teeth";
import { toothShown } from "../teeth";
import type { EntryStatus } from "./server";
import { readSurfaces, type Surfaces } from "./surfaces";

export interface TypedPlace {
  teeth: readonly ToothId[];
  /** A quadrant, an arch or a sextant, as it is stored. */
  area: string | null;
  surfaces: Surfaces | null;
}

export interface Typed {
  /** Null: the one that is chosen beside the line. */
  status: EntryStatus | null;
  /** None: the teeth that are selected. */
  places: readonly TypedPlace[];
  /** Surfaces without a tooth before them, for the selected teeth. The whole of it is in `words` too, as it can be the beginning of a name. */
  surfaces: Surfaces | null;
  /** What is done there. */
  name: string;
  /** Everything behind the places, when `surfaces` were taken from it. */
  words: string;
  /** The last word, when it was read as surfaces and nothing follows: "13 fil" are three letters of a front tooth, or a filling. */
  last: string | null;
  /** What can't be read. */
  fault: string | null;
}

const statuses: Readonly<Record<string, EntryStatus>> = { tp: "TP", ec: "EC", eo: "EO", cn: "Cn", c: "C", r: "R" };
/** These two are teeth as well, so they are a status only where a tooth follows. */
const alsoTeeth = new Set(["c", "r"]);
const areas: Readonly<Record<string, string>> = { ur: "UR", ul: "UL", ll: "LL", lr: "LR", upper: "U", lower: "L" };

const known = new Map<Numbering, ReadonlyMap<string, ToothId>>();
/** What the practice calls each tooth. */
function namesOf(numbering: Numbering): ReadonlyMap<string, ToothId> {
  const before = known.get(numbering);
  if (before) return before;
  const names = new Map(teethInDrawingOrder.map((tooth) => [toothShown(tooth, numbering).toLowerCase(), tooth]));
  known.set(numbering, names);
  return names;
}

/** All teeth from one to the other, in one jaw and of one dentition; null for anything else. */
function between(from: ToothId, to: ToothId): readonly ToothId[] | null {
  if (isPrimary(from) !== isPrimary(to) || isUpper(from) !== isUpper(to)) return null;
  const [first, last] = [placeNumber(from), placeNumber(to)].toSorted((one, other) => one - other) as [number, number];
  return teethInDrawingOrder
    .filter(
      (tooth) => isPrimary(tooth) === isPrimary(from) && placeNumber(tooth) >= first && placeNumber(tooth) <= last,
    )
    .toSorted((one, other) => placeNumber(one) - placeNumber(other));
}

/** One tooth, or a run such as "2-5". A name can have a dash itself, with Haderup's numbers. */
function readTeeth(part: string, names: ReadonlyMap<string, ToothId>): readonly ToothId[] | null {
  const one = names.get(part);
  if (one) return [one];
  for (let at = part.indexOf("-"); at > 0; at = part.indexOf("-", at + 1)) {
    const [from, to] = [names.get(part.slice(0, at)), names.get(part.slice(at + 1))];
    if (from && to) return between(from, to);
  }
  return null;
}

function readPlace(word: string, numbering: Numbering): Omit<TypedPlace, "surfaces"> | null {
  const area = areas[word] ?? /^s([1-6])$/.exec(word)?.[1];
  if (area) return { teeth: [], area };
  const teeth: ToothId[] = [];
  for (const part of word.replaceAll("#", "").split(",").filter(Boolean)) {
    const found = readTeeth(part, namesOf(numbering));
    if (!found) return null;
    teeth.push(...found.filter((tooth) => !teeth.includes(tooth)));
  }
  return teeth.length > 0 ? { teeth, area: null } : null;
}

export function readTyped(text: string, numbering: Numbering): Typed {
  // A comma with a space behind it ends a place; "3,4" without one is one place with two teeth.
  const words = text
    .toLowerCase()
    .replace(/\s*,\s+|\s+,\s*/g, " , ")
    .split(/\s+/)
    .filter(Boolean);
  let at = 0;
  const isPlace = (word: string | undefined) => word !== undefined && readPlace(word, numbering) !== null;
  const first = words[0] ?? "";
  let status: EntryStatus | null = null;
  if (statuses[first] && (!alsoTeeth.has(first) || isPlace(words[1]))) {
    status = statuses[first];
    at = 1;
  }
  const places: TypedPlace[] = [];
  let fault: string | null = null;
  let last: string | null = null;
  while (at < words.length) {
    const word = words[at] as string;
    const place = readPlace(word, numbering);
    if (!place) {
      if (places.length > 0) fault = `"${word}" is no tooth here.`;
      break;
    }
    at += 1;
    const surfaces = readSurfaces(words[at] ?? "");
    if (surfaces) at += 1;
    last = surfaces && at === words.length ? (words[at - 1] ?? null) : null;
    places.push({ ...place, surfaces });
    if (words[at] !== ",") break;
    at += 1;
  }
  const rest = words.slice(at);
  const whole = rest.join(" ").replaceAll(" , ", ", ");
  const alone = places.length === 0 && rest.length > 1 ? readSurfaces(rest[0] as string) : null;
  return {
    status,
    places,
    surfaces: alone,
    name: alone ? rest.slice(1).join(" ").replaceAll(" , ", ", ") : whole,
    words: whole,
    last,
    fault,
  };
}
