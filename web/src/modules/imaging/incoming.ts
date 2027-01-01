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
  description?: string;
  /** Of a file from outside: its first bytes say that it is a picture or a PDF, so it may go without a further look. */
  isUsual?: boolean;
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

const families: readonly (readonly [string, RegExp])[] = [
  [".jpg", /^\.(jpe?g|jfif)$/i],
  [".png", /^\.png$/i],
  [".gif", /^\.gif$/i],
  [".bmp", /^\.bmp$/i],
  [".tif", /^\.(tiff?|tig)$/i],
  [".pdf", /^\.pdf$/i],
  [".dcm", /^\.(dcm|dicom)$/i],
];
const textOf = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
const hasDicomMark = (head: Uint8Array) => textOf(head, 128, 132) === "DICM";

/**
 * The ending that fits what is in the file, whatever its name says; its own where the content says nothing. Null: it isn't what it says it is.
 * Some cameras' own files begin as a TIFF does, and a text may begin with "BM", so those two count only with a name that fits or has no ending.
 */
export function endingByContent(ending: string, head: Uint8Array): string | null {
  const own = families.find(([, names]) => names.test(ending))?.[0];
  const begins = endingFrom(head);
  // Some programs write a few bytes before a PDF.
  const pdf = textOf(head, 0, 1024).indexOf("%PDF-");
  const found =
    begins !== ".txt"
      ? begins
      : pdf === 0 || (pdf > 0 && own === ".pdf")
        ? ".pdf"
        : hasDicomMark(head)
          ? ".dcm"
          : undefined;
  if (!found) return own && own !== ".dcm" ? null : ending || ".txt";
  const isSure = found !== ".tif" && found !== ".bmp";
  return own === found || (!own && ending && !isSure) ? ending : found;
}

/** What a double click would run, or a browser would: programs, scripts, pages, links, and what holds such things. */
const harmful = new RegExp(
  `^\\.(${[
    "exe|dll|com|scr|pif|cpl|sys|drv|ocx|msi|msp|msu|mst|msc|msix|msixbundle|appx|appxbundle|appinstaller|application|appref-ms|gadget",
    "bat|cmd|ps[12]|ps[12]xml|psm1|psd1|psc[12]|js|jse|mjs|cjs|vbs?|vbe|wsf|wsc?|wsh|sct|hta|sh|bash|command|py|pyw|pyz|pl|rb|php|asp|aspx|jsp",
    "html?|xhtml?|shtml|mht|mhtml|svgz?|xsl|xslt|swf|xbap|htc|chm|hlp",
    "lnk|url|website|webloc|desktop|scf|shb|shs|reg|inf|ins|isp|jar|jnlp|class|library-ms|search-ms|searchconnector-ms|settingcontent-ms",
    "theme|themepack|diagcab|iso|img|vhdx?|dmg|pkg|app|deb|rpm|apk",
    "docm|dotm|xlsm|xltm|xlam|xll|xla|pptm|potm|ppsm|ppam|sldm|ade|adp|mda|mde|accde|accda",
  ].join("|")})$`,
  "i",
);
/** Programs of Windows, Linux and macOS, a link of Windows, a help file, a script. */
const harmfulMarks = ["MZ", "\x7fELF", "\xcf\xfa\xed\xfe", "\xca\xfe\xba\xbe", "L\0\0\0\x01\x14\x02\0", "ITSF", "#!"];

/** By the end of the name, also behind dots and blanks that Windows leaves out, and by the first bytes. */
export function isHarmful(name: string, head: Uint8Array): boolean {
  if (harmful.test(/\.[^.]*$/.exec(name.replace(/[\s.]+$/, ""))?.[0] ?? "")) return true;
  const begins = textOf(head, 0, 1024);
  if (harmfulMarks.some((mark) => begins.startsWith(mark))) return true;
  // A text in UTF-16 has a zero beside each letter.
  const words = begins.replace(/\0/g, "").replace(/^(\xef\xbb\xbf|\xff\xfe|\xfe\xff)?\s*/, "");
  return (
    /^<(!doctype\s+html|html|head|body|script|svg|iframe)\b/i.test(words) ||
    /^<[?!][\s\S]*<(html|svg|script)\b/i.test(words)
  );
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
/** As many letters a description has at most. */
export const LONGEST = 255;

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

/**
 * `whenOf`: a moment as the API wants it. `isForMount`: only images lie in a mount. `byContent`: the files come from outside, where a name may say
 * anything. Then the first bytes say what each is, and its name is its description.
 */
export async function check(
  given: readonly Given[],
  store: Store,
  { whenOf, isForMount, byContent }: { whenOf: (at: number) => string; isForMount: boolean; byContent?: boolean },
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
    let isUsual = false;
    if (!fault)
      try {
        const head = new Uint8Array(await file.slice(0, HEAD).arrayBuffer());
        if (byContent) {
          const fitting = endingByContent(ending, head);
          isUsual = families.some(([of, names]) => names.test(fitting ?? "") && (of !== ".dcm" || hasDicomMark(head)));
          if (isHarmful(file.name, head))
            fault =
              "Programs, scripts and web pages can't be imported from here. They could do harm when somebody opens them.";
          else if (fitting === null) fault = `It isn't a ${ending} file, though its name says so. It may be damaged.`;
          else ending = fitting;
          if (fault) isUsual = false;
        }
        ending ||= endingFrom(head);
        if (/^\.jpe?g$/i.test(ending)) turn = turnIn(head);
        if (fault) turn = 0;
        else if (isForMount && !isImage(ending) && !isDicom(ending)) fault = "Only images go into a mount.";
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
    const given = endingOf(file.name);
    const stem = (given ? file.name.slice(0, -given.length) : file.name).replace(/\.$/, "");
    checked.push({
      file,
      name: `${stem}${ending || given}`,
      imageType,
      kind: imageType === "Radiograph" ? "X-ray" : imageType,
      date: whenOf(file.lastModified),
      turn,
      ...(byContent && { description: stem.slice(0, LONGEST), isUsual }),
      ...(fault && { fault }),
    });
  }
  return checked;
}
