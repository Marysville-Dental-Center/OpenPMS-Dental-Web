// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { changed, imageInfo, imageSaves, isClear, isLater, storedWhen, toArgb, whenWords } from "./info";

const stored = imageInfo({
  DocCategory: 102,
  DateCreated: "2026-06-18T10:42:07-07:00",
  ProvNum: 21,
  Description: "Tooth 14",
  ImgType: "Radiograph",
  ToothNumbers: "14",
});
const timeAt = (day: string, minutes: number) =>
  `${day}T${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}:00-08:00`;

test("only what is different goes along", () => {
  expect(changed(stored, { Description: "Tooth 14", ProvNum: null })).toEqual({ ProvNum: null });
  expect(imageSaves(stored, { Description: "Tooth 14" }, false)).toEqual([]);
  expect(imageSaves(stored, { Description: "Tooth 15", ToothNumbers: "15" }, false)).toEqual([
    { Description: "Tooth 15", ToothNumbers: "15", Reason: "ItemInfo" },
  ]);
});

test("teeth alone are a save of their own, and so they are when the slot gets them", () => {
  expect(imageSaves(stored, { ToothNumbers: "15" }, false)).toEqual([{ ToothNumbers: "15", Reason: "Teeth" }]);
  expect(imageSaves(stored, {}, true)).toEqual([{ ToothNumbers: "14", Reason: "Teeth", SlotTeethToo: true }]);
  expect(imageSaves(stored, { ToothNumbers: "", ProvNum: 3 }, true)).toEqual([
    { ProvNum: 3, Reason: "ItemInfo" },
    { ToothNumbers: "", Reason: "Teeth", SlotTeethToo: true },
  ]);
});

test("the seconds stay as long as the minute does", () => {
  const at = stored.DateCreated;
  expect(storedWhen({ day: "2026-06-18", minutes: 642 }, at, timeAt)).toBe(at);
  expect(storedWhen({ day: "2026-12-18", minutes: 642 }, at, timeAt)).toBe("2026-12-18T10:42:07-08:00");
  expect(storedWhen({ day: "2026-06-18", minutes: 643 }, at, timeAt)).toBe("2026-06-18T10:43:00-08:00");
  expect(storedWhen({ day: null, minutes: 643 }, at, timeAt)).toBeNull();
  expect(whenWords(at)).toMatch(/^06\/18\/2026 10:42/);
});

test("later is later as a moment, whatever the offset says", () => {
  expect(isLater("2026-06-18T10:42:07-08:00", stored.DateCreated)).toBe(true);
  expect(isLater("2026-06-18T09:42:07-08:00", stored.DateCreated)).toBe(false);
  expect(isLater("2020-01-01T00:00:00Z", null)).toBe(true);
});

test("a color is the whole number that the API has", () => {
  expect(toArgb("#000000")).toBe(-16777216);
  expect(toArgb("#ffffff")).toBe(-1);
  expect([0, 0xffffff, -1].map(isClear)).toEqual([true, true, false]);
});
