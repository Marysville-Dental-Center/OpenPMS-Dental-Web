// SPDX-License-Identifier: AGPL-3.0-or-later
// Derived from the Windows program: CreateMaterial, CreateLight and CreateCamera in SparksToothChart/Wpf3D/ToothChartRenderer.cs, and the
// constants of Wpf3D/ToothScene.cs (see NOTICE).

import type { Rgb } from "./arrange";

/** One lamp. Its color is this gray (LightIntensity), and its light runs to the right, down and away from the eye (CreateLight). */
const lampBrightness = 204 / 255; // 0.8
export const lightDirection = [0.5, -0.2, -1] as const;

/** How sharp the shining spots are (SpecularPower). */
export const sharpness = 70;

/** How far the eye is from the teeth, in mm (CameraDistance), and how deep it sees (FarPlaneDistance). */
export const eyeDistance = 400;
export const depthOfView = 1000;

/** How much of the lamp a color gives back, 0.6 of 0.8 (DiffuseFactor), and how much it gives where no light falls (EmissiveFactor). */
const diffusePart = 0.75;
const ambientPart = 0.4;

/** What the graphics card needs to know of a color, from 0 to 1. */
export type Material = {
  readonly ambient: readonly [number, number, number];
  readonly diffuse: readonly [number, number, number];
  readonly specular: number;
};

/** The three parts of CreateMaterial, each rounded to whole steps of 255 as there. */
export function materialOf(color: Rgb, shine: number, isLit: boolean): Material {
  if (!isLit) return { ambient: parts(color, 1), diffuse: [0, 0, 0], specular: 0 };
  const [r, g, b] = parts(color, diffusePart);
  return {
    ambient: parts(color, ambientPart),
    diffuse: [r * lampBrightness, g * lampBrightness, b * lampBrightness],
    specular: (Math.round(shine * 255) / 255) * lampBrightness,
  };
}

function parts(color: Rgb, factor: number): [number, number, number] {
  return [Math.round(color.r * factor) / 255, Math.round(color.g * factor) / 255, Math.round(color.b * factor) / 255];
}

/**
 * How many times finer than the screen the teeth are drawn, in both directions, before they are made smaller, so that their edges are
 * smooth (GetSupersamplingFactor). Less for very large pictures: 8 million points at most.
 */
export function finenessOf(width: number, height: number, largestSide: number): number {
  for (let factor = 3; factor > 1; factor--) {
    const isSmallEnough = width * height * factor * factor <= 8_000_000;
    if (isSmallEnough && width * factor <= largestSide && height * factor <= largestSide) return factor;
  }
  return 1;
}
