// SPDX-License-Identifier: AGPL-3.0-or-later
// "Layers": which drawings show. A person's own all together, and what an image analysis has found by kind. It isn't stored and lasts as long
// as the person is signed in. After the Windows app (FrmPearlLayers, EnumCategoryOD; ControlImageDisplay.cs, IsDrawingShown).
import type { Schemas } from "../../../api/types";
import type { MountSlot } from "../answers";
import type { Drawing } from "./drawings";

export interface Layer {
  name: string;
  /** What the API calls it: `Finding.Layer`. The switch of the tooth parts stands for several. */
  numbers: readonly number[];
  color?: string;
}

export const PATHOLOGY: readonly Layer[] = [
  { name: "Calculus", numbers: [10], color: "#00e0aa" },
  { name: "Caries - Progressed", numbers: [5], color: "#c4005b" },
  { name: "Caries - Incipient", numbers: [21], color: "#ff00e5" },
  { name: "Notable Margins", numbers: [6], color: "#8744ff" },
  { name: "Periapical Radiolucencies", numbers: [2], color: "#1f92fc" },
];
export const NON_PATHOLOGY: readonly Layer[] = [
  { name: "Bridges", numbers: [9], color: "#c4c4c4" },
  { name: "Crowns", numbers: [1], color: "#c4c4c4" },
  { name: "Fillings", numbers: [3], color: "#c4c4c4" },
  { name: "Implants", numbers: [7], color: "#c4c4c4" },
  { name: "Root Canals", numbers: [8], color: "#c4c4c4" },
  { name: "Measurements", numbers: [11] },
];
/** One switch. Four of its parts have no color in the list: nerve, sinus, nasal cavity and other anatomy. */
export const TOOTH_PARTS: Layer = { name: "Tooth Parts", numbers: [12, 13, 14, 15, 16, 17, 18, 19, 20, 4] };
export const TOOTH_PART_COLORS: readonly { name: string; color: string }[] = [
  { name: "Bone", color: "#ffe085" },
  { name: "Enamel", color: "#ffffff" },
  { name: "Dentin", color: "#92f7c7" },
  { name: "Pulp", color: "#ac66ff" },
  { name: "Cementum", color: "#85daff" },
  { name: "Restoration", color: "#ffbea1" },
];

/** How many of each kind, by the names of the switches: "2 Caries - Incipient, 1 Calculus". */
export function kindsOf(findings: readonly Drawing[]): string {
  const counts = new Map<string, number>();
  for (const { Finding } of findings) {
    const layer = [...PATHOLOGY, ...NON_PATHOLOGY, TOOTH_PARTS].find((one) =>
      one.numbers.includes(Finding?.Layer ?? 0),
    );
    const name = layer?.name ?? "of another kind";
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].map(([name, count]) => `${count} ${name}`).join(", ");
}

export interface ShownLayers {
  /** What people drew. */
  hasDrawings: boolean;
  hasFindings: boolean;
  /** The kinds that don't show, by their numbers. */
  hidden: ReadonlySet<number>;
}
/** At first all but the tooth parts. */
export const AT_FIRST: ShownLayers = { hasDrawings: true, hasFindings: true, hidden: new Set(TOOTH_PARTS.numbers) };

export const isOn = (shown: ShownLayers, layer: Layer): boolean => !layer.numbers.some((one) => shown.hidden.has(one));
export function switched(shown: ShownLayers, layer: Layer, isOnNow: boolean): ShownLayers {
  const hidden = new Set(shown.hidden);
  for (const number of layer.numbers) isOnNow ? hidden.delete(number) : hidden.add(number);
  return { ...shown, hidden };
}

const isOfShownLayer = ({ Finding }: Drawing, { hasDrawings, hasFindings, hidden }: ShownLayers) =>
  Finding ? hasFindings && !hidden.has(Finding.Layer) : hasDrawings;

/** On an image by itself. What is measured in the pixels of a mount has no place there. */
export const shownOnImage = (drawings: readonly Drawing[], shown: ShownLayers): Drawing[] =>
  drawings.filter((one) => one.DrawType !== "ScaleValue" && !one.MountNum && isOfShownLayer(one, shown));

/** On a mount, each with the slot that cuts it off. What was found on an image that is in no slot doesn't show. */
export function shownOnMount(
  { Drawings, Documents, Items }: Pick<Schemas["MountView"], "Drawings" | "Documents" | "Items">,
  shown: ShownLayers,
): { drawing: Drawing; slot: MountSlot | null }[] {
  return Drawings.flatMap((drawing): { drawing: Drawing; slot: MountSlot | null }[] => {
    if (drawing.DrawType === "ScaleValue" || !isOfShownLayer(drawing, shown)) return [];
    if (!drawing.DocNum) return [{ drawing, slot: null }];
    const at = Documents.find(({ Document }) => Document.DocNum === drawing.DocNum)?.Document.MountItemNum;
    const slot = Items.find((one) => one.MountItemNum === at && (one.ItemOrder ?? 0) > 0);
    return slot ? [{ drawing, slot }] : [];
  });
}
