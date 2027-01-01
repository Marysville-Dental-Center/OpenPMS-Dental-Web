// SPDX-License-Identifier: AGPL-3.0-or-later
// Reads the made-up images of tools/xray_samples.py in the browser. For the trial only: in the app the web server reads files,
// and it must read many more kinds than these.
import type { ViewerImage } from "../image";

export async function readFile(name: string, bytes: Uint8Array<ArrayBuffer>): Promise<ViewerImage> {
  if (name.endsWith(".dcm")) return readDicom(bytes);
  return name.endsWith(".png") ? readPng(bytes) : readJpeg(bytes);
}

/** Uncompressed Explicit VR Little Endian with one gray frame, as the script writes it. */
export function readDicom(bytes: Uint8Array): ViewerImage {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (at: number, length: number) =>
    new TextDecoder("ascii").decode(bytes.subarray(at, at + length)).replace(/[\0 ]+$/, "");
  const numbers = new Map<number, number>();
  let photometric = "";
  let spacing = "";
  let at = 132;
  while (at < bytes.length) {
    const tag = data.getUint16(at, true) * 0x10000 + data.getUint16(at + 2, true);
    const isLong = ["OB", "OW"].includes(text(at + 4, 2));
    const length = isLong ? data.getUint32(at + 8, true) : data.getUint16(at + 6, true);
    at += isLong ? 12 : 8;
    if (tag === 0x00280004) photometric = text(at, length);
    else if (tag === 0x00181164) spacing = text(at, length);
    else if (tag > 0x00280000 && tag < 0x00290000 && length === 2) numbers.set(tag & 0xffff, data.getUint16(at, true));
    else if (tag === 0x7fe00010) {
      const [width = 0, height = 0, bitsStored = 0] = [0x11, 0x10, 0x101].map((number) => numbers.get(number));
      const size = numbers.get(0x100) === 8 ? 1 : 2;
      // Not all of the content: an odd number of bytes has one more. And a copy, as 16-bit words must begin at an even place.
      const content = bytes.slice(at, at + width * height * size);
      const [y = 0, x = 0] = spacing.split("\\").map(Number);
      return {
        width,
        height,
        pixels:
          numbers.get(0x100) === 8
            ? content
            : new Uint16Array(content.buffer).map((value) => value & (2 ** bitsStored - 1)),
        bitsStored,
        photometric: photometric === "MONOCHROME1" ? "MONOCHROME1" : "MONOCHROME2",
        kind: "dicom",
        ...(x > 0 && y > 0 ? { spacing: { x, y, unit: "mm", decimals: 1 } } : {}),
      };
    }
    at += length;
  }
  throw new Error("No pixels in the file");
}

/** Gray PNG of 8 or 16 bits. The browser's own reader gives 8 bits only. */
export async function readPng(bytes: Uint8Array): Promise<ViewerImage> {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const [width, height, bits] = [data.getUint32(16), data.getUint32(20), data.getUint8(24)];
  const packed: Uint8Array<ArrayBuffer>[] = [];
  for (let at = 8; at < bytes.length; at += 12 + data.getUint32(at)) {
    if (data.getUint32(at + 4) === 0x49444154) packed.push(bytes.slice(at + 8, at + 8 + data.getUint32(at)));
  }
  const rows = new Uint8Array(
    await new Response(new Blob(packed).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer(),
  );
  const size = bits / 8;
  const line = width * size;
  const out = new Uint8Array(line * height);
  for (let y = 0; y < height; y++) {
    const kind = rows[y * (line + 1)] ?? 0;
    for (let x = 0; x < line; x++) {
      const at = y * line + x;
      const left = x >= size ? (out[at - size] ?? 0) : 0;
      const up = y > 0 ? (out[at - line] ?? 0) : 0;
      if (kind > 2) throw new Error("A row filter that the script doesn't use");
      out[at] = (rows[y * (line + 1) + 1 + x] ?? 0) + (kind === 1 ? left : kind === 2 ? up : 0);
    }
  }
  const words = new DataView(out.buffer);
  const pixels =
    bits === 8 ? out : Uint16Array.from({ length: width * height }, (_, index) => words.getUint16(2 * index));
  return { width, height, pixels, bitsStored: bits, photometric: "MONOCHROME2", kind: "picture" };
}

export async function readJpeg(bytes: Uint8Array<ArrayBuffer>): Promise<ViewerImage> {
  // Without this option the browser would fit the grays to its idea of the screen.
  const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/jpeg" }), { colorSpaceConversion: "none" });
  const { width, height } = bitmap;
  const context = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("No 2D canvas");
  context.drawImage(bitmap, 0, 0);
  const pixels = context.getImageData(0, 0, width, height).data.filter((_, index) => index % 4 === 0);
  return { width, height, pixels: new Uint8Array(pixels), bitsStored: 8, photometric: "MONOCHROME2", kind: "picture" };
}
