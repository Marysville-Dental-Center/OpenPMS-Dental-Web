// SPDX-License-Identifier: AGPL-3.0-or-later AND GPL-2.0-or-later
// Derived from Open Dental and the Windows program: SparksToothChart/Wpf3D/ToothSceneBuilder.cs (see NOTICE).

import {
  type ArrangedTeeth,
  type ArrangedTooth,
  enamelColor,
  hasNumber,
  isOnlyRoot,
  isSeenFromAbove,
  isSeenFromCheek,
  isUnerupted,
  type Rgb,
  readColor,
  rootColor,
} from "./arrange";
import { type ChartColors, type ChartContent, type OrthoWire, usualColors } from "./content";
import { type Field, type FlatItem, fieldItem, linesItem, shapeItem, stripItem, textItem } from "./flat";
import { chartFont, textWidth } from "./font";
import { inOrder, type Matrix, move, type Point3, shift, stretch, turnZ, unmoved } from "./matrix";
import { cornerPoint, type GroupName, type Models } from "./models";
import {
  bracket,
  bracketPlace,
  columnOf,
  facialPlace,
  facialRow,
  occlusalPlace,
  orthoShift,
  sealantPlace,
} from "./placing";
import { rootCanalsOf } from "./rootCanals";
import {
  isPrimary,
  isUpper,
  type Numbering,
  permanentTeeth,
  placeNumber,
  placeOf,
  primaryOf,
  primaryTeeth,
  shapeOf,
  type ToothId,
  teethInDrawingOrder,
  toothLabel,
  widthOf,
  xOf,
} from "./teeth";
import { drawingToMm, toPixels, toTextPixels, type View } from "./view";

/** A part of a tooth, an implant or a box, with light and shadow. */
export type SolidItem = {
  readonly what: string;
  /** null for what stands where no tooth is. */
  readonly tooth: ToothId | null;
  readonly shape: string;
  readonly group: GroupName;
  /** From the model to the mouth, mirroring included. */
  readonly matrix: Matrix;
  readonly color: Rgb;
  /** 1, or less for teeth that haven't erupted. */
  readonly opacity: number;
  /** How much it shines, 0 to 1. */
  readonly shine: number;
  /** False: exactly its color, without light and shadow. */
  readonly isLit: boolean;
};

/** All that belongs to one tooth. As long as nothing about the tooth changes, the same object is used again. */
export type ToothPart = {
  readonly key: string;
  readonly pale: readonly SolidItem[];
  readonly solid: readonly SolidItem[];
  readonly flat: readonly FlatItem[];
};

/** Everything that is drawn, in this order: `pale`, over them `solid`, over them `flat`. */
export type Scene = {
  readonly view: View;
  readonly background: Rgb;
  /** Teeth that haven't erupted. They lie under all others, however near they are. */
  readonly pale: readonly SolidItem[];
  readonly solid: readonly SolidItem[];
  readonly flat: readonly FlatItem[];
  /** The teeth that were built anew for this scene; the others are the ones of the scene before. */
  readonly rebuilt: readonly ToothId[];
  /** False: the teeth look as in the scene before, and only `flat` has to be drawn. */
  readonly hasNewSolid: boolean;
  readonly parts: ReadonlyMap<ToothId, ToothPart>;
  readonly solidKey: string;
};

export type SceneInput = {
  readonly content: ChartContent;
  readonly teeth: ArrangedTeeth;
  readonly view: View;
  readonly selected: ReadonlySet<ToothId>;
  /** The tooth that the keyboard is on, to be framed. */
  readonly focused: ToothId | null;
};

/** GetGroupSpecular: the root hardly shines, natural enamel a little, fillings and crowns fully. */
const shineOfRoot = 0.1;
const shineOfEnamel = 0.4;

/** UneruptedAlpha. */
const paleOpacity = 161 / 255;

/** Widths of lines in mm. */
const thickLine = 0.71;
const canalLine = 0.8;
const thinLine = 0.32;

