// SPDX-License-Identifier: AGPL-3.0-or-later AND GPL-2.0-or-later
// Derived from Open Dental: SparksToothChart/ToothGraphic.cs, ToothChartWrapper.cs (the methods Set...), and the order of
// ToothChartPainter in WpfControlsOD/UI/ToothChart/ToothChartRelay.cs (see NOTICE).

import {
  type ChartContent,
  type Color,
  type Movement,
  type Surface,
  surfaces,
  type ToothState,
  type Treatment,
} from "./content";
import type { GroupName } from "./models";
import { isPrimary, type PermanentTooth, placeOf, primaryOf, type ToothId, teethInDrawingOrder } from "./teeth";

export type Rgb = { readonly r: number; readonly g: number; readonly b: number };

/** What lies on a part of a tooth: in which color, and made how. */
export type Paint = { readonly color: Rgb; readonly as: "filling" | "crown" | "veneer" };

/** One tooth with all that is to be drawn on it. A color that is null: there is no such thing on this tooth. */
type Working = {
  readonly id: ToothId;
  isVisible: boolean;
  isNumberHidden: boolean;
  /** Only for permanent teeth: the letter of the primary one is shown too. */
  hasPrimaryLetter: boolean;
  rotate: number;
  tipM: number;
  tipB: number;
  shiftM: number;
  shiftO: number;
  shiftB: number;
  /** The colors of the parts that aren't as nature made them. */
  paint: { [name in GroupName]?: Paint };
  /** The same for the row that is seen from the tongue. There nothing hides the band at the gum line, and L5 is half as high. */
  paintFromTongue: { [name in GroupName]?: Paint };
  isRootHidden: boolean;
  isCrown: boolean;
  isPontic: boolean;
  implant: Rgb | null;
  rootCanal: Rgb | null;
  buildup: Rgb | null;
  sealant: Rgb | null;
  bigX: Rgb | null;
  retainedRoot: Rgb | null;
  spaceMaintainer: Rgb | null;
  bracket: Rgb | null;
  watch: Rgb | null;
  text: { readonly words: string; readonly color: Rgb } | null;
};

export type ArrangedTooth = Readonly<Working>;
export type ArrangedTeeth = ReadonlyMap<ToothId, ArrangedTooth>;

export function readColor(color: Color): Rgb {
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error(`Not a color of the form #c60000: ${color}`);
  const number = Number.parseInt(color.slice(1), 16);
  return { r: number >> 16, g: (number >> 8) & 255, b: number & 255 };
}

/** Puts together what is to be drawn on each tooth, in the order of the Windows program: primary teeth, other states, treatments. */
export function arrangeTeeth(content: ChartContent): ArrangedTeeth {
  const teeth = new Map(teethInDrawingOrder.map((id) => [id, untouched(id)]));
  const change = (id: ToothId, changes: Partial<Working>) => {
    const tooth = teeth.get(id);
    if (tooth) Object.assign(tooth, changes);
  };
  const states = content.teeth ?? [];
  for (const state of states) {
    if (state.kind === "primary") setPrimary(teeth, state.tooth);
  }
  for (const state of states) {
    if (state.kind === "missing") change(state.tooth, { isVisible: false });
    else if (state.kind === "hidden") change(state.tooth, { isVisible: false, isNumberHidden: true });
    else if (state.kind === "moved") moveBy(teeth, state.tooth, state);
  }
  for (const treatment of content.treatments ?? []) {
    const tooth = teeth.get(treatment.tooth);
    if (tooth) treat(tooth, treatment, states);
  }
  return teeth;
}

/** ToothGraphic.Reset: permanent teeth are there, primary ones aren't. */
function untouched(id: ToothId): Working {
  return {
    id,
    isVisible: !isPrimary(id),
    isNumberHidden: false,
    hasPrimaryLetter: false,
    rotate: 0,
    tipM: 0,
    tipB: 0,
    shiftM: 0,
    shiftO: 0,
    shiftB: 0,
    paint: {},
    paintFromTongue: {},
    isRootHidden: false,
    isCrown: false,
    isPontic: false,
    implant: null,
    rootCanal: null,
    buildup: null,
    sealant: null,
    bigX: null,
    retainedRoot: null,
    spaceMaintainer: null,
    bracket: null,
    watch: null,
    text: null,
  };
}

function moveBy(teeth: ReadonlyMap<ToothId, Working>, id: ToothId, by: Movement) {
  const tooth = teeth.get(id);
  if (!tooth) return;
  tooth.rotate += by.rotate ?? 0;
  tooth.tipM += by.tipM ?? 0;
  tooth.tipB += by.tipB ?? 0;
  tooth.shiftM += by.shiftM ?? 0;
  tooth.shiftO += by.shiftO ?? 0;
  tooth.shiftB += by.shiftB ?? 0;
}

/**
 * ToothChartWrapper.SetPrimary. The permanent tooth goes 12 mm into the gum. Primary molars are wider than the premolars that follow them, so
 * they and all molars behind them make room.
 */
function setPrimary(teeth: ReadonlyMap<ToothId, Working>, id: PermanentTooth) {
  const primary = primaryOf(id);
  const tooth = teeth.get(id);
  if (!tooth) return;
  tooth.shiftO -= 12;
  const before = primary ? teeth.get(primary) : undefined;
  if (before) {
    before.isVisible = true;
    tooth.hasPrimaryLetter = true;
  }
  for (const [moved, shiftM] of roomFor.get(id) ?? []) moveBy(teeth, moved, { shiftM });
}

