// SPDX-License-Identifier: AGPL-3.0-or-later
// Mount layouts (FormMountDefEdit.cs, FormMountDefGenerate.cs, FormMountItemDefEdit.cs, MountDefEdit.cs; the standard ones of
// StandardMountTemplates.cs): their places, those the program makes by itself, and what is saved.
import type { Schemas } from "../../../api/types";
import { toothShown } from "../../../app/teeth";
import { isToothId, type Numbering, permanentTeeth, primaryTeeth, type ToothId } from "../../../ui/tooth-chart/teeth";

type Whole = Schemas["MountDefWhole"];
type Kind = Schemas["MountSlotKind"];

/** A place for a picture, or a text. `key` is its number; below zero while it isn't saved. */
export interface Slot {
  key: number;
  Xpos: number;
  Ypos: number;
  Width: number;
  Height: number;
  RotateOnAcquire: number;
  /** Stored: American numbers with commas. */
  ToothNumbers: string;
  TextShowing: string;
  FontSize: number;
  guide: string;
  kind: Kind;
  isMirror: boolean;
}
export interface Layout {
  Description: string;
  isPhoto: boolean;
  DefaultCat: number | null;
  Width: number;
  Height: number;
  ColorBack: number;
  ColorFore: number;
  ColorTextBack: number;
  FlipOnAcquire: boolean;
  AdjModeAfterSeries: boolean;
  ScaleValue: string;
  /** In the order in which pictures are taken; texts anywhere between them. */
  slots: readonly Slot[];
}

export const black = -16_777_216;
export const white = -1;
/** .NET's Color.Transparent. */
export const transparent = 0xffffff;
export const isClear = (argb: number): boolean => argb >>> 24 === 0;
export const isText = ({ TextShowing }: Slot): boolean => TextShowing !== "";

/** By its number in the order of taking; nothing for a text. */
export const numberOf = (slots: readonly Slot[], slot: Slot): number =>
  isText(slot) ? 0 : slots.filter((one) => !isText(one)).indexOf(slot) + 1;
const nextKey = (slots: readonly Slot[]): number => Math.min(0, ...slots.map(({ key }) => key)) - 1;

export const layoutOf = (whole: Whole): Layout => ({
  Description: whole.Description ?? "",
  isPhoto: whole.IsPhotoMount ?? false,
  DefaultCat: whole.DefaultCat || null,
  Width: whole.Width ?? 1,
  Height: whole.Height ?? 1,
  ColorBack: whole.ColorBack ?? black,
  ColorFore: whole.ColorFore ?? white,
  ColorTextBack: whole.ColorTextBack ?? black,
  FlipOnAcquire: whole.FlipOnAcquire ?? false,
  AdjModeAfterSeries: whole.AdjModeAfterSeries ?? false,
  ScaleValue: whole.ScaleValue ?? "",
  slots: (whole.Items ?? []).map((one) => ({
    key: one.MountItemDefNum ?? 0,
    Xpos: one.Xpos ?? 0,
    Ypos: one.Ypos ?? 0,
    Width: one.Width ?? 1,
    Height: one.Height ?? 1,
    RotateOnAcquire: one.RotateOnAcquire ?? 0,
    ToothNumbers: one.ToothNumbers ?? "",
    TextShowing: one.TextShowing ?? "",
    FontSize: one.FontSize ?? 0,
    guide: one.Guide?.GuideLabel ?? "",
    kind: one.Guide?.SlotKind ?? "Radiograph",
    isMirror: one.Guide?.IsMirror ?? false,
  })),
});

/** An older layout may have both. Then it counts as one for photos until somebody says otherwise. */
export const isMixed = ({ slots }: Layout): boolean => {
  const kinds = slots.filter((one) => !isText(one)).map(({ kind }) => kind === "Radiograph");
  return kinds.includes(true) && kinds.includes(false);
};

/** All places follow what the mount holds. */
export const withHolds = (layout: Layout, isPhoto: boolean): Layout => ({
  ...layout,
  isPhoto,
  slots: layout.slots.map((slot): Slot => {
    if (isText(slot)) return slot;
    if (!isPhoto) return { ...slot, kind: "Radiograph", isMirror: false };
    return { ...slot, kind: slot.kind === "Radiograph" ? "Intraoral" : slot.kind };
  }),
});