/** Sizes of the bar of a space maintainer in mm. */
const bar = { height: 1.5, depth: 1, fromRow: 5 } as const;

/** ToothSceneBuilder.Build, AddChartScene. `before`: the last scene, from which all teeth are taken that haven't changed. */
export function buildScene(input: SceneInput, models: Models, before: Scene | null): Scene {
  const { content, teeth, view } = input;
  const colors: ChartColors = { ...usualColors, ...content.colors };
  const isOrtho = content.isOrtho === true;
  const shared = JSON.stringify([view, isOrtho]);
  const parts = new Map<ToothId, ToothPart>();
  const rebuilt: ToothId[] = [];
  for (const id of teethInDrawingOrder) {
    const tooth = teeth.get(id);
    if (!tooth) continue;
    const primary = isPrimary(id) ? null : primaryOf(id);
    const isCovered = primary !== null && teeth.get(primary)?.isVisible === true;
    const key = `${shared} ${isCovered} ${JSON.stringify(tooth)}`;
    const old = before?.parts.get(id);
    if (old?.key === key) {
      parts.set(id, old);
      continue;
    }
    parts.set(id, { key, ...buildTooth(tooth, isCovered, view, isOrtho, models) });
    rebuilt.push(id);
  }
  const all = [...parts.values()];
  const maintainers = spaceMaintainers(teeth, isOrtho);
  const background = readColor(colors.background);
  const solidKey = JSON.stringify([shared, background, maintainers]);
  return {
    view,
    background,
    pale: all.flatMap((part) => part.pale),
    solid: [...all.flatMap((part) => part.solid), ...maintainers],
    flat: [
      ...all.flatMap((part) => part.flat),
      ...(content.wires ?? []).flatMap((wire) => wireItems(wire, teeth, view, isOrtho, models)),
      ...watchItems(teeth, view, isOrtho),
      ...textItems(teeth, view, isOrtho),
      ...drawingItems(content, view),
      ...numberItems(input, colors),
      ...labelItems(content, view),
    ],
    rebuilt,
    hasNewSolid: rebuilt.length > 0 || before?.solidKey !== solidKey,
    parts,
    solidKey,
  };
}

/** AddFacialView, AddOcclusalView. */
function buildTooth(
  tooth: ArrangedTooth,
  isCovered: boolean,
  view: View,
  isOrtho: boolean,
  models: Models,
): Omit<ToothPart, "key"> {
  const { id } = tooth;
  const solid: SolidItem[] = [];
  const flat: FlatItem[] = [];
  const facial = facialPlace(tooth, isOrtho);
  if (isSeenFromCheek(tooth)) solid.push(...toothItems(tooth, facial, `${id} facial`, models));
  flat.push(...overToothItems(tooth, facial, view, models));
  if (tooth.implant) solid.push(...implantItems(id, facial, tooth.implant, models));
  if (tooth.bracket && isSeenFromCheek(tooth) && !isOnlyRoot(tooth)) {
    solid.push(...bracketItems(id, bracketPlace(tooth, models, isOrtho), tooth.bracket));
  }
  if (!isOrtho) {
    if (isSeenFromAbove(tooth, isCovered)) {
      solid.push(...toothItems(tooth, occlusalPlace(tooth), `${id} occlusal`, models));
    }
    flat.push(...sealantItems(tooth, view));
  }
  return {
    pale: solid.filter((item) => item.opacity < 1),
    solid: solid.filter((item) => item.opacity === 1),
    flat,
  };
}

