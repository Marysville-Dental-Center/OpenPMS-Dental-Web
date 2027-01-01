// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { type Lie, mirrored, NotReadable, readJpeg } from "./jpeg";

const letters = (text: string) => [...text].map((one) => one.charCodeAt(0));
const part = (marker: number, ...inside: number[]) => [
  0xff,
  marker,
  (inside.length + 2) >> 8,
  (inside.length + 2) & 255,
  ...inside,
];
/** As cameras write it, in both orders of bytes, with the place beside the turn. */
function exif(orientation: number, isLittle = true): number[] {
  const two = (value: number) => (isLittle ? [value & 255, value >> 8] : [value >> 8, value & 255]);
  const four = (value: number) => (isLittle ? [...two(value), 0, 0] : [0, 0, ...two(value)]);
  const entries = [
    [...two(0x0110), ...two(2), ...four(4), ...letters("CAM\0")],
    [...two(0x0112), ...two(3), ...four(1), ...two(orientation), 0, 0],
  ];
  const head = [...letters(isLittle ? "II" : "MM"), ...two(42), ...four(8)];
  return [
    ...letters("Exif\0\0"),
    ...head,
    ...two(entries.length),
    ...entries.flat(),
    ...four(0),
    ...letters("GPS 47.1 N"),
  ];
}
const jfif = part(0xe0, ...letters("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0);
const profile = part(0xe2, ...letters("ICC_PROFILE\0"), 1, 1, 7, 7, 7);
const size = part(0xc0, 8, 0, 60, 0, 80, 1, 1, 0x11, 0);
/** Samples with a 255 in them and with a new beginning, which are no ends. */
const scan = [...part(0xda, 1, 1, 0, 0, 63, 0), 1, 2, 0xff, 0, 3, 0xff, 0xd0, 4, 5];
const end = [0xff, 0xd9];
const photo = (...parts: number[][]) => new Uint8Array([0xff, 0xd8, ...parts.flat()]);
const bytesOf = async (file: Blob) => [...new Uint8Array(await file.arrayBuffer())];

test("place and device go, the picture and its color profile stay byte for byte", async () => {
  const notes = [part(0xe1, ...exif(1)), part(0xe1, ...letters("http://ns.adobe.com/xap/1.0/\0<x/>")), part(0xfe, 65)];
  const second = [...part(0xe2, ...letters("MPF\0")), 9];
  const { file, width, height } = readJpeg(photo(jfif, ...notes, profile, second.slice(0, -1), size, scan, scan, end));
  expect(await bytesOf(file)).toEqual([...photo(jfif, profile, size, scan, scan, end)]);
  expect([width, height, file.type]).toEqual([80, 60, "image/jpeg"]);
  expect(String.fromCharCode(...(await bytesOf(file)))).not.toMatch(/GPS|CAM|Exif/);
});

test("what a phone puts behind the picture goes too", async () => {
  const film = photo(size, scan, end);
  const { file } = readJpeg(photo(size, scan, end, [...film], letters("ftypmp42 film")));
  expect(await bytesOf(file)).toEqual([...film]);
});

test("how the camera was held is said as the record says it, in both orders of bytes", () => {
  const all: [number, Lie, number, number][] = [
    [1, { turn: 0, isFlipped: false }, 80, 60],
    [2, { turn: 0, isFlipped: true }, 80, 60],
    [3, { turn: 180, isFlipped: false }, 80, 60],
    [6, { turn: 90, isFlipped: false }, 60, 80],
    [8, { turn: 270, isFlipped: false }, 60, 80],
    [0, { turn: 0, isFlipped: false }, 80, 60],
  ];
  for (const isLittle of [true, false])
    for (const [orientation, lie, width, height] of all)
      expect(readJpeg(photo(part(0xe1, ...exif(orientation, isLittle)), size, scan, end))).toMatchObject({
        ...{ lie, width, height },
      });
  // A file without notes lies as it is.
  expect(readJpeg(photo(size, scan, end)).lie).toEqual({ turn: 0, isFlipped: false });
});

/** Where the corners of a small picture come to, by the record's rule: flipped first, turned to the right after. */
function shown(rows: string[], { turn, isFlipped }: Lie): string[] {
  let now = isFlipped ? rows.map((row) => [...row].reverse().join("")) : rows;
  for (let done = 0; done < turn; done += 90)
    now = [...(now[0] ?? "")].map((_, column) =>
      now
        .map((row) => row[column] ?? "")
        .reverse()
        .join(""),
    );
  return now;
}

test("the ways of Exif and the mirror, tried on a small picture", () => {
  const rows = ["abc", "def"];
  // What the standard says stands at the upper left, and along the upper edge.
  const first: Record<number, string> = { 1: "abc", 2: "cba", 3: "fed", 4: "def", 5: "ad", 6: "da", 7: "fc", 8: "cf" };
  for (const [orientation, edge] of Object.entries(first)) {
    const { lie } = readJpeg(photo(part(0xe1, ...exif(Number(orientation))), size, scan, end));
    expect(shown(rows, lie)[0], orientation).toBe(edge);
    const asInMirror = shown(rows, lie).map((row) => [...row].reverse().join(""));
    expect(shown(rows, mirrored(lie)), `${orientation} mirrored`).toEqual(asInMirror);
  }
  expect(mirrored({ turn: 90, isFlipped: false })).toEqual({ turn: 270, isFlipped: true });
});

test("what is no photo, or is cut off, is refused and never filed", () => {
  expect(() => readJpeg(new Uint8Array(letters("PNG")))).toThrow(NotReadable);
  const whole = photo(jfif, size, scan, end);
  for (const length of [3, 10, 30, whole.length - 2])
    expect(() => readJpeg(whole.slice(0, length))).toThrow(NotReadable);
  expect(() => readJpeg(photo(scan, end))).toThrow("no size");
});
