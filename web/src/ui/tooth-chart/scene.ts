// SPDX-License-Identifier: AGPL-3.0-or-later AND GPL-2.0-or-later
// Derived from Open Dental and the Windows program: SparksToothChart/Wpf3D/ToothSceneBuilder.cs (see NOTICE).

import {
  type ArrangedTeeth,
  type ArrangedTooth,
  hasNumber,
  isOnlyRoot,
  isSeenFromAbove,
  isSeenFromCheek,
  isUnerupted,
  type Paint,
  type Rgb,
  readColor,
} from "./arrange";
import { type ChartColors, type ChartContent, type OrthoWire, usualColors } from "./content";
import { type FlatItem, linesItem, stripItem } from "./flat";
import { chartFont, figureHeight, textWidth } from "./font";
import { brightness, type Material } from "./light";
import { type Angle, isAngleChanged, normalLook } from "./look";
import { inOrder, type Matrix, move, type Point3, shift, stretch, turnZ, unmoved } from "./matrix";
import type { GroupName, Models } from "./models";
import {
  bracket,
  bracketPlace,
  columnOf,
  facialPlace,
  facialRow,
  occlusalPlace,
  orthoShift,
  type Rows,
  sealantPlace,
  signPlace,
  tiltOf,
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
import { drawingToMm, toTextPixels, type View } from "./view";

/** A part of a tooth, an implant or a box, with light and shadow. */
export type SolidItem = {
  readonly what: string;
  /** null for what stands where no tooth is. */
  readonly tooth: ToothId | null;
  readonly shape: string;
  readonly group: GroupName;
  /** From the model to the mouth, mirroring included. */
  readonly matrix: Matrix;
  readonly material: Material;
  /** Of a treatment. Null: as nature made it. */
  readonly color: Rgb | null;
  /** 1, or less for teeth that haven't erupted. */
  readonly opacity: number;
  /** For each of the group's `next`: 1 where nature begins there, 2 where other work does, so that the border is seen. 0 where it goes on. */
  readonly borders: readonly number[];
  /** A sealant over it. */
  readonly film: Rgb | null;
  /** One looks into it, at a root canal. */
  readonly isGlass: boolean;
};

/** A root canal, from the tip of the root to the crown, in mm of the chart. */
export type CanalItem = {
  readonly what: string;
  readonly tooth: ToothId;
  readonly color: Rgb;
  readonly points: readonly Point3[];
};

/** All that belongs to one tooth. As long as nothing about the tooth changes, the same object is used again. */
export type ToothPart = {
  readonly key: string;
  readonly pale: readonly SolidItem[];
  readonly solid: readonly SolidItem[];
  readonly canals: readonly CanalItem[];
  readonly posts: readonly SolidItem[];
  readonly flat: readonly FlatItem[];
};

/** Everything that is drawn, in this order: `under`, `pale`, `solid`, `canals`, `posts`, `flat`. */
export type Scene = {
  readonly view: View;
  readonly background: Rgb;
  /** Teeth that haven't erupted. They lie under all others, however near they are. */
  readonly pale: readonly SolidItem[];
  readonly solid: readonly SolidItem[];
  /** What is in the teeth is seen through them. */
  readonly canals: readonly CanalItem[];
  readonly posts: readonly SolidItem[];
  readonly flat: readonly FlatItem[];
  /** Behind the teeth: the columns of the selected ones. */
  readonly under: readonly FlatItem[];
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
  /** From where it is seen, if not as always. What was drawn and written by hand belongs to the normal view and is left out then. */
  readonly angle?: Angle;
  /** The tooth that the mouse is on. */
  readonly hovered?: ToothId | null;
};

/** UneruptedAlpha. */
const paleOpacity = 161 / 255;

/** Widths of lines in mm. */
const thickLine = 0.71;
const thinLine = 0.32;
/** Around a line or letter that may lie over teeth, in the color of the ground. */
const haloWidth = 0.28;

/** Sizes of the bar of a space maintainer in mm. */
const bar = { height: 1.5, depth: 1, fromRow: 5 } as const;

/** Where the numbers stand, in mm from the middle line: the permanent teeth, and the letters of the primary ones. */
const numberMiddle = 2.55;
const letterMiddle = 6.75;

/** The app's blue (ui/tokens.css), and what of it can be seen on a dark ground. */
const blue: Rgb = { r: 29, g: 91, b: 219 };
const lightBlue: Rgb = { r: 143, g: 180, b: 255 };

/** ToothSceneBuilder.Build, AddChartScene. `before`: the last scene, from which all teeth are taken that haven't changed. */
export function buildScene(input: SceneInput, models: Models, before: Scene | null): Scene {
  const { content, teeth, view } = input;
  const colors: ChartColors = { ...usualColors, ...content.colors };
  const { tilt, turn, isFromTongue } = input.angle ?? normalLook;
  const rows: Rows = { isOrtho: content.isOrtho === true, tilt, turn, isFromTongue };
  const { isOrtho } = rows;
  const isNormal = !isAngleChanged(rows);
  const background = readColor(colors.background);
  const shared = JSON.stringify([view, rows, background]);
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
    parts.set(id, { key, ...buildTooth(tooth, isCovered, view, rows, models, background) });
    rebuilt.push(id);
  }
  const all = [...parts.values()];
  const maintainers = spaceMaintainers(teeth, rows);
  const solidKey = JSON.stringify([shared, maintainers]);
  return {
    view,
    background,
    pale: all.flatMap((part) => part.pale),
    solid: [...all.flatMap((part) => part.solid), ...maintainers],
    canals: all.flatMap((part) => part.canals),
    posts: all.flatMap((part) => part.posts),
    under: columnItems(input, background),
    flat: [
      ...all.flatMap((part) => part.flat),
      ...(content.wires ?? []).flatMap((wire) => wireItems(wire, teeth, view, rows, models)),
      ...watchItems(teeth, view, isOrtho, background),
      ...textItems(teeth, view, isOrtho, background),
      ...groundItems(input, background),
      ...(isNormal ? drawingItems(content, view) : []),
      ...numberItems(input, colors),
      ...(isNormal ? labelItems(content, view) : []),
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
  rows: Rows,
  models: Models,
  background: Rgb,
): Omit<ToothPart, "key"> {
  const { id } = tooth;
  const solid: SolidItem[] = [];
  const flat: FlatItem[] = [];
  const facial = facialPlace(tooth, rows);
  if (isSeenFromCheek(tooth))
    solid.push(
      ...toothItems(tooth, facial, `${id} facial`, models, rows.isFromTongue ? tooth.paintFromTongue : tooth.paint),
    );
  flat.push(...bigXItems(tooth, signPlace(tooth, rows), view, background));
  if (tooth.implant) solid.push(...implantItems(id, facial, tooth.implant, models));
  if (tooth.bracket && isSeenFromCheek(tooth) && !isOnlyRoot(tooth)) {
    solid.push(...bracketItems(id, bracketPlace(tooth, models, rows), tooth.bracket));
  }
  if (!rows.isOrtho) {
    if (isSeenFromAbove(tooth, isCovered)) {
      solid.push(...toothItems(tooth, occlusalPlace(tooth, rows), `${id} occlusal`, models));
    }
    flat.push(...sealantItems(tooth, view, background));
  }
  return {
    pale: solid.filter((item) => item.opacity < 1),
    solid: solid.filter((item) => item.opacity === 1),
    canals: canalItems(tooth, facial),
    posts: postItems(tooth, facial, models),
    flat,
  };
}

/** AddTooth, AddRetainedRoot: the parts of the tooth, each made of what it is made of. */
function toothItems(
  tooth: ArrangedTooth,
  place: Matrix,
  what: string,
  models: Models,
  paints = tooth.paint,
): SolidItem[] {
  const { shape, isMirrored } = shapeOf(tooth.id);
  const matrix = isMirrored ? inOrder(mirror, place) : place;
  const opacity = isUnerupted(tooth) ? paleOpacity : 1;
  const onlyRoot = isOnlyRoot(tooth) ? tooth.retainedRoot : null;
  const items: SolidItem[] = [];
  for (const { name, next } of models.shapes.get(shape)?.groups ?? []) {
    if (name === "buildup") continue; // seen through the tooth (postItems)
    if (name === "root" ? tooth.isRootHidden : onlyRoot !== null) continue;
    const paint = paints[name];
    const color = onlyRoot ?? paint?.color ?? null;
    const material = name === "root" ? (onlyRoot ? "stump" : "root") : paint ? materialOf[paint.as] : "enamel";
    const borders = next.map((other) => {
      const beside = paints[other as GroupName];
      return isSame(paint, beside) ? 0 : beside ? 2 : 1;
    });
    const film = name === "O" ? tooth.sealant : null;
    const isGlass = name === "root" && (tooth.rootCanal ?? tooth.buildup) !== null;
    items.push({ what, tooth: tooth.id, shape, group: name, matrix, material, color, opacity, borders, film, isGlass });
  }
  return items;
}

const materialOf = { filling: "filling", crown: "ceramic", veneer: "ceramic" } as const;

const mirror = stretch(-1, 1, 1);

/** Whether two parts of a tooth are one piece of work: then no border is seen between them. */
function isSame(one: Paint | undefined, other: Paint | undefined): boolean {
  return one?.as === other?.as && JSON.stringify(one?.color) === JSON.stringify(other?.color);
}

/** What most solid things have in common. */
const plain = { opacity: 1, borders: [], film: null, isGlass: false } as const;

/** AddImplant: upside down for upper teeth. */
function implantItems(id: ToothId, place: Matrix, color: Rgb, models: Models): SolidItem[] {
  const matrix = isUpper(id) ? inOrder(turnZ(180), place) : place;
  return (models.shapes.get("implant")?.groups ?? []).map((group) => ({
    what: `implant of ${id}`,
    tooth: id,
    shape: "implant",
    group: group.name,
    matrix,
    material: "titanium",
    color,
    ...plain,
  }));
}

/** AddBox. */
function boxItem(
  what: string,
  tooth: ToothId | null,
  place: Matrix,
  middle: Point3,
  size: Point3,
  color: Rgb,
): SolidItem {
  const matrix = inOrder(stretch(size.x, size.y, size.z), shift(middle.x, middle.y, middle.z), place);
  return { what, tooth, shape: "box", group: "box", matrix, material: "metal", color, ...plain };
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
    boxItem(what, id, place, baseMiddle, baseSize, color),
    ...wings.map((middle) => boxItem(`${what} wing`, id, place, middle, wingSize, wingColor)),
  ];
}

/** The large X over a tooth that is to come out. */
function bigXItems(tooth: ArrangedTooth, place: Matrix, view: View, background: Rgb): FlatItem[] {
  const color = tooth.bigX;
  if (!color) return [];
  const [top, bottom] = isUpper(tooth.id) ? [12, -6] : [6, -12];
  const pairs = [-2, 2].map(
    (x) => [move(place, { x, y: top, z: 0 }), move(place, { x: -x, y: bottom, z: 0 })] as const,
  );
  const halo = haloOf(background, view, color);
  return linesItem(view, unmoved, pairs, thickLine, color, `big X of ${tooth.id}`).map((item) => ({ ...item, halo }));
}

/** In the color of the ground, so that a line stands out from teeth; but what has nearly that color itself gets a dark or a light one. */
function haloOf(background: Rgb, view: View, color: Rgb = background) {
  const isLost = color !== background && Math.abs(brightness(color) - brightness(background)) < 0.12;
  const other = brightness(color) > 0.3 ? { r: 60, g: 70, b: 90 } : { r: 255, g: 255, b: 255 };
  return { color: isLost ? other : background, width: haloWidth * view.scale };
}

function canalItems(tooth: ArrangedTooth, place: Matrix): CanalItem[] {
  const { id, rootCanal: color } = tooth;
  if (!color || !tooth.isVisible) return [];
  const what = `root canal of ${id}`;
  return rootCanalsOf(id).map((canal) => ({
    what,
    tooth: id,
    color,
    points: canal.map((point) => move(place, point)),
  }));
}

/** AddSilhouette: the post or build-up, seen through the tooth. */
function postItems(tooth: ArrangedTooth, place: Matrix, models: Models): SolidItem[] {
  const { id, buildup: color } = tooth;
  if (!color || !tooth.isVisible) return [];
  const { shape, isMirrored } = shapeOf(id);
  const matrix = isMirrored ? inOrder(mirror, place) : place;
  const group = models.shapes.get(shape)?.groups.find((one) => one.name === "buildup");
  if (!group) return [];
  const what = `build-up of ${id}`;
  return [{ what, tooth: id, shape, group: "buildup", matrix, material: "post", color, ...plain, borders: [1] }];
}

/** AddOcclusalView: the S of a sealant. It shows also where the primary tooth covers this one, as in the Windows program. */
function sealantItems(tooth: ArrangedTooth, view: View, background: Rgb): FlatItem[] {
  if (!tooth.sealant || !tooth.isVisible || isOnlyRoot(tooth)) return [];
  const middle = toTextPixels(view, sealantPlace(tooth), 0, 0, 0);
  const font = chartFont(5.6 * view.scale);
  const width = textWidth(font, "S");
  // The middle of the chewing side is a little further out than the middle of the model.
  const y = middle.y + (isUpper(tooth.id) ? -1.6 : 1.6) * view.scale - font.ascent + (figureHeight * font.size) / 2;
  const halo = haloOf(background, view, tooth.sealant);
  const what = `sealant of ${tooth.id}`;
  return [{ kind: "text", what, color: tooth.sealant, text: "S", font, x: middle.x - width / 2, y, width, halo }];
}

/** AddSpaceMaintainers: a bar in each place that has one and where no tooth stands. Neighbors of one color make one bar. */
function spaceMaintainers(teeth: ArrangedTeeth, rows: Rows): SolidItem[] {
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
    const place = inOrder(tiltOf(isAbove, rows), shift(0, facialRow(isAbove ? "3" : "30", rows.isOrtho), 0));
    const middle = { x: (from + to) / 2, y: isAbove ? -bar.fromRow : bar.fromRow, z: 0 };
    const size = { x: to - from, y: bar.height, z: bar.depth };
    return boxItem(`space maintainer ${places.join(",")}`, null, place, middle, size, color);
  });
}

