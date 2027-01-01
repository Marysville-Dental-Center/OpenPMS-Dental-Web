// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { ScanSource } from "../../../api/scans";
import { fitting, leaveOut, move, toFile, turn, whyNot, withNew } from "./pages";

test("new pages come behind those that are in order already", () => {
  const two = move(withNew([], 2), 2, -1);
  expect(withNew(two, 3).map(({ number }) => number)).toEqual([2, 1, 3]);
  expect(withNew(two, 1)).toBe(two);
});

test("turned, moved and left out", () => {
  let pages = withNew([], 3);
  pages = turn(turn(pages, 3), 3);
  pages = leaveOut(move(pages, 3, -1), 1);
  expect(toFile(pages)).toEqual([
    { Number: 3, Turned: 180 },
    { Number: 2, Turned: 0 },
  ]);
  expect(move(pages, 2, 1)).toBe(pages);
  expect(toFile([1, 2, 3, 4].reduce((now) => turn(now, 2), pages))).toEqual(toFile(pages));
});

test("only a document has several pages", () => {
  expect(whyNot("Document", 7)).toBeUndefined();
  expect(whyNot("Radiograph", 1)).toBeUndefined();
  expect(whyNot("Photo", 2)).toMatch(/^A photo is one page/);
  expect(whyNot("Document", 0)).toBe("Every page is left out.");
});

const sources: ScanSource[] = [
  { Source: "Glass", IsBothSides: false, Colors: [{ Color: "Color", Resolutions: [300, 600] }] },
  { Source: "Feeder", IsBothSides: false, Colors: [{ Color: "Gray", Resolutions: [100, 300] }] },
];
test("what the scanner can do, as close as it comes to what was wanted", () => {
  expect(fitting(sources)).toEqual({ source: 1, color: "Gray", resolution: 100 });
  expect(fitting(sources, { source: 0, resolution: 400 })).toEqual({ source: 0, color: "Color", resolution: 300 });
  expect(fitting(sources, { source: 7, color: "Gray", resolution: 300 })?.source).toBe(1);
  expect(fitting([])).toBeUndefined();
});
