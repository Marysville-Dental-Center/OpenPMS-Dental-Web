// SPDX-License-Identifier: AGPL-3.0-or-later
// Brightness, contrast and filters of an image: what the controls of Enhance stand for, what of it is saved, and the presets. After the
// Windows app (ControlImageEnhance.cs, ImageEnhance.cs, ControlImageDisplay.cs, ApplyAdjustToMount).
import type { Schemas } from "../../../api/types";
import type { Filters as DrawnFilters } from "../../../ui/image-viewer/filters";
import {
  type GrayWindow,
  type Levels,
  levelsOfWindow,
  onDisplayScale,
  windowOfLevels,
} from "../../../ui/image-viewer/window";

export type Filters = NonNullable<Schemas["ImageAdjustment"]["Filters"]>;
export type Preset = Schemas["ImageAdjustPreset"];
type Adjustment = Schemas["ImageAdjustment"];

/** How an image looks. A window whose upper end is 0 was never set: all grays show. */
export interface Look {
  window: GrayWindow;
  filters: Filters;
}

export const NO_FILTERS: Filters = { Gamma: 1, Sharpen: 0, Smooth: "Off", IsAutoContrast: false, IsInverted: false };
const ALL_GRAYS: GrayWindow = { min: 0, max: 255 };

/** Its window is how it is read, so presets and Reset leave it. Only who moves the brightness or the contrast of it changes it. */
export const isDicom = (fileName: string | undefined): boolean => /\.(dcm|dicom)$/i.test((fileName ?? "").trim());

export function lookOf({ Document, Adjustments }: Pick<Schemas["DocumentShown"], "Document" | "Adjustments">): Look {
  return {
    window: { min: Document.WindowingMin ?? 0, max: Document.WindowingMax ?? 0 },
    filters: filtersOf(Adjustments ?? {}),
  };
}

function filtersOf(stored: Partial<Filters>): Filters {
  const { Gamma = 0, Sharpen = 0, Smooth = "Off", IsAutoContrast = false, IsInverted = false } = stored;
  // A gamma of 0 is none, as 1 is.
  return { Gamma: Gamma > 0 ? Gamma : 1, Sharpen, Smooth, IsAutoContrast, IsInverted };
}

/** As the viewer takes them. */
export const drawnFilters = ({ Gamma, Sharpen, Smooth, IsAutoContrast, IsInverted }: Filters): DrawnFilters => ({
  gamma: Gamma,
  sharpen: Sharpen,
  smooth: Smooth,
  isAutoContrast: IsAutoContrast,
  isInverted: IsInverted,
});

/** More than brightness and contrast: then it doesn't show the grays as they were taken. After ControlImageDisplay.cs, IsAdjustNeutral. */
export const hasFilters = (stored: Partial<Filters> | null | undefined): boolean =>
  !areSameFilters(filtersOf(stored ?? {}), NO_FILTERS);

const isSameWindow = (one: GrayWindow, other: GrayWindow) => one.min === other.min && one.max === other.max;
function areSameFilters(one: Filters, other: Filters): boolean {
  return (
    // Two places behind the point, as the slider has them.
    Math.round(one.Gamma * 100) === Math.round(other.Gamma * 100) &&
    one.Sharpen === other.Sharpen &&
    one.Smooth === other.Smooth &&
    one.IsAutoContrast === other.IsAutoContrast &&
    one.IsInverted === other.IsInverted
  );
}
export const isSameLook = (one: Look, other: Look): boolean =>
  isSameWindow(one.window, other.window) && areSameFilters(one.filters, other.filters);

// ---- The controls ----------------------------------------------------------------------------------------------------------------------

export interface Slider {
  low: number;
  high: number;
  step: number;
}
export const SLIDERS = {
  brightness: { low: -100, high: 100, step: 1 },
  contrast: { low: 0, high: 100, step: 1 },
  gamma: { low: 0.5, high: 2, step: 0.01 },
  sharpen: { low: 0, high: 100, step: 1 },
} as const satisfies Record<string, Slider>;
export const SMOOTH = ["Off", "Low", "High"] as const satisfies readonly Filters["Smooth"][];

/** What the two sliders stand at. Not every window has an exact place there: it is the nearest, and the window stays as it is. */
export const levelsOf = ({ window }: Look): Levels =>
  levelsOfWindow({ min: onDisplayScale(window.min), max: onDisplayScale(window.max) });

/** "+12", "18". */
export const brightnessWords = (brightness: number): string => (brightness > 0 ? `+${brightness}` : String(brightness));
export const gammaWords = (gamma: number): string => gamma.toFixed(2);

export function withLevels(look: Look, levels: Partial<Levels>): Look {
  return { ...look, window: neverSet(look, windowOfLevels({ ...levelsOf(look), ...levels })) };
}

export const withFilters = (look: Look, filters: Partial<Filters>): Look => ({
  ...look,
  filters: { ...look.filters, ...filters },
});

