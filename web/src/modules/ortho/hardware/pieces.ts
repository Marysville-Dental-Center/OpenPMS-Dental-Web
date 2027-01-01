// SPDX-License-Identifier: AGPL-3.0-or-later
// Brackets, wires and elastics: of which day they are, how their teeth are written, and what an addition would be (the tab Ortho of the Chart in
// the Windows app).
import type { Schemas } from "../../../api/types";
import { rangeShown, toothShown } from "../../../app/teeth";
import type { Day } from "../../../ui/dates";
import {
  isToothId,
  isUpper,
  type Numbering,
  placeNumber,
  type ToothId,
  teethInDrawingOrder,
} from "../../../ui/tooth-chart/teeth";

export type Item = Schemas["OrthoHardware"];
export type Kind = Schemas["EnumOrthoHardwareType"];

/** The days of the exams, the newest first. */
export const examsOf = (items: readonly Item[]): readonly Day[] =>
  [...new Set(items.flatMap(({ DateExam }) => (DateExam ? [DateExam.slice(0, 10)] : [])))].toSorted().reverse();

export const itemsOn = (items: readonly Item[], day: Day | null, showsHidden: boolean): readonly Item[] =>
  items.filter((one) => one.DateExam?.slice(0, 10) === day && (showsHidden || !one.IsHidden));

const separator = (kind: Kind | undefined) => (kind === "Wire" ? "-" : ",");
export const teethText = ({ OrthoHardwareType: kind, ToothRange = "" }: Item, numbering: Numbering): string =>
  ToothRange.split(separator(kind))
    .map((tooth) => toothShown(tooth, numbering))
    .join(separator(kind));

/** One row of the list: a piece, or all brackets of one kind that have the same to say. */
export interface Piece {
  key: number;
  items: readonly Item[];
  kind: Kind;
  teeth: string;
  note: string;
}

export function piecesOf(items: readonly Item[], numbering: Numbering, isEach: boolean): readonly Piece[] {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const { OrthoHardwareNum, OrthoHardwareType: kind, OrthoHardwareSpecNum, Note, IsHidden } = item;
    const isAlone = isEach || kind !== "Bracket" || !isToothId(item.ToothRange ?? "");
    const key = isAlone ? `${OrthoHardwareNum}` : JSON.stringify([OrthoHardwareSpecNum, Note, IsHidden]);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.values()].flatMap((own) => {
    const [first] = own;
    if (!first) return [];
    return {
      key: first.OrthoHardwareNum ?? 0,
      items: own,
      kind: first.OrthoHardwareType ?? "Bracket",
      teeth:
        own.length > 1
          ? rangeShown(own.map(({ ToothRange }) => ToothRange).join(","), numbering)
          : teethText(first, numbering),
      note: [first.IsHidden && "(Hidden)", first.Note?.trim()].filter(Boolean).join(" - "),
    };
  });
}

/** What is typed in the field Teeth, as it is stored: one tooth, "6,27,28" or "3-14". */
export function readTeeth(
  text: string,
  kind: Kind,
  numbering: Numbering,
): { value: string; fault: null } | { value: null; fault: string } {
  const wrong = (fault: string) => ({ value: null, fault });
  const words = text.replaceAll(" ", "").toUpperCase();
  if (!words) return wrong(kind === "Bracket" ? "Please enter a tooth." : "Please enter teeth.");
  const all = kind === "Bracket" ? [words] : words.split(separator(kind));
  const teeth: ToothId[] = [];
  for (const one of all) {
    const tooth = teethInDrawingOrder.find((each) => toothShown(each, numbering).toUpperCase() === one);
    if (!tooth) return wrong(`${one || text} is not a valid tooth number.`);
    teeth.push(tooth);
  }
  if (kind === "Wire") {
    const [from, to] = teeth;
    if (!from || !to || teeth.length > 2) return wrong("Only two teeth, separated with a hyphen.");
    if (isUpper(from) !== isUpper(to)) return wrong("Teeth must be in the same arch.");
  }
  return { value: teeth.join(separator(kind)), fault: null };
}

export const inMouth = (teeth: readonly ToothId[]): readonly ToothId[] =>
  teeth.toSorted((one, other) => placeNumber(one) - placeNumber(other));

/** Says before it is added what becomes of these teeth. */
export function additionWords(kind: Kind, teeth: readonly ToothId[], numbering: Numbering): string {
  const all = inMouth(teeth);
  const show = (tooth: ToothId | undefined) => toothShown(tooth ?? "", numbering);
  if (kind === "Bracket") return all.length === 1 ? `on ${show(all[0])}` : `one on each of ${all.length} teeth`;
  if (kind === "Elastic") return `over ${all.map(show).join(", ")}`;
  const arches = [all.filter(isUpper), all.filter((tooth) => !isUpper(tooth))].filter((arch) => arch.length > 1);
  return arches.length === 0
    ? "nothing: a wire needs two teeth of one arch"
    : arches.map((arch) => `${show(arch[0])}-${show(arch.at(-1))}`).join(" and ");
}
