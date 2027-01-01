// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * A gray picture as the viewer takes it: the samples as they are stored, at their full depth. Who reads the file (the web
 * server) has already put signed values up by half their range and cleared bits that don't belong to the sample.
 */
export type ViewerImage = {
  width: number;
  height: number;
  /**
   * Row by row from the top left. The type of the array says how many bits were allocated, and that matters: the Windows app
   * only cuts an 8-bit DICOM image at its window, but stretches one whose 8 bits stand in 16-bit words.
   */
  pixels: Uint8Array | Uint16Array;
  /** 8 to 16. The brightest sample is 2 to this power, less one. */
  bitsStored: number;
  /** MONOCHROME1 is a negative: 0 is the brightest. It is said in words and not turned around; see docs/image-viewer.md. */
  photometric: "MONOCHROME1" | "MONOCHROME2";
  /** The Windows app windows a DICOM file and any other picture (PNG, JPEG) by different rules. */
  kind: "dicom" | "picture";
  /** What one pixel measures. Without it a line is given in pixels. */
  spacing?: Spacing;
};

export type Spacing = { x: number; y: number; unit: string; decimals: number };

/** What is wrong with an image, in words for the screen, or null. */
export function faultOf(image: ViewerImage): string | null {
  const { width, height, pixels, bitsStored } = image;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) return "It has no size.";
  if (pixels.length !== width * height) return "It isn't complete.";
  const bitsAllocated = pixels instanceof Uint8Array ? 8 : 16;
  if (!Number.isInteger(bitsStored) || bitsStored < 8 || bitsStored > bitsAllocated) return "Its depth isn't known.";
  return null;
}
