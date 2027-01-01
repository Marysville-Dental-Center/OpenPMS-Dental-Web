// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  facialY,
  isToothId,
  isUpper,
  permanentTeeth,
  placeOf,
  primaryOf,
  primaryTeeth,
  shapeOf,
  teethInDrawingOrder,
  toothLabel,
  widthOf,
  xOf,
} from "./teeth";

test("primary teeth stand where the premolars and front teeth will be", () => {
  expect(["4", "13", "20", "29"].map((tooth) => primaryOf(tooth as "4"))).toEqual(["A", "J", "K", "T"]);
  expect(primaryOf("3")).toBeNull();
  for (const tooth of primaryTeeth) expect(primaryOf(placeOf(tooth))).toBe(tooth);
  expect(teethInDrawingOrder).toHaveLength(52);
  expect(teethInDrawingOrder.slice(0, 7)).toEqual(["1", "2", "3", "4", "A", "5", "B"]);
});

test("the teeth stand side by side, and both sides are alike", () => {
  expect([xOf("8"), xOf("9"), xOf("7"), xOf("1")]).toEqual([-4.25, 4.25, -11.75, -59.75]);
  expect([xOf("24"), xOf("25"), xOf("17"), xOf("32")]).toEqual([2.5, -2.5, 57.5, -57.5]);
  for (const [left, right] of permanentTeeth.slice(1).map((tooth, i) => [permanentTeeth[i] ?? "1", tooth] as const)) {
    if (isUpper(left) !== isUpper(right)) continue;
    expect(Math.abs(xOf(right) - xOf(left))).toBeCloseTo((widthOf(left) + widthOf(right)) / 2);
  }
});

test("front teeth stand further out, but not primary ones", () => {
  expect([facialY("3"), facialY("6"), facialY("8"), facialY("24"), facialY("30")]).toEqual([29, 30, 31, -31, -29]);
  expect([facialY("E"), facialY("P")]).toEqual([29, -29]);
});

test("numbers of other countries", () => {
  const teeth = ["1", "8", "9", "16", "17", "24", "25", "32", "A", "E", "F", "J", "K", "O", "P", "T"] as const;
  const all = (numbering: "fdi" | "haderup" | "palmer") => teeth.map((tooth) => toothLabel(tooth, numbering)).join(" ");
  expect(all("fdi")).toBe("18 11 21 28 38 31 41 48 55 51 61 65 75 71 81 85");
  expect(all("haderup")).toBe("8+ 1+ +1 +8 -8 -1 1- 8- A E F J K O P T");
  expect(all("palmer")).toBe("8 1 1 8 8 1 1 8 E A A E E A A E");
});

test("the left side has the models of the right side, mirrored", () => {
  expect(shapeOf("16")).toEqual({ shape: "1", isMirrored: true });
  expect(shapeOf("17")).toEqual({ shape: "32", isMirrored: true });
  expect(shapeOf("23")).toEqual({ shape: "25", isMirrored: true });
  expect(shapeOf("26")).toEqual({ shape: "25", isMirrored: false });
  expect(shapeOf("N")).toEqual({ shape: "P", isMirrored: true });
  expect(shapeOf("Q")).toEqual({ shape: "P", isMirrored: false });
  expect(shapeOf("K")).toEqual({ shape: "T", isMirrored: true });
});

test("supernumerary teeth and other texts are no teeth of this chart", () => {
  expect(["1", "32", "A", "T"].every(isToothId)).toBe(true);
  expect(["0", "33", "51", "AS", "U", "a", ""].some(isToothId)).toBe(false);
});
