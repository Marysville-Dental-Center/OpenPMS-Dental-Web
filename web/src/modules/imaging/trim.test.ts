// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { playEnd, playStart, timeWords, trimWords } from "./trim";

test("the part that plays, also when a point lies behind the end of the video", () => {
  expect([playStart(0, 9000), playStart(2000, 9000), playStart(9000, 9000), playStart(2000, 0)]).toEqual([
    0, 2000, 0, 2000,
  ]);
  expect([playEnd(0, 9000), playEnd(5000, 9000), playEnd(12_000, 9000), playEnd(5000, 0)]).toEqual([
    9000, 5000, 9000, 5000,
  ]);
  expect(trimWords(0, 0, 9000)).toBe("");
  expect(trimWords(5000, 0, 31_400)).toBe("0:05 to 0:31");
});

test("times as the Windows app writes them", () => {
  expect([0, 17_999, 61_000, 3_725_000].map(timeWords)).toEqual(["0:00", "0:17", "1:01", "1:02:05"]);
});
