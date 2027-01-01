// SPDX-License-Identifier: AGPL-3.0-or-later

import { readSurfaces } from "./arrange";
import type { ChartContent, Movement, Surface, ToothState, Treatment } from "./content";
import { permanentTeeth, primaryTeeth, type ToothId, toothLabel } from "./teeth";

/** What the chart shows of one tooth, in words. */
export type ToothWords = { readonly tooth: ToothId; readonly name: string; readonly says: readonly string[] };

const surfaceNames: Readonly<Record<Surface, string>> = {
  M: "mesial",
  O: "occlusal",
  D: "distal",
  B: "buccal",
  L: "lingual",
  F: "facial",
  I: "incisal",
  V: "facial at the gum line",
  L5: "lingual at the gum line",
};

/** The name of a surface, for what is read out. */
export function surfaceName(surface: Surface): string {
  return surfaceNames[surface];
}

/** All teeth about which there is something to say, permanent ones first. The same content as the drawing, so that nobody needs to see it. */
export function chartWords(content: ChartContent): ToothWords[] {
  const says = new Map<ToothId, string[]>();
  const say = (tooth: ToothId, words: string) => says.set(tooth, [...(says.get(tooth) ?? []), words]);
  for (const state of content.teeth ?? []) say(state.tooth, stateWords(state));
  for (const treatment of content.treatments ?? []) {
    const words = treatmentWords(treatment);
    say(treatment.tooth, treatment.note ? `${words} (${treatment.note})` : words);
  }
  for (const wire of content.wires ?? []) {
    if (wire.kind === "inBracket") say(wire.tooth, "wire through the bracket");
    else say(wire.from, `${wire.kind} to ${toothLabel(wire.to, content.numbering ?? "universal")}`);
  }
  return [...permanentTeeth, ...primaryTeeth].flatMap((tooth) => {
    const found = says.get(tooth);
    return found ? [{ tooth, name: toothName(tooth, content), says: found }] : [];
  });
}

/** What stands on the chart but belongs to no tooth. */
export function otherWords(content: ChartContent): string[] {
  const drawings = content.drawings?.length ?? 0;
  const counted = drawings === 1 ? ["1 drawing"] : drawings > 1 ? [`${drawings} drawings`] : [];
  return [
    ...(content.labels ?? []).filter((label) => label.text !== "").map((label) => `Text: ${label.text}`),
    ...counted,
  ];
}

export function toothName(tooth: ToothId, content: ChartContent): string {
  const label = toothLabel(tooth, content.numbering ?? "universal");
  // Palmer's numbers are the same in all four quarters of the mouth, so the American name is said too.
  return content.numbering === "palmer" ? `Tooth ${label} (${tooth})` : `Tooth ${label}`;
}

function stateWords(state: ToothState): string {
  switch (state.kind) {
    case "primary":
      return "primary tooth in place, permanent tooth not erupted";
    case "missing":
      return "missing";
    case "hidden":
      return "missing, number hidden";
    case "moved":
      return movementWords(state);
  }
}

function movementWords(by: Movement): string {
  const parts = [
    amount(by.rotate, "degrees", "rotated clockwise", "rotated counterclockwise"),
    amount(by.tipM, "degrees", "tipped mesially", "tipped distally"),
    amount(by.tipB, "degrees", "tipped to the cheek", "tipped to the tongue"),
    amount(by.shiftM, "mm", "shifted mesially", "shifted distally"),
    amount(by.shiftO, "mm", "shifted out of the gum", "shifted into the gum"),
    amount(by.shiftB, "mm", "shifted to the cheek", "shifted to the tongue"),
  ].filter((part) => part !== "");
  return parts.length > 0 ? parts.join(", ") : "not moved";
}

function amount(value: number | undefined, unit: string, forward: string, back: string): string {
  if (!value) return "";
  return `${value > 0 ? forward : back} ${Math.abs(value)} ${unit}`;
}

function treatmentWords(treatment: Treatment): string {
  switch (treatment.kind) {
    case "filling":
      return `filling ${readSurfaces(treatment.surfaces).map(surfaceName).join(", ")}`.trim();
    case "text":
      return treatment.text === "W" ? "watch" : `text: ${treatment.text}`;
    default:
      return treatmentNames[treatment.kind];
  }
}

const treatmentNames: Readonly<Record<Exclude<Treatment["kind"], "filling" | "text">, string>> = {
  crown: "crown",
  bridge: "part of a bridge or denture",
  pontic: "pontic",
  veneer: "veneer",
  implant: "implant",
  rootCanal: "root canal",
  buildup: "post or build-up",
  sealant: "sealant",
  extraction: "marked with an X",
  retainedRoot: "retained root",
  spaceMaintainer: "space maintainer",
  watch: "watch",
  bracket: "bracket",
};