/** AddTooth, AddRetainedRoot: the parts of the tooth in their colors. */
function toothItems(tooth: ArrangedTooth, place: Matrix, what: string, models: Models): SolidItem[] {
  const { shape, isMirrored } = shapeOf(tooth.id);
  const matrix = isMirrored ? inOrder(mirror, place) : place;
  const opacity = isUnerupted(tooth) ? paleOpacity : 1;
  const onlyRoot = isOnlyRoot(tooth) ? tooth.retainedRoot : null;
  const items: SolidItem[] = [];
  for (const { name } of models.shapes.get(shape)?.groups ?? []) {
    if (name === "buildup") continue; // drawn flat, over the tooth
    if (name === "root" ? tooth.isRootHidden : onlyRoot !== null) continue;
    const color = onlyRoot ?? tooth.paint[name] ?? (name === "root" ? rootColor : enamelColor);
    const shine = name === "root" ? shineOfRoot : isLikeEnamel(color) ? shineOfEnamel : 1;
    items.push({ what, tooth: tooth.id, shape, group: name, matrix, color, opacity, shine, isLit: true });
  }
  return items;
}

const mirror = stretch(-1, 1, 1);

/** GetGroupSpecular: full shine would wash out colors as light as enamel. */
function isLikeEnamel(color: Rgb): boolean {
  return color.r > 245 && color.g > 245 && color.b > 235;
}

/** AddImplant: upside down for upper teeth. */
function implantItems(id: ToothId, place: Matrix, color: Rgb, models: Models): SolidItem[] {
  const matrix = isUpper(id) ? inOrder(turnZ(180), place) : place;
  return (models.shapes.get("implant")?.groups ?? []).map((group) => ({
    what: `implant of ${id}`,
    tooth: id,
    shape: "implant",
    group: group.name,
    matrix,
    color,
    opacity: 1,
    shine: 1,
    isLit: true,
  }));
}

/** AddBox. Boxes don't shine. */
function boxItem(
  what: string,
  tooth: ToothId | null,
  place: Matrix,
  middle: Point3,
  size: Point3,
  color: Rgb,
  isLit: boolean,
): SolidItem {
  const matrix = inOrder(stretch(size.x, size.y, size.z), shift(middle.x, middle.y, middle.z), place);
  return { what, tooth, shape: "box", group: "box", matrix, color, opacity: 1, shine: 0, isLit };
}

/** AddBracket: a base, and on it four darker wings that leave a slot for the wire. */
function bracketItems(id: ToothId, place: Matrix, color: Rgb): SolidItem[] {
  const what = `bracket of ${id}`;
  const { width, height, baseBack, baseFront, wingWidth, wingHeight, wingInset, wingDepth, slotHeight } = bracket;
  const baseMiddle = { x: 0, y: 0, z: (baseFront - baseBack) / 2 };
  const baseSize = { x: width, y: height, z: baseBack + baseFront };
  const darker = (part: number) => Math.round(part * bracket.wingShade);
  const wingColor = { r: darker(color.r), g: darker(color.g), b: darker(color.b) };
  const wingSize = { x: wingWidth, y: wingHeight, z: wingDepth };
  const x = width / 2 - wingInset - wingWidth / 2;
  const y = slotHeight / 2 + wingHeight / 2;
  const z = baseFront + wingDepth / 2;
  const wings = [
    { x: -x, y, z },
    { x, y, z },
    { x: -x, y: -y, z },
    { x, y: -y, z },
  ];
  return [
    boxItem(what, id, place, baseMiddle, baseSize, color, true),
    ...wings.map((middle) => boxItem(`${what} wing`, id, place, middle, wingSize, wingColor, true)),
  ];
}

/** What lies over the tooth seen from the cheek, in the order of AddFacialView: the X, the root canals, the post or build-up. */
function overToothItems(tooth: ArrangedTooth, place: Matrix, view: View, models: Models): FlatItem[] {
  const { id } = tooth;
  const items: FlatItem[] = [];
  if (tooth.bigX) {
    const [top, bottom] = isUpper(id) ? [12, -6] : [6, -12];
    for (const x of [-2, 2]) {
      const from = { x, y: top, z: 0 };
      const to = { x: -x, y: bottom, z: 0 };
      items.push(...linesItem(view, place, [[from, to]], thickLine, tooth.bigX, `big X of ${id}`));
    }
  }
  if (!tooth.isVisible) return items;
  if (tooth.rootCanal) {
    for (const canal of rootCanalsOf(id)) {
      items.push(...stripItem(view, place, canal, canalLine, tooth.rootCanal, `root canal of ${id}`, false));
    }
  }
  if (tooth.buildup) items.push(...outlineItem(tooth, place, view, models, tooth.buildup));
  return items;
}

