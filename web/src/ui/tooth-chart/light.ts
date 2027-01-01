// SPDX-License-Identifier: AGPL-3.0-or-later
// Derived from the Windows program: CreateCamera in SparksToothChart/Wpf3D/ToothChartRenderer.cs, and CameraDistance and FarPlaneDistance of
// Wpf3D/ToothScene.cs (see NOTICE).

import type { Rgb } from "./arrange";

/** How far the eye is from the teeth, in mm, and how deep it sees. */
export const eyeDistance = 400;
export const depthOfView = 1000;

/** What a part is made of, as the shader knows it by number. */
export const materials = {
  enamel: 0,
  root: 1,
  /** A crown, a pontic, a veneer: ceramic, glazed. */
  ceramic: 2,
  /** A little lower than the tooth around it, and satin. */
  filling: 3,
  /** An implant: titanium, brushed. */
  titanium: 4,
  /** A root that was left, in the color of its treatment. */
  stump: 5,
  /** Brackets, bars: smooth metal. */
  metal: 6,
  /** A post or build-up, seen through the tooth. */
  post: 7,
} as const;

export type Material = keyof typeof materials;

/** From the numbers of a screen (sRGB) to shares of light, from 0 to 1. */
export function toLight({ r, g, b }: Rgb): [number, number, number] {
  return [lightOf(r), lightOf(g), lightOf(b)];
}

function lightOf(value: number): number {
  const part = value / 255;
  return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
}

/** How bright a color looks, from 0 to 1. */
export function brightness(color: Rgb): number {
  const [r, g, b] = toLight(color);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * How many times finer than the screen the teeth are drawn, in both directions, before they are made smaller. Their edges are smoothed by
 * the graphics card besides (four samples for each point), so 2 is enough, and a large picture, in which nothing is small, needs no more than 1.
 */
export function finenessOf(width: number, height: number, largestSide: number, isSlow: boolean): number {
  const most = isSlow ? 1_500_000 : 3_000_000;
  return width * height * 4 <= most && width * 2 <= largestSide && height * 2 <= largestSide ? 2 : 1;
}
