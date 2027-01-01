// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Item } from "./asShown";
import { fitting, linesOf } from "./asShown";
import { tiffOf } from "./tiff";
import { countDrawn, fileOf, headingOf } from "./words";

test("a TIFF that says where its colors are", async () => {
  // Three points in one row: nine bytes, so the directory needs one more to begin at an even place.
  const data = new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 255, 7, 8, 9, 255]);
  const file = tiffOf({ data, width: 3, height: 1 });
  const bytes = new DataView(await file.arrayBuffer());
  const long = (at: number) => bytes.getUint32(at, true);
  const short = (at: number) => bytes.getUint16(at, true);
  expect([bytes.getUint8(0), bytes.getUint8(1), short(2)]).toEqual([0x49, 0x49, 42]);
  const directory = long(4);
  expect(directory % 2).toBe(0);
  const tags = new Map<number, number>();
  for (let at = 0; at < short(directory); at++)
    tags.set(short(directory + 2 + at * 12), long(directory + 10 + at * 12));
  expect([256, 257, 259, 262, 277, 279].map((tag) => tags.get(tag))).toEqual([3, 1, 1, 2, 3, 9]);
  expect([...tags.keys()]).toEqual([...tags.keys()].toSorted((one, other) => one - other));
  const from = tags.get(273) ?? 0;
  expect([...new Uint8Array(bytes.buffer, from, 9)]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const [bits = 0, across = 0] = [tags.get(258), tags.get(282)];
  expect([short(bits), short(bits + 4), long(across), long(across + 4)]).toEqual([8, 8, 96, 1]);
  expect(file.size).toBe((tags.get(283) ?? 0) + 8);
});

const image = (document: object): Item => ({ is: "image", document }) as Item;
const mount = (Mount: object): Item =>
  ({ is: "mount", mount: { Mount, Items: [], Guides: [], Documents: [] } }) as Item;

test("the file has the stored name, and a kind that a browser can write", () => {
  const of = (FileName: string, isAsTiff = false) => fileOf(image({ FileName, DocNum: 7 }), isAsTiff);
  expect(of("a.b.dcm")).toEqual({ name: "a.b.jpg", type: "image/jpeg" });
  expect(of("a.TIF")).toEqual({ name: "a.jpg", type: "image/jpeg" });
  expect(of("a.tif", true)).toEqual({ name: "a.tif", type: "image/tiff" });
  expect(of("a.bmp")).toEqual({ name: "a.png", type: "image/png" });
  expect(of("").name).toBe("Image 7.jpg");
  const day = { DateCreated: "2026-05-14T09:00:00-07:00" };
  expect(fileOf(mount({ Description: "Full/mouth", ...day })).name).toBe("Full mouth 2026-05-14.jpg");
  expect(fileOf(mount(day)).name).toBe("Mount 2026-05-14.jpg");
});

test("an image leaves in its full size, if a browser can draw it", () => {
  expect(fitting({ width: 9000, height: 7000 })).toBe(1);
  expect(fitting({ width: 16_384, height: 4096 })).toBe(1);
  expect(fitting({ width: 1000, height: 32_768 })).toBe(0.5);
  expect(fitting({ width: 16_384, height: 16_384 })).toBe(0.5);
});

test("the heading of a print", () => {
  const heads = {
    patient: { LName: "Sample", FName: "Ann", Preferred: "", MiddleI: "B", Birthdate: "1985-03-12" },
    providers: [{ ProvNum: 3, FName: "Eve", LName: "Example", Suffix: "DDS" }],
    toothNumbers: 1,
  };
  const about = { ProvNum: 3, Description: "Left side", DateCreated: "2026-05-14T09:00:00-07:00" };
  expect(headingOf(image({ ...about, ToothNumbers: "3,4" }), heads)).toEqual([
    "Sample, Ann B",
    "DOB: 03/12/1985",
    "05/14/2026",
    "Eve Example, DDS",
    "Left side",
    "Tooth numbers: 16, 15",
  ]);
  expect(headingOf(mount({}), { ...heads, patient: { ...heads.patient, Birthdate: null } })).toEqual(["Sample, Ann B"]);
});

test("a text in a mount breaks between words, where somebody has pressed Enter, and nowhere else", () => {
  const measure = (text: string) => text.length;
  expect(linesOf("one two three\nfour", 7, measure)).toEqual(["one two", "three", "four"]);
  expect(linesOf("unbreakable a\r\n\r\nb", 5, measure)).toEqual(["unbreakable", "a", "", "b"]);
});

test("what is drawn on the image, or on the mount over it, and not the scale", () => {
  const drawings = [
    { DocNum: 1, DrawType: "Line" },
    { DocNum: 2, DrawType: "Line" },
    { MountNum: 9, DrawType: "Text" },
    { DocNum: 1, DrawType: "ScaleValue" },
  ] as Parameters<typeof countDrawn>[0];
  expect([countDrawn(drawings), countDrawn(drawings, 1), countDrawn(drawings, 3)]).toEqual([3, 2, 1]);
});
