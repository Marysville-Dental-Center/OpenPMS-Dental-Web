// SPDX-License-Identifier: AGPL-3.0-or-later
// The teeth of an image: how they are said, typed and stored. After the Windows app's ImageTeeth.cs, Tooth.ParseRange and FormToothPicker.cs.
import { toothShown } from "../../app/teeth";
import {
  isToothId,
  type Numbering,
  permanentTeeth,
  primaryTeeth,
  type ToothId,
  toothLabel,
} from "../../ui/tooth-chart/teeth";

/** By the number in the preference UseInternationalToothNumbers. */
const numberings: readonly Numbering[] = ["universal", "fdi", "haderup", "palmer"];

export const numberingOf = (toothNumbers: number): Numbering => numberings[toothNumbers] ?? "universal";

/** "Tooth: 3" or "Teeth: 3, 4", in the practice's numbering. Stored is always the American one. */
export function teethWords(stored: string | undefined, toothNumbers: number): string {
  const teeth = (stored ?? "")
    .split(",")
    .map((one) => one.trim())
    .filter(Boolean);
  if (teeth.length === 0) return "";
  const numbering = numberingOf(toothNumbers);
  return `${teeth.length > 1 ? "Teeth" : "Tooth"}: ${teeth.map((one) => nameOf(one, numbering)).join(", ")}`;
}

function nameOf(tooth: string, numbering: Numbering): string {
  if (!/^([1-9]|[12]\d|3[0-2]|[A-T])$/.test(tooth)) return tooth;
  const label = toothLabel(tooth as ToothId, numbering);
  // Palmer's number is the same in each quarter of the mouth.
  return numbering === "palmer" ? `${label} (${tooth})` : label;
}

// ---- Stored and typed ------------------------------------------------------------------------------------------------------------------

/** Permanent teeth by number, then primary ones by letter (Tooth.ToOrdinal). */
const inOrder: readonly ToothId[] = [...permanentTeeth, ...primaryTeeth];

/** What is stored, without what is no tooth. */
export const splitTeeth = (stored: string): ReadonlySet<ToothId> =>
  new Set(
    stored
      .split(",")
      .map((one) => one.trim())
      .filter(isToothId),
  );
/** As it is stored: permanent ones first, each once, with commas. */
export const joinTeeth = (teeth: ReadonlySet<ToothId>): string => inOrder.filter((tooth) => teeth.has(tooth)).join(",");

/** "3-5, 14", in the practice's numbering. */
export function readTeeth(text: string, numbering: Numbering): { value: string; fault: null } | { fault: string } {
  const byName = new Map(inOrder.map((tooth) => [toothShown(tooth, numbering).toUpperCase(), tooth]));
  const found = new Set<ToothId>();
  for (const entry of text.replaceAll(/\s/g, "").toUpperCase().split(",")) {
    if (!entry) continue;
    const ends: number[] = [];
    for (const name of entry.split("-", 2)) {
      const tooth = byName.get(name);
      if (!tooth) return { fault: `${name || entry} is not a valid tooth number.` };
      ends.push(inOrder.indexOf(tooth));
    }
    const [from = 0, to = from] = ends;
    if (to < from) return { fault: "Range specified is impossible." };
    for (const tooth of inOrder.slice(from, to + 1)) found.add(tooth);
  }
  return { value: joinTeeth(found), fault: null };
}

const permanent = (from: number, to: number): ToothId[] => permanentTeeth.slice(from - 1, to);
/** As one looks at the patient. `from` is the column of the first one. */
export const toothRows: readonly { name: string; from: number; teeth: readonly ToothId[] }[] = [
  { name: "Upper", from: 0, teeth: permanent(1, 16) },
  { name: "Upper primary", from: 3, teeth: primaryTeeth.slice(0, 10) },
  { name: "Lower primary", from: 3, teeth: primaryTeeth.slice(10).reverse() },
  { name: "Lower", from: 0, teeth: permanent(17, 32).reverse() },
];
/** The permanent teeth of each quarter, and the six in front of each jaw. */
export const toothGroups: readonly { text: string; name: string; teeth: readonly ToothId[] }[] = [
  { text: "UR", name: "upper right", teeth: permanent(1, 8) },
  { text: "UA", name: "upper front", teeth: permanent(6, 11) },
  { text: "UL", name: "upper left", teeth: permanent(9, 16) },
  { text: "LL", name: "lower left", teeth: permanent(17, 24) },
  { text: "LA", name: "lower front", teeth: permanent(22, 27) },
  { text: "LR", name: "lower right", teeth: permanent(25, 32) },
];

/** All of a group, or none of it when all are there already. */
export function withGroup(teeth: ReadonlySet<ToothId>, group: readonly ToothId[]): Set<ToothId> {
  const next = new Set(teeth);
  const hasAll = group.every((tooth) => teeth.has(tooth));
  for (const tooth of group) hasAll ? next.delete(tooth) : next.add(tooth);
  return next;
}
/** Dragged along a row: each tooth between the two becomes what the first one becomes. */
export function withDrag(
  teeth: ReadonlySet<ToothId>,
  row: readonly ToothId[],
  from: ToothId,
  to: ToothId,
): Set<ToothId> {
  const next = new Set(teeth);
  const [first, last] = [row.indexOf(from), row.indexOf(to)].sort((one, other) => one - other) as [number, number];
  for (const tooth of row.slice(first, last + 1)) teeth.has(from) ? next.delete(tooth) : next.add(tooth);
  return next;
}