/** AddSilhouette: the post or build-up is a body in the model, drawn as one flat spot of color. */
function outlineItem(tooth: ArrangedTooth, place: Matrix, view: View, models: Models, color: Rgb): FlatItem[] {
  const { shape, isMirrored } = shapeOf(tooth.id);
  const group = models.shapes.get(shape)?.groups.find((one) => one.name === "buildup");
  if (!group) return [];
  const matrix = isMirrored ? inOrder(mirror, place) : place;
  const pixel = (corner: number) => {
    const point = cornerPoint(models, corner);
    return toPixels(view, matrix, point.x, point.y, point.z);
  };
  const triangles = [];
  for (let i = group.start; i < group.start + group.count; i += 3) {
    triangles.push([pixel(i), pixel(i + 1), pixel(i + 2)]);
  }
  return shapeItem(triangles, color, `build-up of ${tooth.id}`);
}

/** AddOcclusalView: the S of a sealant. It shows also where the primary tooth covers this one, as in the Windows program. */
function sealantItems(tooth: ArrangedTooth, view: View): FlatItem[] {
  if (!tooth.sealant || !tooth.isVisible || isOnlyRoot(tooth)) return [];
  const pixel = view.ratio / view.scale;
  const at = { x: -6 * pixel, y: (isUpper(tooth.id) ? -100 : 22) * pixel, z: -6 };
  const font = chartFont(Math.round(25 * view.ratio), Math.round(9 * view.ratio));
  return [textItem(view, sealantPlace(tooth), at, "S", font, tooth.sealant, `sealant of ${tooth.id}`)];
}

/** AddSpaceMaintainers: a bar in each place that has one and where no tooth stands. Neighbors of one color make one bar. */
function spaceMaintainers(teeth: ArrangedTeeth, isOrtho: boolean): SolidItem[] {
  const bars: { from: number; to: number; color: Rgb; places: ToothId[] }[] = [];
  for (const place of permanentTeeth) {
    const permanent = teeth.get(place);
    const primaryId = primaryOf(place);
    const primary = primaryId ? teeth.get(primaryId) : undefined;
    const color = permanent?.spaceMaintainer ?? primary?.spaceMaintainer;
    if (!color || isInPlace(permanent) || isInPlace(primary)) continue;
    const from = xOf(place) - widthOf(place) / 2;
    const to = xOf(place) + widthOf(place) / 2;
    const last = bars.at(-1);
    const neighbor = last?.places.at(-1);
    const isNext = neighbor && placeNumber(neighbor) === placeNumber(place) - 1 && isUpper(neighbor) === isUpper(place);
    if (last && isNext && JSON.stringify(last.color) === JSON.stringify(color)) {
      last.from = Math.min(last.from, from);
      last.to = Math.max(last.to, to);
      last.places.push(place);
    } else {
      bars.push({ from, to, color, places: [place] });
    }
  }
  return bars.map(({ from, to, color, places }) => {
    const isAbove = isUpper(places[0] ?? "1");
    const y = isAbove ? facialRow("3", isOrtho) - bar.fromRow : facialRow("30", isOrtho) + bar.fromRow;
    const middle = { x: (from + to) / 2, y, z: 0 };
    const size = { x: to - from, y: bar.height, z: bar.depth };
    return boxItem(`space maintainer ${places.join(",")}`, null, unmoved, middle, size, color, false);
  });
}

/** IsToothInSpace: a tooth that has erupted, a pontic, or a crown on an implant. */
function isInPlace(tooth: ArrangedTooth | undefined): boolean {
  if (!tooth) return false;
  return (tooth.isVisible && !isUnerupted(tooth)) || tooth.isPontic || (tooth.isCrown && tooth.implant !== null);
}

