// SPDX-License-Identifier: AGPL-3.0-or-later AND GPL-2.0-or-later
// Derived from Open Dental: SparksToothChart/ToothGraphic.cs, ToothChartData.cs, OpenPmsDentalBusiness/Logic/Tooth.cs (see NOTICE).

import type { Surface } from "./content";

/** The teeth of the chart: names, neighbors, widths, places and numbers. Distances are in mm, x to the right, y up, 0 in the middle. */

export const permanentTeeth = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "11",
  "12",
  "13",
  "14",
  "15",
  "16",
  "17",
  "18",
  "19",
  "20",
  "21",
  "22",
  "23",
  "24",
  "25",
  "26",
  "27",
  "28",
  "29",
  "30",
  "31",
  "32",
] as const;

export const primaryTeeth = [
  "A",
  "B",
  "C",
  "D",
  "E",
  "F",
  "G",
  "H",
  "I",
  "J",
  "K",
  "L",
  "M",
  "N",
  "O",
  "P",
  "Q",
  "R",
  "S",
  "T",
] as const;

export type PermanentTooth = (typeof permanentTeeth)[number];
export type PrimaryTooth = (typeof primaryTeeth)[number];
export type ToothId = PermanentTooth | PrimaryTooth;

/** Where one tooth stands, and its two neighbors in time: the primary tooth before it, the permanent one after it. */
type Place = {
  readonly number: number;
  readonly primary: PrimaryTooth | null;
};

const places = new Map<PermanentTooth, Place>(
  permanentTeeth.map((tooth, index) => {
    const number = index + 1;
    // Tooth.PermToPri: A to J stand at 4 to 13, K to T at 20 to 29.
    const letter = number >= 4 && number <= 13 ? number - 4 : number >= 20 && number <= 29 ? number - 10 : -1;
    return [tooth, { number, primary: primaryTeeth[letter] ?? null }];
  }),
);

const permanentOf = new Map<PrimaryTooth, PermanentTooth>();
for (const [tooth, place] of places) {
  if (place.primary) permanentOf.set(place.primary, tooth);
}

/** All teeth in the order in which the Windows chart draws them: each permanent tooth, then the primary one of its place (ResetTeeth). */
export const teethInDrawingOrder: readonly ToothId[] = permanentTeeth.flatMap((tooth) => {
  const primary = primaryOf(tooth);
  return primary ? [tooth, primary] : [tooth];
});

/** 1 to 32 or A to T. Supernumerary teeth (51 to 82, AS to TS) have no place on this chart, as in the Windows program. */
export function isToothId(text: string): text is ToothId {
  return places.has(text as PermanentTooth) || permanentOf.has(text as PrimaryTooth);
}

export function isPrimary(tooth: ToothId): tooth is PrimaryTooth {
  return permanentOf.has(tooth as PrimaryTooth);
}

/** The primary tooth that stood where this permanent one stands; none for molars. */
export function primaryOf(tooth: PermanentTooth): PrimaryTooth | null {
  return places.get(tooth)?.primary ?? null;
}

/** The permanent tooth of the place. */
export function placeOf(tooth: ToothId): PermanentTooth {
  return isPrimary(tooth) ? (permanentOf.get(tooth) ?? "1") : tooth;
}

/** The place as a number, 1 to 32. */
export function placeNumber(tooth: ToothId): number {
  return places.get(placeOf(tooth))?.number ?? 1;
}

export function toothOfNumber(number: number): PermanentTooth {
  return permanentTeeth[number - 1] ?? "1";
}

export function isUpper(tooth: ToothId): boolean {
  return placeNumber(tooth) <= 16;
}

/** On the person's right side, which is at the left of the chart. */
export function isRightSide(tooth: ToothId): boolean {
  const number = placeNumber(tooth);
  return number <= 8 || number >= 25;
}

export function isFront(tooth: ToothId): boolean {
  const number = placeNumber(tooth);
  return (number >= 6 && number <= 11) || (number >= 22 && number <= 27);
}

/** Whether the model of the tooth has this surface: front teeth have F and I where the others have B and O. */
export function hasSurface(tooth: ToothId, surface: Surface): boolean {
  if (surface === "F" || surface === "I") return isFront(tooth);
  if (surface === "B" || surface === "O") return !isFront(tooth);
  return true;
}

