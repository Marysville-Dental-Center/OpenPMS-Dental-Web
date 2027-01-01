// SPDX-License-Identifier: AGPL-3.0-or-later
// The teeth of an ortho prescription (Tooth.cs, FormOrthoRxEdit.cs): stored in American numbers, "6,27" or for a wire "3-14".
import type { ListRows } from "../../../app/lists";
import { toothShown } from "../../../app/teeth";
import { isUpper, type Numbering, type ToothId, teethInDrawingOrder } from "../../../ui/tooth-chart/teeth";

export type Spec = ListRows["OrthoHardwareSpecs"];
export type Kind = Spec["OrthoHardwareType"];
export type Rx = ListRows["OrthoRxs"];

/** In ortho American numbers aren't used: UR6 instead of 3. */
export const orthoNumbering = (numbering: Numbering): Numbering => (numbering === "universal" ? "palmer" : numbering);

const between = (kind: Kind) => (kind === "Wire" ? "-" : ",");
const numbers = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, at) => String(from + at));
export const upperTeeth = numbers(2, 15);
export const lowerTeeth = numbers(18, 31);

/** As one reads it: all teeth with commas, both ends of a wire. */
export const teethShown = (stored: string, kind: Kind, numbering: Numbering): string =>
  stored
    .split(between(kind))
    .map((tooth) => toothShown(tooth, numbering))
    .join(between(kind));

export function readTeeth(
  text: string,
  kind: Kind,
  numbering: Numbering,
): { stored: string; fault: null } | { stored: null; fault: string } {
  const typed = text.replaceAll(" ", "");
  if (!typed) return { stored: "", fault: null };
  const words = typed.split(between(kind));
  if (kind === "Wire" && words.length !== 2)
    return { stored: null, fault: `${typed} is not in valid format. Only two teeth, separated with hyphen.` };
  const teeth: ToothId[] = [];
  for (const word of words) {
    const tooth = teethInDrawingOrder.find((one) => toothShown(one, numbering).toUpperCase() === word.toUpperCase());
    if (!tooth) return { stored: null, fault: `${word} is not a valid tooth number.` };
    teeth.push(tooth);
  }
  const [from, to] = teeth;
  if (kind === "Wire" && from && to && isUpper(from) !== isUpper(to))
    return { stored: null, fault: "Teeth must be in the same arch." };
  return { stored: teeth.join(between(kind)), fault: null };
}

/** The teeth that are marked: all of them, and under a wire also those between its ends. */
export function teethOf(stored: string, kind: Kind): readonly string[] {
  const teeth = stored.split(between(kind)).filter(Boolean);
  const [from, to] = teeth.map(Number);
  return kind === "Wire" && from && to ? numbers(Math.min(from, to), Math.max(from, to)) : teeth;
}

/** A click on a tooth. Of a wire: first one end, then the other, then a new one. */
export function withTooth(stored: string, kind: Kind, tooth: string): string {
  const teeth = stored.split(between(kind)).filter(Boolean);
  if (kind === "Wire") {
    const [from] = teeth;
    const isSecond = teeth.length === 1 && from !== tooth && Number(from) > 16 === Number(tooth) > 16;
    return isSecond ? [from, tooth].toSorted((one, other) => Number(one) - Number(other)).join("-") : tooth;
  }
  const next = teeth.includes(tooth) ? teeth.filter((one) => one !== tooth) : [...teeth, tooth];
  return next.toSorted((one, other) => Number(one) - Number(other)).join(",");
}