/** AddOrthoWires: through the slot of a bracket, from one bracket to the next, or an elastic from middle to middle. */
function wireItems(wire: OrthoWire, teeth: ArrangedTeeth, view: View, isOrtho: boolean, models: Models): FlatItem[] {
  const color = readColor(wire.color);
  const end = (tooth: ArrangedTooth, x: number) =>
    move(bracketPlace(tooth, models, isOrtho), { x, y: 0, z: bracket.baseFront + bracket.wingDepth });
  const line = (a: Point3, b: Point3, what: string) => linesItem(view, unmoved, [[a, b]], thinLine, color, what);
  const half = bracket.width / 2;
  if (wire.kind === "inBracket") {
    const tooth = teeth.get(wire.tooth);
    return tooth ? line(end(tooth, -half), end(tooth, half), `wire in bracket of ${wire.tooth}`) : [];
  }
  const from = teeth.get(wire.from);
  const to = teeth.get(wire.to);
  if (!from || !to) return [];
  const names = `${wire.from}-${wire.to}`;
  if (wire.kind === "elastic") return line(end(from, 0), end(to, 0), `elastic ${names}`);
  const side = end(from, 0).x <= end(to, 0).x ? half : -half;
  return line(end(from, side), end(to, -side), `wire ${names}`);
}

/** The band beyond the roots: how far its text begins from the middle, in mm. */
function bandY(id: ToothId, view: View, isOrtho: boolean): number {
  const pixel = view.ratio / view.scale;
  const closer = isOrtho ? orthoShift : 0;
  return isUpper(id) ? 153 * pixel - closer : -138 * pixel + closer;
}

/** GetWatchTeeth: one W for each place, in the order of the places. A primary tooth's goes first, but only while it is there. */
function watchedTeeth(teeth: ArrangedTeeth): ArrangedTooth[] {
  return permanentTeeth.flatMap((place) => {
    const primary = primaryOf(place);
    const before = primary ? teeth.get(primary) : undefined;
    if (before?.watch && before.isVisible) return [before];
    const tooth = teeth.get(place);
    return tooth?.watch ? [tooth] : [];
  });
}

/** AddWatches. */
function watchItems(teeth: ArrangedTeeth, view: View, isOrtho: boolean): FlatItem[] {
  const font = watchFont(view);
  return watchedTeeth(teeth).flatMap((tooth) => {
    if (!tooth.watch) return [];
    const at = { x: (-6 * view.ratio) / view.scale, y: bandY(tooth.id, view, isOrtho), z: -6 };
    return [textItem(view, shift(columnOf(tooth), 0, 0), at, "W", font, tooth.watch, `watch of ${tooth.id}`)];
  });
}

function watchFont(view: View) {
  return chartFont(Math.round(15 * view.ratio), Math.round(6 * view.ratio));
}

/** AddPaintTexts: in the same band, in the middle of the tooth, one line nearer to it where a W stands. */
function textItems(teeth: ArrangedTeeth, view: View, isOrtho: boolean): FlatItem[] {
  const font = watchFont(view);
  const watched = new Set(watchedTeeth(teeth).map((tooth) => placeOf(tooth.id)));
  const items: FlatItem[] = [];
  for (const tooth of teeth.values()) {
    if (!tooth.text || (isPrimary(tooth.id) && !tooth.isVisible)) continue;
    const { words, color } = tooth.text;
    const width = textWidth(font, words);
    const middle = toTextPixels(view, unmoved, columnOf(tooth), bandY(tooth.id, view, isOrtho), 0);
    const x = Math.max(0, Math.min(Math.ceil(middle.x - width / 2), view.width - width));
    const nearer = watched.has(placeOf(tooth.id)) ? (isUpper(tooth.id) ? font.height : -font.height) : 0;
    const y = Math.floor(middle.y) + nearer;
    items.push({ kind: "text", what: `text of ${tooth.id}`, color, text: words, font, x, y, width });
  }
  return items;
}

