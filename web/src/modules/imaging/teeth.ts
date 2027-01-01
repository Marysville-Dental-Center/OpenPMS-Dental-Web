// SPDX-License-Identifier: AGPL-3.0-or-later
import { type Numbering, type ToothId, toothLabel } from "../../ui/tooth-chart/teeth";

/** By the number in the preference UseInternationalToothNumbers. */
const numberings: readonly Numbering[] = ["universal", "fdi", "haderup", "palmer"];

/** "Tooth: 3" or "Teeth: 3, 4", in the practice's numbering. Stored is always the American one. */
export function teethWords(stored: string | undefined, toothNumbers: number): string {
  const teeth = (stored ?? "")
    .split(",")
    .map((one) => one.trim())
    .filter(Boolean);
  if (teeth.length === 0) return "";
  const numbering = numberings[toothNumbers] ?? "universal";
  return `${teeth.length > 1 ? "Teeth" : "Tooth"}: ${teeth.map((one) => nameOf(one, numbering)).join(", ")}`;
}

function nameOf(tooth: string, numbering: Numbering): string {
  if (!/^([1-9]|[12]\d|3[0-2]|[A-T])$/.test(tooth)) return tooth;
  const label = toothLabel(tooth as ToothId, numbering);
  // Palmer's number is the same in each quarter of the mouth.
  return numbering === "palmer" ? `${label} (${tooth})` : label;
}
