// SPDX-License-Identifier: AGPL-3.0-or-later
// Teeth and surfaces as the practice writes them. The API has them as they are stored: in American numbers.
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
} from "../../ui/tooth-chart/teeth";

/** 51 to 82 and AS to TS: a tooth more than there should be, named after the one beside it. */
function besides(tooth: string): string {
  const letter = /^([A-T])S$/.exec(tooth)?.[1];
  if (letter) return letter;
  const number = /^\d\d$/.test(tooth) ? Number(tooth) : 0;
  return number >= 51 && number <= 82 ? String(number - 50) : tooth;
}

export function toothShown(tooth: string, numbering: Numbering): string {
  if (!tooth || numbering === "universal") return tooth;
  if (!isToothId(tooth)) return numbering === "fdi" && tooth === "51" ? "99" : "-";
  const label = toothLabel(tooth, numbering);
  return numbering === "palmer" ? `${isUpper(tooth) ? "U" : "L"}${isRightSide(tooth) ? "R" : "L"}${label}` : label;
}

/** Permanent teeth by number, then primary ones by letter. */
function ordinal(tooth: string): number {
  if (isToothId(tooth) && isPrimary(tooth)) return 33 + primaryTeeth.indexOf(tooth);
  const named = besides(tooth);
  return isToothId(named) ? placeNumber(named) : -1;
}

/** "2,3,4,5,9" is 2-5,9. Three in a row make a dash, and no dash goes from one jaw into the other. */
export function rangeShown(stored: string, numbering: Numbering): string {
  const teeth = [...new Set(stored.replaceAll(" ", "").split(",").filter(Boolean))];
  // An entry that is no tooth comes from an import: then the text stays as it is.
  if (teeth.some((tooth) => !isToothId(besides(tooth)))) return stored;
  if (teeth.length > 2) teeth.sort((one, other) => ordinal(one) - ordinal(other));
  const runs: string[][] = [];
  for (const tooth of teeth) {
    const run = runs.at(-1);
    const at = ordinal(run?.at(-1) ?? "");
    if (run && ordinal(tooth) === at + 1 && at !== 16 && at !== 32) run.push(tooth);
    else runs.push([tooth]);
  }
  const show = (tooth = "") => toothShown(tooth, numbering);
  return runs
    .map((run) => (run.length > 2 ? `${show(run[0])}-${show(run.at(-1))}` : run.map(show).join(",")))
    .join(",");
}

const sextants: Readonly<Record<string, string>> = { 1: "03", 2: "04", 3: "05", 4: "06", 5: "07", 6: "08" };

/** What stands before a procedure's name: "MOD", "UL-", "S2-", "U-", by what its code is for. */
export function areaShown(
  { Surf = "", ToothNum = "", IsLingualClassV }: { Surf?: string; ToothNum?: string; IsLingualClassV?: boolean },
  area: string | undefined,
  { numbering, isCanada }: { numbering: Numbering; isCanada: boolean },
): string {
  if (!Surf) return "";
  if (area === "Quad" || area === "Arch") return `${Surf}-`;
  if (area === "Sextant") return `S${numbering === "fdi" ? (sextants[Surf] ?? "00") : Surf}-`;
  if (area !== "Surf") return "";
  const marked = IsLingualClassV ? Surf.replace(/L(?!5)/, "L5") : Surf;
  if (isCanada) return marked.replaceAll("V", "5").replaceAll("F", "V");
  const named = besides(ToothNum);
  return marked.replaceAll("V", isToothId(named) && isFront(named) ? "F5" : "B5");
}
