// SPDX-License-Identifier: AGPL-3.0-or-later
// What becomes of a file that somebody brings in: its kind, its day, its turn, and why one can't go. After ImageStore.cs (Import, HasImageExtension)
// and ImageHelper.cs (IsDicomPath).
import { ask } from "../../api/client";
import type { Schemas } from "../../api/types";
import { endingOf, shaOf } from "./bring";
import { sizeWords } from "./Item";

/** One of those that were chosen or dropped. */
export interface Given {
  file: File;
  isFolder?: boolean;
}

export interface Checked {
  file: File;
  /** As it goes into the store: with an ending also where the file has none. */
  name: string;
  imageType: Schemas["ImageType"];
  kind: "Photo" | "X-ray" | "Document";
  date: string;
  turn: number;
  /** Why it can't go. */
  fault?: string;
}

/** What the practice takes (`getDocumentStore`). */
export interface Store {
  takesFiles: boolean;
  /** The last check didn't reach it. */
  isAway: boolean;
  most: number | null;
}
export async function readStore(): Promise<Store> {
  const { AcceptsFiles, IsAvailable, MaxFileBytes } = (await ask("getDocumentStore", {})).data;
  return { takesFiles: AcceptsFiles !== false, isAway: IsAvailable === false, most: MaxFileBytes ?? null };
}

const isImage = (ending: string) => /^\.(jpe?g|tga|bmp|tiff?|gif|emf|exif|ico|png|wmf|tig)$/i.test(ending);
const isDicom = (ending: string) => /^\.(dcm|dicom)$/i.test(ending);

/** By the first bytes, for a file without an ending: a picture gets its own, anything else is a text. */
function endingFrom(bytes: Uint8Array): string {
  const begins = (...these: number[]) => these.every((one, at) => bytes[at] === one);
  if (begins(0xff, 0xd8, 0xff)) return ".jpg";
  if (begins(0x89, 0x50, 0x4e, 0x47)) return ".png";
  if (begins(0x47, 0x49, 0x46, 0x38)) return ".gif";
  if (begins(0x42, 0x4d)) return ".bmp";
  return begins(0x49, 0x49, 0x2a, 0) || begins(0x4d, 0x4d, 0, 0x2a) ? ".tif" : ".txt";
}

/** How a JPEG has to be turned to stand upright, as its camera noted it (Exif, Orientation). 0 when it says nothing. */
export function turnIn(bytes: Uint8Array<ArrayBuffer>): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (view.getUint16(0) !== 0xffd8) return 0;
    for (let at = 2; view.getUint8(at) === 0xff; at += 2 + view.getUint16(at + 2)) {
      const isExif = view.getUint16(at) === 0xffe1 && view.getUint32(at + 4) === 0x45786966;
      if (!isExif) continue;
      const begin = at + 10;
      const isLittle = view.getUint16(begin) === 0x4949;
      const list = begin + view.getUint32(begin + 4, isLittle);
      for (let left = view.getUint16(list, isLittle), entry = list + 2; left > 0; left--, entry += 12)
        if (view.getUint16(entry, isLittle) === 0x0112)
          return { 3: 180, 6: 90, 8: 270 }[view.getUint16(entry + 8, isLittle)] ?? 0;
      return 0;
    }
  } catch {
    // It ends before that, or is no proper JPEG: then it goes in as it lies.
  }
  return 0;
}
/** What a camera notes stands within the first 64 KB, behind a few short parts at most. */
const HEAD = 128 * 1024;

function faultOf({ file, isFolder }: Given, { most }: Store): string | undefined {
  if (isFolder) return "A folder can't be imported. Choose the files in it.";
  if (file.size === 0) return "This file is empty.";
  if (most !== null && file.size > most)
    return `Too large: ${sizeWords(file.size)}. The practice takes files of up to ${sizeWords(most)}.`;
  // The rule is the API's, for `Extension`.
  return /\.[^.]+$/.test(file.name) && !endingOf(file.name)
    ? "The end of its name can't be that of a file: at most 20 letters or digits after the last dot. Rename it first."
    : undefined;
}

/** `whenOf`: a moment as the API wants it. `isForMount`: only images lie in a mount. */
export async function check(
  given: readonly Given[],
  store: Store,
  { whenOf, isForMount }: { whenOf: (at: number) => string; isForMount: boolean },
): Promise<Checked[]> {
  const checked: Checked[] = [];
  /** By size first: only files that are as large as another one are read for it. */
  const sizes = new Map<number, number>();
  for (const { file } of given) sizes.set(file.size, (sizes.get(file.size) ?? 0) + 1);
  const seen = new Map<string, string>();
  for (const one of given) {
    const { file } = one;
    let fault = faultOf(one, store);
    let ending = endingOf(file.name);
    let turn = 0;
    if (!fault)
      try {
        const head = new Uint8Array(await file.slice(0, HEAD).arrayBuffer());
        ending ||= endingFrom(head);
        if (/^\.jpe?g$/i.test(ending)) turn = turnIn(head);
        if (isForMount && !isImage(ending) && !isDicom(ending)) fault = "Only images go into a mount.";
        else if ((sizes.get(file.size) ?? 0) > 1) {
          const sha = await shaOf(file);
          const same = seen.get(sha);
          if (same !== undefined) fault = `The same file as "${same}". It goes in once.`;
          else seen.set(sha, file.name);
        }
      } catch {
        fault = "The browser can't read this file. Was it moved or changed? Then choose it again.";
      }
    const imageType = isDicom(ending) ? "Radiograph" : isImage(ending) ? "Photo" : "Document";
    checked.push({
      file,
      name: endingOf(file.name) ? file.name : `${file.name.replace(/\.$/, "")}${ending}`,
      imageType,
      kind: imageType === "Radiograph" ? "X-ray" : imageType,
      date: whenOf(file.lastModified),
      turn,
      ...(fault && { fault }),
    });
  }
  return checked;
}
