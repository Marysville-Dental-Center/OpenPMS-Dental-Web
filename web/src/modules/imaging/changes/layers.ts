// SPDX-License-Identifier: AGPL-3.0-or-later
// "Layers": which drawings show. A person's own all together, and what an image analysis has found by kind. It isn't stored and lasts as long
// as the person is signed in. After the Windows app (FrmPearlLayers, EnumCategoryOD; ControlImageDisplay.cs, IsDrawingShown).
import type { ReferenceRows } from "../../../api/lists";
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
  /** The services that the practice has turned off among its program links. Nothing of theirs shows. */
  off: readonly string[];
  /** In which every text is drawn, while such a link is on. */
  fontSize: number | null;
}
/** At first all but the tooth parts. */
export const AT_FIRST: ShownLayers = {
  hasDrawings: true,
  hasFindings: true,
  hidden: new Set(TOOTH_PARTS.numbers),
  off: [],
  fontSize: null,
};

export const isOn = (shown: ShownLayers, layer: Layer): boolean => !layer.numbers.some((one) => shown.hidden.has(one));
export function switched(shown: ShownLayers, layer: Layer, isOnNow: boolean): ShownLayers {
  const hidden = new Set(shown.hidden);
  for (const number of layer.numbers) isOnNow ? hidden.delete(number) : hidden.add(number);
  return { ...shown, hidden };
}

/** Found by a service that the practice uses. */
export const isFound = ({ Finding }: Drawing, { off }: Pick<ShownLayers, "off">): boolean =>
  Finding !== undefined && !off.includes(Finding.Service);
const isOfShownLayer = (drawing: Drawing, shown: ShownLayers) =>
  drawing.Finding
    ? isFound(drawing, shown) && shown.hasFindings && !shown.hidden.has(drawing.Finding.Layer)
    : shown.hasDrawings;
/** As it is drawn, and not as it is stored. */
export const withSize = (drawing: Drawing, { fontSize }: Pick<ShownLayers, "fontSize">): Drawing =>
  drawing.DrawType === "Text" && fontSize !== null ? { ...drawing, FontSize: fontSize } : drawing;

/** What the practice has set in the program link of an image analysis. */
export interface AnalysisLink {
  isOn: boolean;
  /** Its name, which its findings have as their service. */
  service: string;
  fontSize: number | null;
  /** Whether findings show before somebody has chosen. */
  isShownAtFirst: boolean;
}
type Link = Pick<ReferenceRows["Programs"], "ProgramNum" | "ProgName" | "Enabled">;
type Setting = Pick<ReferenceRows["ProgramProperties"], "ProgramNum" | "PropertyDesc" | "PropertyValue">;
/** The link that has these settings, whatever its name is. Null: the practice has none. */
export function analysisLinkOf(programs: readonly Link[], settings: readonly Setting[]): AnalysisLink | null {
  const font = settings.find(({ PropertyDesc }) => PropertyDesc === "Text font size");
  const link = font && programs.find(({ ProgramNum }) => ProgramNum === font.ProgramNum);
  if (!link) return null;
  const atFirst = settings.find(
    (one) => one.ProgramNum === link.ProgramNum && /^Show .* annotations by default$/.test(one.PropertyDesc ?? ""),
  );
  const size = Number.parseFloat(font.PropertyValue ?? "");
  const isOn = link.Enabled === true;
  return {
    isOn,
    service: link.ProgName ?? "",
    fontSize: isOn && size > 0 ? size : null,
    isShownAtFirst: !/^(false|0)$/i.test(atFirst?.PropertyValue?.trim() ?? ""),
  };
}
/** What follows from it for everybody. */
export const ofLink = (link: AnalysisLink | null): Pick<ShownLayers, "off" | "fontSize"> => ({
  off: link && !link.isOn ? [link.service] : [],
  fontSize: link?.fontSize ?? null,
});

/** "Hidden here: 2 Calculus." What nobody looks for, as it is hidden at first, isn't named. */
export function hiddenFindings(drawings: readonly Drawing[], shown: ShownLayers): readonly Drawing[] {
  const found = drawings.filter((one) => isFound(one, shown) && !AT_FIRST.hidden.has(one.Finding?.Layer ?? 0));
  return shown.hasFindings ? found.filter((one) => shown.hidden.has(one.Finding?.Layer ?? 0)) : found;
}

/** On an image by itself. What is measured in the pixels of a mount has no place there. */
export const shownOnImage = (drawings: readonly Drawing[], shown: ShownLayers): Drawing[] =>
  drawings
    .filter((one) => one.DrawType !== "ScaleValue" && !one.MountNum && isOfShownLayer(one, shown))
    .map((one) => withSize(one, shown));

/** On a mount, each with the slot that cuts it off. What was found on an image that is in no slot doesn't show. */
export function shownOnMount(
  { Drawings, Documents, Items }: Pick<Schemas["MountView"], "Drawings" | "Documents" | "Items">,
  shown: ShownLayers,
): { drawing: Drawing; slot: MountSlot | null }[] {
  return Drawings.flatMap((stored): { drawing: Drawing; slot: MountSlot | null }[] => {
    if (stored.DrawType === "ScaleValue" || !isOfShownLayer(stored, shown)) return [];
    const drawing = withSize(stored, shown);
    if (!drawing.DocNum) return [{ drawing, slot: null }];
    const at = Documents.find(({ Document }) => Document.DocNum === drawing.DocNum)?.Document.MountItemNum;
    const slot = Items.find((one) => one.MountItemNum === at && (one.ItemOrder ?? 0) > 0);
    return slot ? [{ drawing, slot }] : [];
  });
}
