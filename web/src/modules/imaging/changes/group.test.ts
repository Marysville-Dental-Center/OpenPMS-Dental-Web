// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Schemas } from "../../../api/types";
import { categoryFor, columnsFor, dateFor, dayFor, gridOf, isByTeeth, moved, orderOf, turned } from "./group";

const image = (DocNum: number, ToothNumbers: string, day: string, DocCategory = 102) =>
  ({
    Document: { DocNum, ToothNumbers, DateCreated: `${day}T10:00:00-07:00`, DocCategory },
  }) as Schemas["DocumentShown"];
const images = [image(1, "14,15", "2026-03-03"), image(2, "", "2026-01-01"), image(3, "3", "2026-02-02")];
const slots = ["2-4", "", "13-15", "28"].map((ToothNumbers) => ({ ToothNumbers, Width: 1, Height: 1 }));

test("by teeth each goes where its first tooth is, and the others fill up from the oldest on", () => {
  expect(isByTeeth(images, slots)).toBe(true);
  expect(isByTeeth([image(2, "", "2026-01-01")], slots)).toBe(false);
  expect(isByTeeth(images, [{ ToothNumbers: "" }])).toBe(false);
  expect(orderOf(images, slots, "teeth")).toEqual([3, 2, 1, null]);
  expect(orderOf(images, slots, "date")).toEqual([2, 3, 1, null]);
  // More images than slots: the last ones stand beside the mount.
  expect(orderOf(images, slots.slice(0, 1), "teeth")).toEqual([3, 2, 1]);
});

test("moved by hand two change places, and beside the mount there are no gaps", () => {
  expect(moved([3, 2, 1, null], 0, 1, 4)).toEqual([2, 3, 1, null]);
  expect(moved([3, 2, 1, null], 2, 3, 4)).toEqual([3, 2, null, 1]);
  // Further than the last slot, and back from there.
  expect(moved([3, 2], 1, 2, 2)).toEqual([3, null, 2]);
  expect(moved([3, null, 2], 2, 1, 2)).toEqual([3, 2]);
});

test("the slots of a grid are as large as the largest image after its turn, and at most 2000", () => {
  expect([1, 2, 4, 5, 6, 10].map(columnsFor)).toEqual([1, 2, 2, 3, 3, 4]);
  expect(turned({ width: 900, height: 700 }, -90)).toEqual({ width: 700, height: 900 });
  expect(turned({ width: 900, height: 700 }, 180)).toEqual({ width: 900, height: 700 });
  const { mount, slots: made } = gridOf(
    [
      { width: 4000, height: 1000 },
      { width: 900, height: 3000 },
      { width: 1, height: 1 },
    ],
    2,
  );
  expect(mount).toEqual({ width: 4000, height: 3000 });
  expect(made.map(({ Xpos, Ypos, Width, Height }) => [Xpos, Ypos, Width, Height])).toEqual([
    [0, 0, 2000, 1500],
    [2000, 0, 2000, 1500],
    [0, 1500, 2000, 1500],
  ]);
});

test("category and date are those of the images", () => {
  expect(categoryFor(images, 103, [101, 102, 103])).toBe(102);
  expect(categoryFor([...images, image(4, "", "2026-01-01", 101)], 103, [101, 102, 103])).toBe(103);
  expect(categoryFor([...images, image(4, "", "2026-01-01", 101)], null, [101, 102])).toBe(101);
  // Theirs is hidden since.
  expect(categoryFor(images, 102, [101, 103])).toBe(101);
  expect(dateFor(images)).toBe("2026-01-01T10:00:00-07:00");
  const undated = { ...image(4, "", "", 101), Document: { DocNum: 4, DateCreated: null } };
  expect(dayFor([undated, ...images], "2027-01-05")).toBe("2026-01-01");
  expect(dayFor([undated], "2027-01-05")).toBe("2027-01-05");
});