/** AddDrawingSegments. */
function drawingItems(content: ChartContent, view: View): FlatItem[] {
  return (content.drawings ?? []).flatMap((drawing, index) => {
    const points = drawing.points.map((point) => ({ ...drawingToMm(view, point), z: 0 }));
    return stripItem(view, unmoved, points, thickLine, readColor(drawing.color), `drawing ${index}`, true);
  });
}

/** AddNumbersAndLines: the line in the middle, then the numbers, selected ones on a field of their own. */
function numberItems(input: SceneInput, colors: ChartColors): FlatItem[] {
  const { teeth, view, selected, focused, content } = input;
  const textColor = readColor(colors.text);
  const from = { x: -65, y: 0, z: 0 };
  const to = { x: 65, y: 0, z: 0 };
  const items = linesItem(view, unmoved, [[from, to]], thinLine, textColor, "center line");
  for (const id of [...permanentTeeth, ...primaryTeeth]) {
    if (!hasNumber(teeth, id)) continue;
    const number = numberOf(id, teeth, view, content.numbering ?? "universal");
    const isSelected = selected.has(id);
    if (isSelected) {
      items.push(...fieldItem(view, unmoved, number, readColor(colors.selectedBack), `field of ${id}`));
    }
    // A tenth of the field in from its left, so that there is a pixel of it beside the text.
    const at = { x: number.left + number.width * 0.1, y: number.bottom + number.height, z: 0 };
    const color = isSelected ? readColor(colors.selectedText) : textColor;
    items.push(textItem(view, unmoved, at, number.label, number.font, color, `number ${id}`));
    if (id === focused) items.push(...frameItems(number, view, textColor, `frame of ${id}`));
  }
  return items;
}

/** GetNumberRecMm, MeasureStringMm. */
function numberOf(id: ToothId, teeth: ArrangedTeeth, view: View, numbering: Numbering) {
  const size = Math.sqrt(view.ratio);
  const font = chartFont(Math.round(14 * size), Math.round(5 * size));
  const label = toothLabel(id, numbering);
  const width = (textWidth(font, label) * 1.25) / view.scale;
  const height = (font.height * 0.8) / view.scale;
  const fromMiddle = isPrimary(id) ? 4.9 : 0.8;
  const tooth = teeth.get(id);
  const left = (tooth ? columnOf(tooth) : xOf(id)) - width / 2;
  return { left, bottom: isUpper(id) ? fromMiddle : -height - fromMiddle, width, height, label, font };
}

/** The mark of the keyboard, which the Windows chart doesn't have: a frame around the number. */
function frameItems(field: Field, view: View, color: Rgb, what: string): FlatItem[] {
  const line = 0.5;
  const left = field.left - line;
  const bottom = field.bottom - line;
  const width = field.width + 2 * line;
  const height = field.height + 2 * line;
  return [
    { left, bottom, width, height: line },
    { left, bottom: bottom + height - line, width, height: line },
    { left, bottom, width: line, height },
    { left: left + width - line, bottom, width: line, height },
  ].flatMap((side) => fieldItem(view, unmoved, side, color, what));
}

/** AddFreeTexts: last, over everything, and pushed back inside where a text would leave the picture. */
function labelItems(content: ChartContent, view: View): FlatItem[] {
  const font = chartFont(Math.max(1, Math.round(14 * view.ratio)), 0);
  const items: FlatItem[] = [];
  for (const [index, label] of (content.labels ?? []).entries()) {
    if (label.text === "") continue;
    const mm = drawingToMm(view, label.at);
    const pixel = toTextPixels(view, unmoved, mm.x, mm.y, 0);
    const width = textWidth(font, label.text);
    const x = Math.max(0, Math.min(Math.round(pixel.x), view.width - width));
    const y = Math.max(0, Math.min(Math.round(pixel.y), view.height - font.height));
    items.push({
      kind: "text",
      what: `label ${index}`,
      color: readColor(label.color),
      text: label.text,
      font,
      x,
      y,
      width,
    });
  }
  return items;
}
