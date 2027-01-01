// SPDX-License-Identifier: AGPL-3.0-or-later
// The proposed form in which the web server sends pixels (docs/image-viewer.md, "What the web server should send"). It is tried
// here; when the server has it, this moves to where the page speaks with the server.
import type { ViewerImage } from "../image";

const HEAD = 32;

/** Reads the whole answer. What compresses it (gzip, Brotli, zstd) is undone by the browser before. */
export function readPixelForm(body: ArrayBuffer): ViewerImage {
  const data = new DataView(body);
  if (body.byteLength < HEAD || data.getUint32(0) !== 0x4f505831) throw new Error("Not the form OPX1"); // "OPX1"
  const width = data.getUint32(4, true);
  const height = data.getUint32(8, true);
  const [bitsAllocated, bitsStored, photometric, kind, packing] = new Uint8Array(body, 12, 5);
  const count = width * height;
  const size = bitsAllocated === 8 ? 1 : 2;
  if (body.byteLength !== HEAD + count * size) throw new Error("The image isn't complete");
  const x = data.getFloat32(20, true);
  const y = data.getFloat32(24, true);
  const bytes = new Uint8Array(body, HEAD);
  return {
    width,
    height,
    pixels: packing === 1 ? unpack(bytes, width, height, size) : size === 1 ? bytes : new Uint16Array(body, HEAD),
    bitsStored: bitsStored ?? 0,
    photometric: photometric === 1 ? "MONOCHROME1" : "MONOCHROME2",
    kind: kind === 1 ? "picture" : "dicom",
    ...(x > 0 && y > 0 ? { spacing: { x, y, unit: "mm", decimals: 1 } } : {}),
  };
}

/** Each sample less the one left of it; of 16-bit samples first all lower bytes, then all upper ones. */
function unpack(bytes: Uint8Array, width: number, height: number, size: 1 | 2): Uint8Array | Uint16Array {
  const count = width * height;
  const out = size === 1 ? new Uint8Array(count) : new Uint16Array(count);
  let at = 0;
  for (let row = 0; row < height; row++) {
    let value = 0;
    for (let column = 0; column < width; column++, at++) {
      // Too large sums are cut to 8 or 16 bits by the array, which is what the packing counts on.
      value += (bytes[at] as number) | (size === 2 ? (bytes[at + count] as number) << 8 : 0);
      out[at] = value;
    }
  }
  return out;
}
