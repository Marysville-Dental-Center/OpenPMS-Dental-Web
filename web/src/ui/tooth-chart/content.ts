// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Numbering, PermanentTooth, ToothId } from "./teeth";

/**
 * What the chart shows, said by the page that uses it. Nothing here knows patients, procedure codes or statuses: the page decides which
 * treatment is drawn how and in which color, as ToothChartPainter does in the Windows program.
 */
export type ChartContent = {
  /** First the state of the teeth, in this order; all primary teeth are set before anything else. */
  readonly teeth?: readonly ToothState[];
  /** Then the treatments, in this order: a later one paints over an earlier one. */
  readonly treatments?: readonly Treatment[];
  readonly wires?: readonly OrthoWire[];
  readonly drawings?: readonly Drawing[];
  readonly labels?: readonly Label[];
  readonly numbering?: Numbering;
  /** Only the teeth seen from the cheek, in rows that stand closer together. */
  readonly isOrtho?: boolean;
  readonly colors?: Partial<ChartColors>;
};

/** Written as in CSS with six digits: #c60000. */
export type Color = `#${string}`;

export type ChartColors = {
  readonly background: Color;
  /** The numbers and the line in the middle. */
  readonly text: Color;
  /** The number of a selected tooth, and the field behind it. */
  readonly selectedText: Color;
  readonly selectedBack: Color;
};

/** Where nobody has chosen others: the card itself, and the app's own blue (ui/tokens.css). */
export const usualColors: ChartColors = {
  background: "#ffffff",
  text: "#14213d",
  selectedText: "#ffffff",
  selectedBack: "#1d5bdb",
};

/** What the Windows program keeps as the "tooth initials" of a patient. */
export type ToothState =
  /** The primary tooth of this place is there; the permanent one is shown where it waits under it. */
  | { readonly kind: "primary"; readonly tooth: PermanentTooth }
  | { readonly kind: "missing"; readonly tooth: ToothId }
  /** Missing, and its number is gone as well: the gap has closed. It can't be selected. */
  | { readonly kind: "hidden"; readonly tooth: ToothId }
  | ({ readonly kind: "moved"; readonly tooth: ToothId } & Movement);

/** Several movements of one tooth add up. It is turned first, then tipped to the cheek, then to the front, then shifted. */
export type Movement = {
  /** Around its own axis, in degrees, clockwise as seen from the chewing side. */
  readonly rotate?: number;
  /** Tipped to the front (mesially) or, below 0, to the back, in degrees. */
  readonly tipM?: number;
  /** Tipped to the cheek or, below 0, to the tongue, in degrees. */
  readonly tipB?: number;
  /** To the front or, below 0, to the back, in mm. */
  readonly shiftM?: number;
  /** Out of the gum or, below 0, into it, in mm. Below -10 the tooth counts as not erupted. */
  readonly shiftO?: number;
  /** To the cheek or, below 0, to the tongue, in mm. */
  readonly shiftB?: number;
};

/** `note` is said in the list of words only, for what the color tells those who see it: "planned", "done elsewhere". */
type OnTooth = { readonly tooth: ToothId; readonly color: Color; readonly note?: string };

export type Treatment =
  /**
   * `surfaces` as the program stores them: M O D B L F I V one after the other, L5 for the band at the gum line on the tongue's side. Letters
   * that the tooth doesn't have paint nothing.
   */
  | ({ readonly kind: "filling"; readonly surfaces: string } & OnTooth)
  | ({ readonly kind: "crown" } & OnTooth)
  /** A part of a bridge or denture: a pontic where the tooth is missing or hidden, otherwise a crown that holds it. */
  | ({ readonly kind: "bridge" } & OnTooth)
  | ({ readonly kind: "pontic" } & OnTooth)
  | ({ readonly kind: "veneer" } & OnTooth)
  | ({ readonly kind: "implant" } & OnTooth)
  | ({ readonly kind: "rootCanal" } & OnTooth)
  /** A post or a build-up. */
  | ({ readonly kind: "buildup" } & OnTooth)
  | ({ readonly kind: "sealant" } & OnTooth)
  /** The large X over the tooth. */
  | ({ readonly kind: "extraction" } & OnTooth)
  | ({ readonly kind: "retainedRoot" } & OnTooth)
  /** A bar over the place, drawn only where no tooth stands. */
  | ({ readonly kind: "spaceMaintainer" } & OnTooth)
  | ({ readonly kind: "watch" } & OnTooth)
  /** A few letters beyond the root. "W" is the same as `watch`. */
  | ({ readonly kind: "text"; readonly text: string } & OnTooth)
  | ({ readonly kind: "bracket" } & OnTooth);

export type OrthoWire =
  | { readonly kind: "inBracket"; readonly tooth: ToothId; readonly color: Color }
  | { readonly kind: "wire" | "elastic"; readonly from: ToothId; readonly to: ToothId; readonly color: Color };

/** In the space that drawings are stored in, whatever the size of the chart: 410 wide, 307 high, from the top left. */
export type DrawingPoint = { readonly x: number; readonly y: number };

/** `id`: how the page knows it again when somebody erases or recolors it. */
export type Drawing = { readonly id?: number; readonly color: Color; readonly points: readonly DrawingPoint[] };

/** Free text; `at` is its top left. */
export type Label = { readonly id?: number; readonly text: string; readonly color: Color; readonly at: DrawingPoint };

/** What a click can hit: the surfaces of a filling, each as it is written in `surfaces`. */
export const surfaces = ["M", "O", "D", "B", "L", "F", "I", "V", "L5"] as const;

export type Surface = (typeof surfaces)[number];