/** ToothGraphic.GetWidth: how much room each tooth has in its row, of 1 to 8 and of 32 to 25. The other side is the same. */
const upperWidths = [8.5, 9, 10, 7, 7, 7.5, 6.5, 8.5];
const lowerWidths = [10, 10.5, 11, 7, 7, 7, 5, 5];

/** 0 for the last molar, 7 for the front tooth. */
function stepsFromBack(number: number): number {
  if (number <= 16) return number <= 8 ? number - 1 : 16 - number;
  return number >= 25 ? 32 - number : number - 17;
}

export function widthOf(tooth: PermanentTooth): number {
  const number = placeNumber(tooth);
  return (number <= 16 ? upperWidths : lowerWidths)[stepsFromBack(number)] ?? 0;
}

/** ToothGraphic.GetDefaultOrthographicXpos: the middle of the place. The teeth stand side by side from the middle of the mouth outward. */
export function xOf(tooth: ToothId): number {
  const number = placeNumber(tooth);
  const steps = stepsFromBack(number);
  const row = number <= 16 ? upperWidths : lowerWidths;
  const toTheFront = row.slice(steps + 1).reduce((sum, width) => sum + width, 0);
  const distance = toTheFront + (row[steps] ?? 0) / 2;
  return isRightSide(tooth) ? -distance : distance;
}

/** ToothChartData.GetTransYfacial: the height of the row seen from the cheek. A few permanent front teeth stand further out. */
export function facialY(tooth: ToothId): number {
  const number = isPrimary(tooth) ? 0 : placeNumber(tooth);
  if (number === 8 || number === 9) return 31;
  if (number === 6 || number === 7 || number === 10 || number === 11) return 30;
  if (number >= 22 && number <= 27) return -31;
  return isUpper(tooth) ? 29 : -29;
}

/** ToothChartData.GetTransYocclusal: the height of the row seen from the chewing side. */
export function occlusalY(tooth: ToothId): number {
  return isUpper(tooth) ? 13 : -13;
}

/** The ways of numbering teeth that the program knows. Inside, a tooth always has its American name. */
export type Numbering = "universal" | "fdi" | "haderup" | "palmer";

/** Tooth.DisplayGraphic: what stands on the chart. For Palmer the quadrant is left out, as the place says it. */
export function toothLabel(tooth: ToothId, numbering: Numbering): string {
  if (numbering === "universal") return tooth;
  const number = placeNumber(tooth);
  const fromMiddle = 8 - stepsFromBack(number);
  const isRight = isRightSide(tooth);
  const isAbove = isUpper(tooth);
  if (isPrimary(tooth)) {
    // Haderup has the American letters for primary teeth in the program's table.
    if (numbering === "haderup") return tooth;
    if (numbering === "palmer") return "ABCDE".charAt(fromMiddle - 1);
    return `${isAbove ? (isRight ? 5 : 6) : isRight ? 8 : 7}${fromMiddle}`;
  }
  if (numbering === "palmer") return `${fromMiddle}`;
  if (numbering === "fdi") return `${isAbove ? (isRight ? 1 : 2) : isRight ? 4 : 3}${fromMiddle}`;
  const sign = isAbove ? "+" : "-";
  return isRight ? `${fromMiddle}${sign}` : `${sign}${fromMiddle}`;
}

/**
 * Which model a tooth has (ToothGraphic.ImportObj). Teeth 9 to 24, and the primary ones of these places, are the ones of the other side,
 * mirrored. 26 has the model of 25, and Q that of P.
 */
export function shapeOf(tooth: ToothId): { readonly shape: string; readonly isMirrored: boolean } {
  const number = placeNumber(tooth);
  const isMirrored = !isRightSide(tooth);
  const onRight = isMirrored ? (number <= 16 ? 17 - number : 49 - number) : number;
  const owner = toothOfNumber(onRight === 26 ? 25 : onRight);
  return { shape: isPrimary(tooth) ? (primaryOf(owner) ?? owner) : owner, isMirrored };
}