export function bodyOf(given: Layout, key: number | null): Schemas["MountDefSave"] {
  const { slots, isPhoto, ...layout } = withHolds(given, given.isPhoto);
  return {
    ...(key !== null && { MountDefNum: key }),
    ...layout,
    IsPhotoMount: isPhoto,
    Items: slots.map(({ key: number, guide, kind, isMirror, ...slot }) => ({
      ...(number > 0 && { MountItemDefNum: number }),
      ...slot,
      Guide:
        kind === "Radiograph" && !guide.trim()
          ? null
          : { GuideLabel: guide.trim(), SlotKind: kind, IsMirror: isMirror },
    })),
  };
}

// ---- Places moved and changed ---------------------------------------------------------------------------------------------------------

/** Inside the mount; at its edge when the place is larger than the mount. */
const inside = (at: number, size: number, whole: number) => Math.max(0, Math.min(Math.round(at), whole - size));
export const movedTo = (slot: Slot, x: number, y: number, { Width, Height }: Layout): Slot => ({
  ...slot,
  Xpos: inside(x, slot.Width, Width),
  Ypos: inside(y, slot.Height, Height),
});
/** By its lower right corner. */
export const sizedTo = (slot: Slot, width: number, height: number, { Width, Height }: Layout): Slot => ({
  ...slot,
  Width: Math.max(1, Math.min(Math.round(width), Width - slot.Xpos)),
  Height: Math.max(1, Math.min(Math.round(height), Height - slot.Ypos)),
});

/** As large as the last one, near the upper left corner. */
export function withNew(layout: Layout): { layout: Layout; key: number } {
  const last = layout.slots.filter((one) => !isText(one)).at(-1);
  const key = nextKey(layout.slots);
  const slot: Slot = {
    ...emptySlot,
    key,
    Xpos: Math.trunc(layout.Width / 25),
    Ypos: Math.trunc(layout.Height / 25),
    Width: last?.Width ?? Math.max(1, Math.trunc(layout.Width / 4)),
    Height: last?.Height ?? Math.max(1, Math.trunc(layout.Height / 4)),
    kind: layout.isPhoto ? "Intraoral" : "Radiograph",
  };
  return { layout: { ...layout, slots: [...layout.slots, slot] }, key };
}
const emptySlot: Slot = {
  key: 0,
  Xpos: 0,
  Ypos: 0,
  Width: 1,
  Height: 1,
  RotateOnAcquire: 0,
  ToothNumbers: "",
  TextShowing: "",
  FontSize: 0,
  guide: "",
  kind: "Radiograph",
  isMirror: false,
};

/** One place earlier or later in the order of taking, past the texts. */
export function withStep(slots: readonly Slot[], key: number, by: -1 | 1): readonly Slot[] {
  const places = slots.filter((one) => !isText(one));
  const at = places.findIndex((one) => one.key === key);
  const [now, other] = [places[at], places[at + by]];
  if (!now || !other) return slots;
  return slots.map((one) => (one === now ? other : one === other ? now : one));
}
/** Those that were clicked come first, as they were clicked. */
export const withOrder = (slots: readonly Slot[], clicked: readonly number[]): readonly Slot[] => [
  ...clicked.flatMap((key) => slots.filter((one) => one.key === key)),
  ...slots.filter((one) => !clicked.includes(one.key)),
];

/** Some of it lies where it can't be seen. */
export const isOutside = ({ Xpos, Ypos }: Slot, { Width, Height }: Layout): boolean =>
  Xpos > Width - 2 || Ypos > Height - 2;

const within = (value: number, from: number, to: number) => Number.isInteger(value) && value >= from && value <= to;
export function layoutFault(layout: Layout): string | null {
  if (!layout.Description.trim()) return "Description cannot be blank.";
  if (!within(layout.Width, 1, 20_000) || !within(layout.Height, 1, 10_000))
    return "A mount is 1 to 20,000 wide and 1 to 10,000 high.";
  const { scale, decimals } = scaleOf(layout.ScaleValue);
  if (Number.isNaN(scale) || !within(decimals, 0, 20)) return "The scale is a number, with 0 to 20 decimal places.";
  for (const slot of layout.slots) {
    const name = isText(slot) ? "The text" : `Place ${numberOf(layout.slots, slot)}`;
    if (!within(slot.Xpos, 0, 20_000) || !within(slot.Ypos, 0, 10_000))
      return `${name} has to lie in the mount: X is 0 to 20,000, Y 0 to 10,000.`;
    if (!within(slot.Width, 1, 20_000) || !within(slot.Height, 1, 10_000))
      return `${name} is 1 to 20,000 wide and 1 to 10,000 high.`;
    if (isText(slot) && !(slot.FontSize > 0)) return "Please enter a font size.";
  }
  return null;
}