/** IsToothInSpace: a tooth that has erupted, a pontic, or a crown on an implant. */
function isInPlace(tooth: ArrangedTooth | undefined): boolean {
  if (!tooth) return false;
  return (tooth.isVisible && !isUnerupted(tooth)) || tooth.isPontic || (tooth.isCrown && tooth.implant !== null);
}

/** AddOrthoWires: through the slot of a bracket, from one bracket to the next, or an elastic from middle to middle. */
function wireItems(wire: OrthoWire, teeth: ArrangedTeeth, view: View, rows: Rows, models: Models): FlatItem[] {
  const color = readColor(wire.color);
  const end = (tooth: ArrangedTooth, x: number) =>
    move(bracketPlace(tooth, models, rows), { x, y: 0, z: bracket.baseFront + bracket.wingDepth });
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
function watchItems(teeth: ArrangedTeeth, view: View, isOrtho: boolean, background: Rgb): FlatItem[] {
  const font = watchFont(view);
  const width = textWidth(font, "W");
  return watchedTeeth(teeth).flatMap((tooth) => {
    if (!tooth.watch) return [];
    const at = toTextPixels(view, unmoved, columnOf(tooth), bandY(tooth.id, view, isOrtho), 0);
    const halo = haloOf(background, view, tooth.watch);
    const what = `watch of ${tooth.id}`;
    return [
      { kind: "text" as const, what, color: tooth.watch, text: "W", font, x: at.x - width / 2, y: at.y, width, halo },
    ];
  });
}

function watchFont(view: View) {
  return chartFont(14.5 * view.ratio);
}

/** AddPaintTexts: in the same band, in the middle of the tooth, one line nearer to it where a W stands. */
function textItems(teeth: ArrangedTeeth, view: View, isOrtho: boolean, background: Rgb): FlatItem[] {
  const font = watchFont(view);
  const watched = new Set(watchedTeeth(teeth).map((tooth) => placeOf(tooth.id)));
  const items: FlatItem[] = [];
  for (const tooth of teeth.values()) {
    if (!tooth.text || (isPrimary(tooth.id) && !tooth.isVisible)) continue;
    const { words, color } = tooth.text;
    const width = textWidth(font, words);
    const middle = toTextPixels(view, unmoved, columnOf(tooth), bandY(tooth.id, view, isOrtho), 0);
    const { whole } = view;
    const x = Math.max(whole.x, Math.min(middle.x - width / 2, whole.x + whole.width - width));
    const nearer = watched.has(placeOf(tooth.id)) ? (isUpper(tooth.id) ? font.height : -font.height) : 0;
    const halo = haloOf(background, view, color);
    items.push({
      kind: "text",
      what: `text of ${tooth.id}`,
      color,
      text: words,
      font,
      x,
      y: middle.y + nearer,
      width,
      halo,
    });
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
  const line = Math.max(1, Math.round(view.density)) / view.scale;
  const items = linesItem(view, unmoved, [[from, to]], line, textColor, "center line").map(
    (item): FlatItem => ({ ...item, opacity: 0.22 }),
  );
  for (const id of [...permanentTeeth, ...primaryTeeth]) {
    if (!hasNumber(teeth, id)) continue;
    const number = numberOf(id, teeth, view, content.numbering ?? "universal");
    const isSelected = selected.has(id);
    if (isSelected) {
      items.push({ kind: "field", what: `field of ${id}`, color: readColor(colors.selectedBack), ...number.field });
    }
    const { text, font, x, y, width } = number;
    const color = isSelected ? readColor(colors.selectedText) : textColor;
    items.push({ kind: "text", what: `number ${id}`, color, text, font, x, y, width });
    if (id === focused) items.push(frameItem(number.field, view, readColor(colors.background), `frame of ${id}`));
  }
  return items;
}

/** The ground shows around a number that stands on a root. It lies under what is drawn by hand, so that no line is cut by it. */
function groundItems({ teeth, view, selected, content }: SceneInput, background: Rgb): FlatItem[] {
  return [...permanentTeeth, ...primaryTeeth].flatMap((id): FlatItem[] => {
    if (!hasNumber(teeth, id) || selected.has(id)) return [];
    const { text, font, x, y, width } = numberOf(id, teeth, view, content.numbering ?? "universal");
    const halo = haloOf(background, view);
    return [{ kind: "text", what: `ground of ${id}`, color: background, text, font, x, y, width, halo }];
  });
}

/** The number in the middle of its column, and the field behind it. */
function numberOf(id: ToothId, teeth: ArrangedTeeth, view: View, numbering: Numbering) {
  const inCss = view.scale / view.density; // pixels of CSS for each mm
  const size = Math.max(11, Math.min(4.3 * inCss, 12.2 * Math.sqrt(inCss / 2.9))) * view.density;
  const text = toothLabel(id, numbering);
  const natural = textWidth(chartFont(size), text);
  // Two figures have to fit into their column, of which the narrowest is 5 mm wide.
  const room = (widthOf(placeOf(id)) - 0.65) * view.scale;
  const font = chartFont(size, Math.min(1, room / natural));
  const width = textWidth(font, text);
  const fromMiddle = isPrimary(id) ? letterMiddle : numberMiddle;
  const tooth = teeth.get(id);
  const middle = toTextPixels(
    view,
    unmoved,
    tooth ? columnOf(tooth) : xOf(id),
    isUpper(id) ? fromMiddle : -fromMiddle,
    0,
  );
  const y = middle.y - font.ascent + (figureHeight * size) / 2;
  const fieldHeight = Math.min(4.9 * view.scale, 1.36 * size);
  const fieldWidth = Math.max(fieldHeight, Math.min(width + 0.72 * size, width + 0.9 * view.scale));
  const field = {
    x: middle.x - fieldWidth / 2,
    y: middle.y - fieldHeight / 2,
    width: fieldWidth,
    height: fieldHeight,
    radius: 0.32 * fieldHeight,
  };
  return { text, font, x: middle.x - width / 2, y, width, field };
}

/** The mark of the keyboard: a ring around the number. */
function frameItem(
  field: { x: number; y: number; width: number; height: number; radius: number },
  view: View,
  background: Rgb,
  what: string,
): FlatItem {
  const away = 1.5 * view.density;
  return {
    kind: "field",
    what,
    color: blueOn(background),
    opacity: 0,
    x: field.x - away,
    y: field.y - away,
    width: field.width + 2 * away,
    height: field.height + 2 * away,
    radius: field.radius + away,
    line: { color: blueOn(background), width: 2 * view.density, opacity: 1 },
  };
}

const blueOn = (background: Rgb): Rgb => (brightness(background) > 0.5 ? blue : lightBlue);

/** Behind a selected tooth its whole column is blue, and a little where the mouse is. */
function columnItems({ teeth, view, selected, hovered, content }: SceneInput, background: Rgb): FlatItem[] {
  const color = blueOn(background);
  const columns = new Map<ToothId, boolean>();
  if (hovered && teeth.get(hovered)) columns.set(hovered, false);
  for (const id of selected) if (hasNumber(teeth, id)) columns.set(id, true);
  return [...columns].map(([id, isSelected]) => {
    const tooth = teeth.get(id);
    const middle = tooth ? columnOf(tooth) : xOf(id);
    const half = widthOf(placeOf(id)) / 2 + 0.1;
    const outer = content.isOrtho ? 48.2 - orthoShift : 48.2;
    const [from, to] = isUpper(id) ? [outer, 0.35] : [-0.35, -outer];
    const at = toTextPixels(view, unmoved, middle - half, from, 0);
    return {
      kind: "field",
      what: `${isSelected ? "column" : "hover"} of ${id}`,
      color,
      opacity: isSelected ? 0.15 : 0.07,
      x: at.x,
      y: at.y,
      width: 2 * half * view.scale,
      height: (from - to) * view.scale,
      radius: 1.3 * view.scale,
      ...(isSelected && { line: { color, width: 1.25 * view.density, opacity: 0.55 } }),
    };
  });
}

/** AddFreeTexts: last, over everything, and pushed back inside where a text would leave the picture. */
function labelItems(content: ChartContent, view: View): FlatItem[] {
  const font = chartFont(Math.max(1, 13 * view.ratio));
  const items: FlatItem[] = [];
  for (const [index, label] of (content.labels ?? []).entries()) {
    if (label.text === "") continue;
    const mm = drawingToMm(view, label.at);
    const pixel = toTextPixels(view, unmoved, mm.x, mm.y, 0);
    const width = textWidth(font, label.text);
    const { whole } = view;
    const x = Math.max(whole.x, Math.min(Math.round(pixel.x), whole.x + whole.width - width));
    const y = Math.max(whole.y, Math.min(Math.round(pixel.y), whole.y + whole.height - font.height));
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
