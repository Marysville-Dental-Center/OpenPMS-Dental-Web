// SPDX-License-Identifier: AGPL-3.0-or-later
// A TIFF file, which no browser writes by itself: one picture in color, not made smaller, so that every program reads it (TIFF 6.0, "RGB
// Full Color Images").

const SHORT = 3;
const LONG = 4;
const RATIONAL = 5;
const HEAD = 8;
const DOTS_PER_INCH = 96;

export function tiffOf({ data, width, height }: Pick<ImageData, "data" | "width" | "height">): Blob {
  const length = width * height * 3;
  const pixels = new Uint8Array(length);
  for (let from = 0, to = 0; to < length; from += 4) {
    pixels[to++] = data[from] ?? 0;
    pixels[to++] = data[from + 1] ?? 0;
    pixels[to++] = data[from + 2] ?? 0;
  }
  // The directory begins at an even place, and behind it stand the values that have no room in it.
  const padding = length % 2;
  const directory = HEAD + length + padding;
  const count = 13;
  const behind = directory + 2 + count * 12 + 4;
  const [bits, across, down] = [behind, behind + 6, behind + 14];
  const entries: readonly (readonly [tag: number, type: number, count: number, value: number])[] = [
    [256, LONG, 1, width],
    [257, LONG, 1, height],
    [258, SHORT, 3, bits],
    [259, SHORT, 1, 1],
    [262, SHORT, 1, 2],
    [273, LONG, 1, HEAD],
    [277, SHORT, 1, 3],
    [278, LONG, 1, height],
    [279, LONG, 1, length],
    [282, RATIONAL, 1, across],
    [283, RATIONAL, 1, down],
    [284, SHORT, 1, 1],
    [296, SHORT, 1, 2],
  ];

  const head = new DataView(new ArrayBuffer(HEAD));
  head.setUint16(0, 0x4949);
  head.setUint16(2, 42, true);
  head.setUint32(4, directory, true);
  const tail = new DataView(new ArrayBuffer(behind + 22 - directory));
  tail.setUint16(0, count, true);
  for (const [at, [tag, type, many, value]] of entries.entries()) {
    const place = 2 + at * 12;
    tail.setUint16(place, tag, true);
    tail.setUint16(place + 2, type, true);
    tail.setUint32(place + 4, many, true);
    // A short value stands in the first two bytes, which come first here.
    tail.setUint32(place + 8, value, true);
  }
  for (const at of [0, 2, 4]) tail.setUint16(bits - directory + at, 8, true);
  for (const place of [across, down]) {
    tail.setUint32(place - directory, DOTS_PER_INCH, true);
    tail.setUint32(place - directory + 4, 1, true);
  }
  return new Blob([head, pixels, new Uint8Array(padding), tail], { type: "image/tiff" });
}