// ---- Scale ----------------------------------------------------------------------------------------------------------------------------

/** "50 1 mm": pixels per unit, decimal places and perhaps the unit. */
export function scaleOf(value: string): { scale: number; decimals: number; units: string } {
  const [scale = "", decimals = "", ...units] = value.split(" ");
  return {
    scale: Number(scale || 0),
    decimals: Number(decimals || 0),
    units: units.length === 1 ? (units[0] ?? "") : "",
  };
}
export const scaleTo = (scale: string, decimals: string, units: string): string =>
  [scale.trim() || "0", decimals.trim() || "0", units.trim()].filter(Boolean).join(" ");

// ---- Teeth ----------------------------------------------------------------------------------------------------------------------------

const inOrder: readonly ToothId[] = [...permanentTeeth, ...primaryTeeth];
/** "3-5, 14" in the practice's numbering, to what is stored. */
export function readRange(
  text: string,
  numbering: Numbering,
): { stored: string; fault: null } | { stored: null; fault: string } {
  const found = new Set<string>();
  for (const entry of text.replaceAll(/\s/g, "").toUpperCase().split(",").filter(Boolean)) {
    const ends = entry
      .split("-", 2)
      .map((name) => inOrder.findIndex((one) => toothShown(one, numbering).toUpperCase() === name));
    const [from = -1, to = from] = ends;
    if (ends.includes(-1)) return { stored: null, fault: `${entry} is not a valid tooth number.` };
    if (to < from) return { stored: null, fault: "Range specified is impossible." };
    for (const tooth of inOrder.slice(from, to + 1)) found.add(tooth);
  }
  return { stored: inOrder.filter((tooth) => isToothId(tooth) && found.has(tooth)).join(","), fault: null };
}

// ---- Made by the program --------------------------------------------------------------------------------------------------------------

export const generated = [
  "FMX with horiz BW",
  "FMX with vert BW",
  "4BW horiz",
  "4BW vert",
  "Comparison (2 side by side)",
  "Blank",
  "Photo Grid",
] as const;
export type Generated = (typeof generated)[number];

type Place = readonly [x: number, y: number, w: number, h: number, rotate?: number, teeth?: string];
const patient = "Patient: [NameLF]\r\nPatNum: [PatNum]\r\nDate: [MountDate]\r\nProvider: [MountProv]\r\n";
const text = (Xpos: number, Ypos: number, Width: number, Height: number): Slot => ({
  ...emptySlot,
  ...{ Xpos, Ypos, Width, Height, TextShowing: patient, FontSize: 80 },
});
const numbered = (slots: readonly Slot[]): readonly Slot[] => slots.map((slot, at) => ({ ...slot, key: -1 - at }));
const placesOf = (places: readonly Place[]): readonly Slot[] =>
  places.map(([Xpos, Ypos, Width, Height, RotateOnAcquire = 0, ToothNumbers = ""]) => ({
    ...emptySlot,
    ...{ Xpos, Ypos, Width, Height, RotateOnAcquire, ToothNumbers },
  }));