/** "Reset": as the image was taken. */
export const asTaken = (look: Look, fileName: string | undefined): Look => ({
  window: isDicom(fileName) ? look.window : neverSet(look, ALL_GRAYS),
  filters: NO_FILTERS,
});

/** All grays is the same as never set, so nothing is stored for it. */
const neverSet = (look: Look, window: GrayWindow): GrayWindow =>
  look.window.max === 0 && isSameWindow(window, ALL_GRAYS) ? look.window : window;

// ---- Presets ---------------------------------------------------------------------------------------------------------------------------

/** Always there, before the practice's own. Places to begin at when one reads an image, and no more than that. */
export const SUPPLIED: readonly Preset[] = [
  { Description: "Original", WindowingMin: 0, WindowingMax: 255, Gamma: 1 },
  { Description: "Caries", WindowingMin: 25, WindowingMax: 230, Gamma: 0.9, Sharpen: 40 },
  { Description: "Endo", WindowingMin: 0, WindowingMax: 255, Gamma: 1.1, Sharpen: 30, IsAutoContrast: true },
  { Description: "Perio", WindowingMin: 0, WindowingMax: 255, Gamma: 1.3, Sharpen: 20, Smooth: "Low" },
];

export const presetsOf = (own: readonly Preset[]): Preset[] => [
  ...SUPPLIED,
  ...own.filter((one) => !one.IsHidden).sort((one, other) => (one.ItemOrder ?? 0) - (other.ItemOrder ?? 0)),
];
/** A supplied one can be neither renamed nor changed nor deleted. */
export const isOwn = (preset: Preset): boolean => (preset.ImageAdjustPresetNum ?? 0) > 0;

export function withPreset(look: Look, preset: Preset, fileName: string | undefined): Look {
  const { WindowingMin: min = 0, WindowingMax: max = 0 } = preset;
  // One that was made of a DICOM image has no window and leaves that of any other.
  const window = isDicom(fileName) || max === 0 ? look.window : neverSet(look, { min, max });
  return { window, filters: filtersOf(preset) };
}

/** The preset whose look this is, to mark it. */
export const presetOfLook = (
  look: Look,
  presets: readonly Preset[],
  fileName: string | undefined,
): Preset | undefined => presets.find((preset) => isSameLook(look, withPreset(look, preset, fileName)));

/** What "Save as preset" and "Update to the current settings" keep. */
export function presetOf({ window, filters }: Look, fileName: string | undefined) {
  const { min, max } = isDicom(fileName) ? { min: 0, max: 0 } : window.max === 0 ? ALL_GRAYS : window;
  return { WindowingMin: min, WindowingMax: max, ...filters };
}

// ---- What is saved ---------------------------------------------------------------------------------------------------------------------

/** Only what is different: of two people who change an image, one the brightness and one a filter, both keep theirs. Null: nothing. */
export function adjustmentOf(docNum: number, from: Look, to: Look): Adjustment | null {
  const isWindow = !isSameWindow(from.window, to.window);
  const isFilters = !areSameFilters(from.filters, to.filters);
  if (!isWindow && !isFilters) return null;
  return {
    DocNum: docNum,
    ...(isWindow && { WindowingMin: to.window.min, WindowingMax: to.window.max }),
    ...(isFilters && { Filters: to.filters }),
  };
}

/** "All in mount": the look of one image for all that are in a slot. The window of a DICOM image goes to no other, and it takes none. */
export function adjustmentsOfAll(
  look: Look,
  fileName: string | undefined,
  images: readonly { DocNum?: number; FileName?: string }[],
): Adjustment[] {
  const { min, max } = look.window.max === 0 ? ALL_GRAYS : look.window;
  return images.map((image) => ({
    DocNum: image.DocNum ?? 0,
    ...(!isDicom(fileName) && !isDicom(image.FileName) && { WindowingMin: min, WindowingMax: max }),
    Filters: look.filters,
  }));
}

const REFUSED = {
  not_granted: 'the permission "Image Edit" is missing',
  date_locked: 'older than the permission "Image Edit" reaches',
  signed: 'signed, which needs the permission "Signed Image Edit"',
  not_found: "deleted meanwhile",
} as const;

/** How many of them were not changed, and why. Empty when all were. */
export function refusedWords({ Items }: Schemas["ImageAdjustmentsSaved"]): string {
  const refused = Items.filter((one) => !one.Saved);
  if (refused.length === 0) return "";
  const reasons = Object.entries(REFUSED).flatMap(([reason, words]) => {
    const count = refused.filter((one) => one.Refused === reason).length;
    return count > 0 ? [`${words}: ${count}`] : [];
  });
  return [
    `Not changed: ${refused.length} of ${Items.length}`,
    reasons.map((one) => one.charAt(0).toUpperCase() + one.slice(1)).join(". "),
  ]
    .filter(Boolean)
    .join(". ");
}
