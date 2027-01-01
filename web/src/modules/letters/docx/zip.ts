// SPDX-License-Identifier: AGPL-3.0-or-later
// A Word file is a zip with parts in it. Here it is read and written, without a package: the browser itself packs and unpacks. A template comes
// from the practice's folder and is read as data, with limits, so that a crafted one can't fill the memory.

export interface Part {
  name: string;
  bytes: Uint8Array<ArrayBuffer>;
}
/** Why a file isn't taken, for a person. */
export class NotTaken extends Error {
  override readonly name = "NotTaken";
}

export const limits = { parts: 1_000, bytes: 60_000_000 } as const;
const notWord = "The template is not a Word file in the .docx format.";
const tooLarge = "The template is too large.";

const decoder = new TextDecoder("utf-8", { fatal: true });
const encoder = new TextEncoder();
export const textOf = (bytes: Uint8Array): string => {
  try {
    return decoder.decode(bytes);
  } catch {
    throw new NotTaken(notWord);
  }
};
export const bytesOf = (text: string): Uint8Array<ArrayBuffer> => encoder.encode(text);

/** Through the browser's own packing, and no further than `most` bytes. */
async function through(
  bytes: Uint8Array<ArrayBuffer>,
  stream: CompressionStream | DecompressionStream,
  most: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const pieces: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > most) {
      await reader.cancel();
      throw new NotTaken(tooLarge);
    }
    pieces.push(value);
  }
  return joined(pieces);
}
function joined(pieces: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const all = new Uint8Array(pieces.reduce((sum, piece) => sum + piece.length, 0));
  let at = 0;
  for (const piece of pieces) {
    all.set(piece, at);
    at += piece.length;
  }
  return all;
}

const marks = { end: 0x06054b50, entry: 0x02014b50, file: 0x04034b50 } as const;
const endSize = 22;

/** Each part as the list at the file's end has it. */
export async function unzipped(file: Uint8Array<ArrayBuffer>): Promise<Part[]> {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  let end = file.length - endSize;
  // A remark of up to 65,535 bytes may stand behind it.
  const last = Math.max(0, end - 65_535);
  while (end >= last && view.getUint32(end, true) !== marks.end) end--;
  if (end < last) throw new NotTaken(notWord);
  const count = view.getUint16(end + 10, true);
  if (count > limits.parts) throw new NotTaken(tooLarge);
  const parts: Part[] = [];
  const names = new Set<string>();
  let left: number = limits.bytes;
  let at = view.getUint32(end + 16, true);
  try {
    for (let index = 0; index < count; index++) {
      if (view.getUint32(at, true) !== marks.entry) throw new NotTaken(notWord);
      const [flags, method] = [view.getUint16(at + 8, true), view.getUint16(at + 10, true)];
      const size = view.getUint32(at + 20, true);
      const nameSize = view.getUint16(at + 28, true);
      const start = view.getUint32(at + 42, true);
      const name = textOf(file.subarray(at + 46, at + 46 + nameSize));
      at += 46 + nameSize + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
      if (name.endsWith("/")) continue;
      // Two parts of one name: one program reads the first and another one the last.
      if (names.has(name.toLowerCase())) throw new NotTaken(notWord);
      names.add(name.toLowerCase());
      if (flags & 1) throw new NotTaken("The template is protected with a password.");
      if (view.getUint32(start, true) !== marks.file || (method !== 0 && method !== 8)) throw new NotTaken(notWord);
      const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
      if (from + size > file.length) throw new NotTaken(notWord);
      const packed = file.slice(from, from + size);
      if (method === 0 && size > left) throw new NotTaken(tooLarge);
      const bytes = method === 0 ? packed : await through(packed, new DecompressionStream("deflate-raw"), left);
      left -= bytes.length;
      parts.push({ name, bytes });
    }
  } catch (error) {
    // What points out of the file, or can't be unpacked.
    throw error instanceof NotTaken ? error : new NotTaken(notWord);
  }
  return parts;
}

const table = Uint32Array.from({ length: 256 }, (_, number) => {
  let value = number;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
function checksum(bytes: Uint8Array): number {
  let value = 0xffffffff;
  for (const byte of bytes) value = (table[(value ^ byte) & 0xff] ?? 0) ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}
/** January 1, 1980, the first day that a zip can have: the same letter is the same file whenever it is made, and so is known again. */
const day = 0x0021;

/** In the order that they have. */
export async function zipped(parts: readonly Part[]): Promise<Uint8Array<ArrayBuffer>> {
  const files: Uint8Array[] = [];
  const list: Uint8Array[] = [];
  let start = 0;
  for (const { name, bytes } of parts) {
    const title = bytesOf(name);
    const packed = await through(bytes, new CompressionStream("deflate-raw"), Number.POSITIVE_INFINITY);
    // What the head of a part and its line in the list have alike: version, flags (names in UTF-8), method, time, day, sum, sizes.
    const shared = new DataView(new ArrayBuffer(26));
    for (const [index, value] of [20, 0x0800, 8, 0, day].entries()) shared.setUint16(index * 2, value, true);
    for (const [index, value] of [checksum(bytes), packed.length, bytes.length].entries())
      shared.setUint32(10 + index * 4, value, true);
    shared.setUint16(22, title.length, true);
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, marks.file, true);
    new Uint8Array(head.buffer).set(new Uint8Array(shared.buffer), 4);
    const line = new DataView(new ArrayBuffer(46));
    line.setUint32(0, marks.entry, true);
    line.setUint16(4, 20, true);
    new Uint8Array(line.buffer).set(new Uint8Array(shared.buffer), 6);
    line.setUint32(42, start, true);
    files.push(new Uint8Array(head.buffer), title, packed);
    list.push(new Uint8Array(line.buffer), title);
    start += 30 + title.length + packed.length;
  }
  const end = new DataView(new ArrayBuffer(endSize));
  end.setUint32(0, marks.end, true);
  end.setUint16(8, parts.length, true);
  end.setUint16(10, parts.length, true);
  end.setUint32(12, joined(list).length, true);
  end.setUint32(16, start, true);
  return joined([...files, ...list, new Uint8Array(end.buffer)]);
}