const bitewings = ["2,3,30,31", "4,5,28,29", "14,15,18,19", "12,13,20,21"] as const;
/** Bitewings first, then the back teeth, then the front ones: so the sensor is changed once. */
function fullMouth(w: number, h: number, isUpright: boolean): readonly Slot[] {
  const [low, left, middle, high] = isUpright
    ? [h + w, (w - h) / 2, 2 * h, 2 * h - w]
    : [2 * h, 0, 3 * h - w, 3 * h - 2 * w];
  const right = 3 * h;
  const bitewing = (x: number, turn: number, teeth: string): Place =>
    isUpright ? [Math.trunc(x + left), h, h, w, 90, teeth] : [x, h, w, h, turn, teeth];
  return [
    ...placesOf([
      bitewing(0, 0, bitewings[0]),
      bitewing(w, 0, bitewings[1]),
      bitewing(3 * w + right, 180, bitewings[2]),
      bitewing(2 * w + right, 180, bitewings[3]),
      [0, 0, w, h, 0, "2,3"],
      [w, 0, w, h, 0, "4,5"],
      [3 * w + right, low, w, h, 180, "18,19"],
      [2 * w + right, low, w, h, 180, "20,21"],
      [0, low, w, h, 0, "30,31"],
      [w, low, w, h, 0, "28,29"],
      [3 * w + right, 0, w, h, 180, "14,15"],
      [2 * w + right, 0, w, h, 180, "12,13"],
      [2 * w, 0, h, w, 90, "6,7"],
      [2 * w + h, 0, h, w, 90, "8,9"],
      [2 * w + 2 * h, 0, h, w, 90, "10,11"],
      [2 * w, middle, h, w, 270, "26,27"],
      [2 * w + h, middle, h, w, 270, "24,25"],
      [2 * w + 2 * h, middle, h, w, 270, "22,23"],
    ]),
    text(2 * w + h, w, w, high),
  ];
}
const fourBitewings = (w: number, h: number): readonly Slot[] =>
  placesOf([
    [0, 0, w, h, 0, bitewings[0]],
    [w, 0, w, h, 0, bitewings[1]],
    [3 * w, 0, w, h, 180, bitewings[2]],
    [2 * w, 0, w, h, 180, bitewings[3]],
  ]);

interface Asked {
  type: Generated;
  width: number;
  height: number;
  columns: number;
  rows: number;
  isPhoto: boolean;
}
/** The name of a new one, and the image category it goes to where it has none. */
const named: Readonly<Record<Generated, readonly [name: string, category?: string]>> = {
  "FMX with horiz BW": ["FMX", "FMXs"],
  "FMX with vert BW": ["FMX", "FMXs"],
  "4BW horiz": ["4BW", "BWs"],
  "4BW vert": ["4BW", "BWs"],
  "Comparison (2 side by side)": ["Comparison"],
  Blank: ["New Mount"],
  "Photo Grid": ["Photos"],
};
export function generate(
  layout: Layout,
  { type, width: w, height: h, columns, rows, isPhoto }: Asked,
  isNew: boolean,
  categoryOf: (name: string) => number | null,
): Layout {
  const made: Readonly<Record<Generated, () => readonly [width: number, height: number, slots: readonly Slot[]]>> = {
    "FMX with horiz BW": () => [4 * w + 3 * h, 3 * h, fullMouth(w, h, false)],
    "FMX with vert BW": () => [4 * w + 3 * h, 2 * h + w, fullMouth(w, h, true)],
    "4BW horiz": () => [4 * w, h, fourBitewings(w, h)],
    // One fifth stays free at the right, as in the old program.
    "4BW vert": () => [
      5 * h,
      w,
      placesOf([
        [0, 0, h, w, 0, bitewings[0]],
        [h, 0, h, w, 0, bitewings[1]],
        [4 * h, 0, h, w, 180, bitewings[2]],
        [3 * h, 0, h, w, 180, bitewings[3]],
      ]),
    ],
    "Comparison (2 side by side)": () => [
      2 * w,
      h,
      placesOf([
        [0, 0, w, h],
        [w, 0, w, h],
      ]),
    ],
    Blank: () => [w, h, []],
    "Photo Grid": () => [
      w * columns,
      h * rows,
      placesOf(
        Array.from({ length: rows }, (_, row) => row).flatMap((row) =>
          Array.from({ length: columns }, (__, column): Place => [w * column, h * row, w, h]),
        ),
      ),
    ],
  };
  const [Width, Height, slots] = made[type]();
  const [name, category] = named[type];
  const isGrid = type === "Photo Grid";
  const next: Layout = {
    ...layout,
    Width,
    Height,
    slots: numbered(slots),
    ColorBack: isGrid ? white : black,
    ColorFore: isGrid ? black : white,
    ColorTextBack: isGrid ? white : black,
    Description: isNew ? name : layout.Description,
    DefaultCat: layout.DefaultCat ?? (category ? categoryOf(category) : null),
  };
  return withHolds(next, isPhoto);
}
export function generateFault({ type, width, height, columns, rows }: Asked): string | null {
  if (!within(width, 1, 9_000_000) || !within(height, 1, 9_000_000)) return "Enter a width and a height of one place.";
  return type === "Photo Grid" && (!within(columns, 1, 20) || !within(rows, 1, 20))
    ? "Enter columns and rows, 1 to 20 of each."
    : null;
}