/** What moves when a primary tooth is shown, to make room. 21 makes room for L, which stands in its place (the Windows app moves J). */
const roomFor = new Map<PermanentTooth, readonly (readonly [ToothId, number])[]>([
  ["21", [["L", 0.5]]],
  ["28", [["S", 0.5]]],
  ["4", roomForMolars("A", -0.5, ["1", "2", "3"], -1)],
  ["13", roomForMolars("J", -0.5, ["14", "15", "16"], -1)],
  ["20", roomForMolars("K", -1.2, ["17", "18", "19"], -2.3)],
  ["29", roomForMolars("T", -1.2, ["30", "31", "32"], -2.3)],
]);

function roomForMolars(primary: ToothId, by: number, molars: readonly ToothId[], molarsBy: number) {
  return [[primary, by] as const, ...molars.map((molar) => [molar, molarsBy] as const)];
}

function treat(tooth: Working, treatment: Treatment, states: readonly ToothState[]) {
  const color = readColor(treatment.color);
  switch (treatment.kind) {
    case "filling":
      paintSurfaces(tooth, treatment.surfaces, { color, as: "filling" });
      return;
    case "crown":
      tooth.isCrown = true;
      paintCrown(tooth, color);
      return;
    case "pontic":
      tooth.isPontic = true;
      paintCrown(tooth, color);
      return;
    case "bridge": {
      const isGone = states.some(
        (state) => (state.kind === "missing" || state.kind === "hidden") && state.tooth === treatment.tooth,
      );
      if (isGone) tooth.isPontic = true;
      else tooth.isCrown = true;
      paintCrown(tooth, color);
      return;
    }
    case "veneer":
      // ToothChartWrapper.SetVeneer
      paintSurfaces(tooth, "BFV", { color, as: "veneer" });
      paint(tooth, { color, as: "veneer" }, "enamelF", "DF", "MF", "IF");
      return;
    case "text":
      if (treatment.text === "W") tooth.watch = color;
      else tooth.text = treatment.text === "" ? null : { words: treatment.text, color };
      return;
    case "extraction":
      tooth.bigX = color;
      return;
    default:
      tooth[treatment.kind] = color;
  }
}

/** ToothChartWrapper.SetCrown, SetPontic: the whole crown in one color. Where no tooth is, its root isn't drawn either. */
function paintCrown(tooth: Working, color: Rgb) {
  if (!tooth.isVisible) tooth.isRootHidden = true;
  paintSurfaces(tooth, "MODBLFIV", { color, as: "crown" });
  paint(tooth, { color, as: "crown" }, "enamel", "LV", "LV2", "enamelF");
}

/** ToothGraphic.SetSurfaceColors. */
function paintSurfaces(tooth: Working, text: string, look: Paint) {
  for (const surface of readSurfaces(text)) {
    const names = groupsOfSurface[surface];
    for (const name of names) tooth.paint[name] = look;
    const fromTongue = surface === "L5" ? names.filter((name) => !name.endsWith("2")) : names;
    for (const name of fromTongue) tooth.paintFromTongue[name] = look;
  }
}

/** The surfaces in a text like MOD or BL5. What is no surface is passed over. */
export function readSurfaces(text: string): Surface[] {
  const found: Surface[] = [];
  for (const match of text.matchAll(/L5|[MODBLFIV]/g)) {
    const surface = surfaces.find((known) => known === match[0]);
    if (surface) found.push(surface);
  }
  return found;
}

/** The parts of a model that a filling on the surface paints. A click on a part that two have means the first of them (content.ts, `surfaces`). */
export const groupsOfSurface: Readonly<Record<Surface, readonly GroupName[]>> = {
  M: ["M", "MLV", "MLV2", "MF"],
  O: ["O"],
  D: ["D", "DLV", "DLV2", "DF"],
  B: ["B"],
  L: ["L", "LLV", "LLV2"],
  F: ["F"],
  I: ["I", "IF"],
  V: ["V"],
  L5: ["LV", "LLV", "MLV", "DLV", "LV2", "LLV2", "MLV2", "DLV2"],
};

function paint(tooth: Working, look: Paint, ...names: readonly GroupName[]) {
  for (const name of names) {
    tooth.paint[name] = look;
    tooth.paintFromTongue[name] = look;
  }
}

/** ShiftO below -10 (ToothSceneBuilder.GetGroupColor): the tooth still waits in the bone and is drawn pale. */
export function isUnerupted(tooth: ArrangedTooth): boolean {
  return tooth.shiftO < -10;
}

/** DrawFacialView: a crown shows without its tooth when an implant carries it, and a pontic always. */
export function isSeenFromCheek(tooth: ArrangedTooth): boolean {
  return tooth.isVisible || (tooth.isCrown && tooth.implant !== null) || tooth.isPontic;
}

/** DrawOcclusalView: the primary tooth covers the permanent one, and pontics aren't drawn here. */
export function isSeenFromAbove(tooth: ArrangedTooth, isCovered: boolean): boolean {
  return !isCovered && (tooth.isVisible || (tooth.isCrown && tooth.implant !== null));
}

/** Only the root is left. A tooth that is missing has none. */
export function isOnlyRoot(tooth: ArrangedTooth): boolean {
  return tooth.retainedRoot !== null && tooth.isVisible;
}

/** DrawNumber: whether the number or letter stands on the chart. Without it a tooth can't be selected. */
export function hasNumber(teeth: ArrangedTeeth, id: ToothId): boolean {
  if (teeth.get(id)?.isNumberHidden !== false) return false;
  return !isPrimary(id) || teeth.get(placeOf(id))?.hasPrimaryLetter === true;
}
