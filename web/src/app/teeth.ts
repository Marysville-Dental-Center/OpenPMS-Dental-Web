// SPDX-License-Identifier: AGPL-3.0-or-later
// Teeth and surfaces as the practice writes them (Tooth.cs of the Windows app). The API has them as they are stored: in American numbers.
import {
  isFront,
  isPrimary,
  isRightSide,
  isToothId,
  isUpper,
  type Numbering,
  placeNumber,
  primaryTeeth,
  toothLabel,
} from "../ui/tooth-chart/teeth";

/** The preference UseInternationalToothNumbers. */
export const numberingOf = (pref: string): Numbering =>
  (["universal", "fdi", "haderup", "palmer"] as const)[Number(pref)] ?? "universal";

/** 51 to 82 and AS to TS: a tooth more than there should be, beside the one it is named after. */
function besides(tooth: string): string | null {
  const letter = /^([A-T])S$/.exec(tooth)?.[1];
  if (letter) return letter;
  const number = /^\d\d$/.test(tooth) ? Number(tooth) : 0;
  return number >= 51 && number <= 82 ? String(number - 50) : null;
}

export function toothShown(tooth: string, numbering: Numbering): string {
  if (!tooth || numbering === "universal") return tooth;
  if (!isToothId(tooth)) return numbering === "fdi" && tooth === "51" ? "99" : "-";
  const label = toothLabel(tooth, numbering);
  // The chart shows by the place which quarter it is; a list has to say it.
  return numbering === "palmer" ? `${isUpper(tooth) ? "U" : "L"}${isRightSide(tooth) ? "R" : "L"}${label}` : label;
}

/** Where the tooth stands, 1 to 32, for the order of a list. What names no tooth is -1, and so comes first. */
export function placeOfTooth(tooth: string): number {
  const named = besides(tooth) ?? tooth;
  return isToothId(named) ? placeNumber(named) : -1;
}

/** Permanent teeth by number, then primary ones by letter. */
function ordinal(tooth: string): number {
  return isToothId(tooth) && isPrimary(tooth) ? 33 + primaryTeeth.indexOf(tooth) : placeOfTooth(tooth);
}

/** The teeth of a range as it is stored: "2,3,4". */
export const teethOf = (range: string): readonly string[] => range.replaceAll(" ", "").split(",").filter(Boolean);

/** "2,3,4,5,9" is 2-5,9. Three in a row make a dash, and no dash goes from one jaw into the other. */
export function rangeShown(stored: string, numbering: Numbering): string {
  const teeth = [...new Set(teethOf(stored))];
  // An entry that is no tooth comes from an old version or an import: then the text stays as it is.
  if (teeth.some((tooth) => !isToothId(tooth) && !besides(tooth))) return stored;
  if (teeth.length > 2) teeth.sort((one, other) => ordinal(one) - ordinal(other));
  const runs: string[][] = [];
  for (const tooth of teeth) {
    const run = runs.at(-1);
    const last = run?.at(-1);
    const at = last === undefined ? 0 : ordinal(last);
    if (run && ordinal(tooth) === at + 1 && at !== 16 && at !== 32) run.push(tooth);
    else runs.push([tooth]);
  }
  const show = (tooth: string | undefined) => toothShown(tooth ?? "", numbering);
  return runs
    .map((run) => (run.length > 2 ? `${show(run[0])}-${show(run.at(-1))}` : run.map(show).join(",")))
    .join(",");
}

const sextants: Readonly<Record<string, string>> = { 1: "03", 2: "04", 3: "05", 4: "06", 5: "07", 6: "08" };

/** What stands in the column Surf: surfaces, a sextant, a quadrant or an arch, by what the code is for. */
export function areaShown(
  { Surf, ToothNum, IsLingualClassV }: { Surf: string; ToothNum: string; IsLingualClassV: boolean },
  area: string | undefined,
  { numbering, isCanada }: { numbering: Numbering; isCanada: boolean },
): string {
  if (area === "Sextant") return numbering === "fdi" ? (sextants[Surf] ?? "00") : Surf;
  if (area !== "Surf") return Surf;
  const marked = IsLingualClassV ? Surf.replace(/L(?!5)/, "L5") : Surf;
  if (isCanada) return marked.replaceAll("V", "5").replaceAll("F", "V");
  const named = besides(ToothNum) ?? ToothNum;
  return marked.replaceAll("V", isToothId(named) && isFront(named) ? "F5" : "B5");
}
