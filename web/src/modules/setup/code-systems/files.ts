// SPDX-License-Identifier: AGPL-3.0-or-later
// The office's own file of CPT codes: as it comes, in a .zip, or its text file alone. Nothing of it leaves the computer but the codes and
// their words.

/** More than this isn't unpacked: a file of a year's codes has about one of these. */
const mostBytes = 64 * 1024 * 1024;
const endMark = 0x06054b50;
const entryMark = 0x02014b50;

interface Entry {
  name: string;
  method: number;
  packed: number;
  at: number;
}

/** What is in a .zip, from the list at its end. Nothing where it is no such file. */
export function entriesOf(bytes: Uint8Array): readonly Entry[] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== endMark) end--;
  if (end < 0) return null;
  const entries: Entry[] = [];
  let at = view.getUint32(end + 16, true);
  for (let count = view.getUint16(end + 10, true); count > 0; count--) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== entryMark) return null;
    const name = view.getUint16(at + 28, true);
    entries.push({
      name: new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name)),
      method: view.getUint16(at + 10, true),
      packed: view.getUint32(at + 20, true),
      at: view.getUint32(at + 42, true),
    });
    at += 46 + name + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return entries;
}

async function unpack(bytes: Uint8Array, { method, packed, at }: Entry): Promise<Uint8Array | null> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const start = at + 30 + view.getUint16(at + 26, true) + view.getUint16(at + 28, true);
  const own = bytes.slice(start, start + packed);
  if (method === 0) return own;
  if (method !== 8) return null;
  const reader = new Blob([own]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > mostBytes) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const whole = new Uint8Array(size);
  let to = 0;
  for (const part of parts) {
    whole.set(part, to);
    to += part.length;
  }
  return whole;
}

export interface CptRow {
  CptCode: string;
  Description: string;
}
/** Four digits, a digit or a letter, and the words behind them. Everything before the first code is the file's heading. */
export const readCpt = (text: string): readonly CptRow[] =>
  text.split(/\r\n|\r|\n/).flatMap((line) => {
    const [, CptCode = "", Description = ""] = /^(\d{4}[0-9A-Za-z])\s+(.+?)\s*$/.exec(line) ?? [];
    return CptCode ? [{ CptCode, Description }] : [];
  });

/** The rows of a file, or why there are none. */
export async function cptFile(bytes: Uint8Array): Promise<readonly CptRow[] | string> {
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  let text = bytes;
  if (isZip) {
    const entry = entriesOf(bytes)?.find(({ name }) => name.toLowerCase().includes("medu.txt"));
    if (!entry) return "MEDU.txt file not found in zip archive.";
    const own = await unpack(bytes, entry).catch(() => null);
    if (!own) return "The zip archive could not be read.";
    text = own;
  }
  const rows = readCpt(new TextDecoder().decode(text));
  return rows.length > 0 ? rows : "The file has no CPT codes: five characters, a blank, and the description.";
}

/** The year that the names of some of these files tell. */
const years: readonly [RegExp, string][] = [
  [/cpt-2014-data-files-download\.zip/i, "2014"],
  [/cpt-2015-data-files\.zip/i, "2015"],
  [/dl513216_2016\.zip/i, "2016"],
  [/dl513217\.zip/i, "2017"],
];
export const yearOf = (name: string): string =>
  years.find(([words]) => words.test(name))?.[1] ?? /(?<!\d)20\d\d(?!\d)/.exec(name)?.[0] ?? "";