export const fresh: Layout = {
  Description: "Mount",
  isPhoto: false,
  DefaultCat: null,
  Width: 600,
  Height: 400,
  ColorBack: black,
  ColorFore: white,
  ColorTextBack: black,
  FlipOnAcquire: false,
  AdjModeAfterSeries: false,
  ScaleValue: "",
  slots: [],
};

// ---- The standard ones ------------------------------------------------------------------------------------------------------------------

/** The usual size of a picture of a large sensor, and of a photo. */
export const usual = { width: 1700, height: 1300 };
const photo = { width: 1600, height: 1200 };

const views = {
  frontal: ["Frontal", "6,7,8,9,10,11,22,23,24,25,26,27"],
  right: ["Right buccal", "2,3,4,5,6,27,28,29,30,31"],
  left: ["Left buccal", "11,12,13,14,15,18,19,20,21,22"],
  upper: ["Upper occlusal", "2,3,4,5,6,7,8,9,10,11,12,13,14,15"],
  lower: ["Lower occlusal", "18,19,20,21,22,23,24,25,26,27,28,29,30,31"],
} as const;
const shot = (view: keyof typeof views, x: number, y: number): Slot => {
  const [guide, teeth] = views[view];
  const isMirror = view === "upper" || view === "lower";
  const [slot = emptySlot] = placesOf([[x, y, photo.width, photo.height, 0, teeth]]);
  return { ...slot, guide, isMirror, kind: "Intraoral" };
};
const face = (guide: string, at: number): Slot => ({
  ...emptySlot,
  ...{ Xpos: at * photo.height, Width: photo.height, Height: photo.width, guide, kind: "Extraoral" },
});

/** The four for X-rays and the three for photos, each saved with the category one chooses for its kind. */
export function standardLayouts(): readonly Layout[] {
  const like = (type: Generated, Description: string): Layout => ({
    ...generate(fresh, { ...usual, type, columns: 1, rows: 1, isPhoto: false }, true, () => null),
    Description,
  });
  const { width: w, height: h } = photo;
  const wide = 3 * h + w;
  const middle = (wide - 3 * w) / 2;
  const below = (wide - 2 * w) / 2;
  const photos = (Description: string, Width: number, Height: number, slots: readonly Slot[]): Layout => ({
    ...fresh,
    ...{ Description, Width, Height, isPhoto: true, slots: numbered(slots) },
  });
  return [
    like("FMX with horiz BW", "FMX horizontal BW"),
    like("FMX with vert BW", "FMX vertical BW"),
    like("4BW horiz", "4BW horizontal"),
    like("4BW vert", "4BW vertical"),
    photos("Intraoral photos 5", 3 * w, 3 * h, [
      shot("frontal", w, 0),
      shot("right", 0, h),
      shot("left", 2 * w, h),
      shot("upper", w, h),
      shot("lower", w, 2 * h),
      text(0, 0, w, h),
    ]),
    photos("Ortho photos 8", wide, w + 2 * h, [
      face("Face frontal", 0),
      face("Smile", 1),
      face("Profile right", 2),
      shot("right", middle, w),
      shot("frontal", middle + w, w),
      shot("left", middle + 2 * w, w),
      shot("upper", below, w + h),
      shot("lower", below + w, w + h),
      text(3 * h, 0, w, w),
    ]),
    photos("Before and after photos", 2 * w, h, [
      { ...emptySlot, Width: w, Height: h, guide: "Before", kind: "Intraoral" },
      { ...emptySlot, Xpos: w, Width: w, Height: h, guide: "After", kind: "Intraoral" },
    ]),
  ];
}
/** One whose name a mount has already is left alone. */
export const isThere = (name: string, mounts: readonly { Description: string }[]): boolean =>
  mounts.some((one) => one.Description.trim().toLowerCase() === name.toLowerCase());
