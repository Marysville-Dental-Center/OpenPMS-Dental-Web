// SPDX-License-Identifier: AGPL-3.0-or-later
// Teeth as the program stores and writes them (Tooth in the Windows app). Inside, a tooth always has its American name.
import {
  isPrimary,
  isRightSide,
  isToothId,
  isUpper,
  type Numbering,
  placeNumber,
  type ToothId,
  teethInDrawingOrder,
  toothLabel,
  toothOfNumber,
} from "../../ui/tooth-chart/teeth";

/** The preference UseInternationalToothNumbers. */
export const numberingOf = (pref: string): Numbering =>
  (["universal", "fdi", "haderup", "palmer"] as const)[Number(pref)] ?? "universal";

export const isFront = (tooth: string): boolean => {
  if (!isToothId(tooth)) return false;
  const place = placeNumber(tooth);
  return (place >= 6 && place <= 11) || (place >= 22 && place <= 27);
};

/** As it is written in a list: with Palmer the quadrant stands before the number. */
export function showTooth(tooth: string, numbering: Numbering): string {
  if (!tooth || numbering === "universal") return tooth;
  if (!isToothId(tooth)) return numbering === "fdi" && tooth === "51" ? "99" : "-";
  const label = toothLabel(tooth, numbering);
  return numbering === "palmer" ? `${quadrantOf(tooth)}${label}` : label;
}

export function quadrantOf(tooth: string): "UR" | "UL" | "LL" | "LR" | "" {
  if (!isToothId(tooth)) return "";
  return `${isUpper(tooth) ? "U" : "L"}${isRightSide(tooth) ? "R" : "L"}`;
}

/** 1 to 32 for the permanent teeth, and the primary ones behind them from A to T. */
const ordinal = (tooth: ToothId): number => (isPrimary(tooth) ? 32 + tooth.charCodeAt(0) - 64 : placeNumber(tooth));

export const teethOf = (range: string): readonly string[] => range.replaceAll(" ", "").split(",").filter(Boolean);

/** "2,3,4,5,9" as "2-5,9". Three in a row make a dash, and no dash goes from one jaw to the other. */
export function showRange(range: string, numbering: Numbering): string {
  const all = teethOf(range);
  // Of an earlier version or an import: as it is stored
  if (!all.every(isToothId)) return range;
  const show = (tooth: ToothId | undefined) => (tooth ? showTooth(tooth, numbering) : "");
  if (all.length < 3) return all.map(show).join(",");
  const teeth = all.toSorted((one, other) => ordinal(one) - ordinal(other));
  const runs: ToothId[][] = [];
  for (const tooth of teeth) {
    const run = runs.at(-1);
    const last = run?.at(-1);
    const isNext = last && ordinal(tooth) - ordinal(last) === 1 && last !== "16" && last !== "32";
    if (run && isNext) run.push(tooth);
    else runs.push([tooth]);
  }
  return runs
    .map((run) => (run.length < 3 ? run.map(show).join(",") : `${show(run[0])}-${show(run.at(-1))}`))
    .join(",");
}

/** V, the band at the gum line, as B5 or F5; the one on the tongue's side as L5. */
export function showSurfaces(surfaces: string, tooth: string, isLingualClassV: boolean): string {
  const marked = isLingualClassV && !surfaces.includes("L5") ? surfaces.replace("L", "L5") : surfaces;
  return marked.replaceAll("V", isFront(tooth) ? "F5" : "B5");
}

/** 1 to 6; with the numbers of FDI 03 to 08. */
export function showSextant(sextant: string, numbering: Numbering): string {
  if (numbering !== "fdi") return sextant;
  return /^[1-6]$/.test(sextant) ? `0${Number(sextant) + 2}` : "00";
}

export { isPrimary, isToothId, isUpper, type Numbering, placeNumber, type ToothId, teethInDrawingOrder, toothOfNumber };
