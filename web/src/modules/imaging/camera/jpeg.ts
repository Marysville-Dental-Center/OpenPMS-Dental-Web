// SPDX-License-Identifier: AGPL-3.0-or-later
// A photo as the camera gave it. Its picture isn't touched, not even packed again. What goes is everything beside it: where and with which device it was
// taken, a small copy, and what some phones put behind it, as a film or a second picture. What stays is the color profile. How the camera was held
// stands in those notes too, and goes along as a number.

/** To the right, after the flip: how an image shows by its record (`IsFlipped` first, then `DegreesRotated`). */
export interface Lie {
  turn: 0 | 90 | 180 | 270;
  isFlipped: boolean;
}
export const upright: Lie = { turn: 0, isFlipped: false };

/** The eight ways of Exif to say how a camera was held, from 1 on. */
const lies: readonly Lie[] = [
  upright,
  { turn: 0, isFlipped: true },
  { turn: 180, isFlipped: false },
  { turn: 180, isFlipped: true },
  { turn: 270, isFlipped: true },
  { turn: 90, isFlipped: false },
  { turn: 90, isFlipped: true },
  { turn: 270, isFlipped: false },
];

/**
 * How the image has to lie so that it shows as in a mirror. A flip after the turn is the same as a flip before the opposite turn, and the record
 * has the flip first.
 */
export const mirrored = ({ turn, isFlipped }: Lie): Lie => ({
  turn: ((360 - turn) % 360) as Lie["turn"],
  isFlipped: !isFlipped,
});

export interface Photo {
  /** The same picture without the notes. */
  file: Blob;
  lie: Lie;
  /** As it shows, upright. */
  width: number;
  height: number;
}

/** It is no JPEG, or it is cut off. */
export class NotReadable extends Error {
  override readonly name = "NotReadable";
}

const text = (bytes: Uint8Array, from: number, length: number) =>
  String.fromCharCode(...bytes.subarray(from, from + length));

/** The entry "Orientation" of an Exif block that begins at `from`; 1 where there is none or where it can't be read. */
function orientationIn(bytes: Uint8Array, from: number, to: number): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset + from, to - from);
  if (view.byteLength < 14) return 1;
  const isLittle = view.getUint16(0) === 0x4949;
  const entries = view.getUint32(4, isLittle);
  if (entries + 2 > view.byteLength) return 1;
  const count = view.getUint16(entries, isLittle);
  for (let i = 0; i < count; i++) {
    const at = entries + 2 + i * 12;
    if (at + 12 > view.byteLength) return 1;
    if (view.getUint16(at, isLittle) === 0x0112) return view.getUint16(at + 8, isLittle);
  }
  return 1;
}

/** SOF: the size. Not among them: tables of Huffman codes and the like, which have numbers between. */
const isSize = (marker: number) => marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);

/** Whether the picture needs this part to look as it does: JFIF, the color profile, and Adobe's word on how the colors are stored. */
function stays(bytes: Uint8Array, marker: number, from: number): boolean {
  if (marker === 0xe0) return text(bytes, from, 4) === "JFIF";
  if (marker === 0xe2) return text(bytes, from, 11) === "ICC_PROFILE";
  if (marker === 0xee) return text(bytes, from, 5) === "Adobe";
  const isNote = (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;
  return !isNote;
}

/** Where the samples end that follow the head of a scan: at the next marker that isn't part of them. */
function endOfScan(bytes: Uint8Array, from: number): number {
  for (let at = from; at + 1 < bytes.length; at++) {
    if (bytes[at] !== 0xff) continue;
    const next = bytes[at + 1] ?? 0;
    // 0: the sample 255 itself. D0 to D7: a new beginning within the samples.
    if (next !== 0 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) return at;
  }
  throw new NotReadable("The photo is cut off.");
}

export function readJpeg(bytes: Uint8Array<ArrayBuffer>): Photo {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new NotReadable("This is no JPEG.");
  const kept: Uint8Array<ArrayBuffer>[] = [bytes.subarray(0, 2)];
  let orientation = 1;
  let size: [width: number, height: number] | null = null;
  let at = 2;
  for (;;) {
    // Before a marker any number of 255 may stand.
    while (bytes[at] === 0xff && bytes[at + 1] === 0xff) at++;
    if (at + 1 >= bytes.length) throw new NotReadable("The photo is cut off.");
    if (bytes[at] !== 0xff) throw new NotReadable("The photo can't be read.");
    const marker = bytes[at + 1] ?? 0;
    // The end. What stands behind it is another file.
    if (marker === 0xd9) {
      kept.push(bytes.subarray(at, at + 2));
      break;
    }
    const length = ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0);
    const end = at + 2 + length;
    if (length < 2 || end > bytes.length) throw new NotReadable("The photo is cut off.");
    const inside = at + 4;
    if (marker === 0xe1 && text(bytes, inside, 4) === "Exif") orientation = orientationIn(bytes, inside + 6, end);
    if (isSize(marker)) {
      const two = (from: number) => ((bytes[from] ?? 0) << 8) | (bytes[from + 1] ?? 0);
      size = [two(inside + 3), two(inside + 1)];
    }
    const next = marker === 0xda ? endOfScan(bytes, end) : end;
    if (stays(bytes, marker, inside)) kept.push(bytes.subarray(at, next));
    at = next;
  }
  if (!size || size[0] === 0 || size[1] === 0) throw new NotReadable("The photo has no size.");
  const lie = lies[orientation - 1] ?? upright;
  const [width, height] = lie.turn % 180 === 0 ? size : [size[1], size[0]];
  return { file: new Blob(kept, { type: "image/jpeg" }), lie, width, height };
}
