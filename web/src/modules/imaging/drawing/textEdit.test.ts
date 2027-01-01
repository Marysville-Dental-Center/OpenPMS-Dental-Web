// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { CLEAR, type Drawing, type Sheet } from "../changes/drawings";
import { against, begun, draftOf, faultsOf, isTyped, opened, placedAt, sized } from "./textEdit";

const size = { width: 400, height: 300 };
const sheet: Sheet = { on: { DocNum: 7 }, size, color: -1, ground: CLEAR };
const stored = {
  ImageDrawNum: 5,
  DrawType: "Text",
  DrawText: "20,30;Watch; this",
  FontSize: 12,
  ColorDraw: -1,
  ColorBack: CLEAR,
} as Drawing;

test("a new text looks 8 points large at each zoom, and its two sizes go together", () => {
  const edit = begun({ x: 20.7, y: 30.2 }, 0.5, sheet);
  expect(edit).toMatchObject({ x: "20", y: "30", actual: "16", apparent: "8" });
  expect(sized(edit, "apparent", "10")).toMatchObject({ actual: "20", apparent: "10" });
  expect(sized(edit, "actual", "5")).toMatchObject({ actual: "5", apparent: "2.5" });
  // What is no size yet leaves the other one.
  expect(sized(edit, "actual", "")).toMatchObject({ actual: "", apparent: "8" });
  // Small or large as the picture is shown, it stays one that is drawn.
  expect([begun({ x: 0, y: 0 }, 16, sheet).actual, begun({ x: 0, y: 0 }, 0.02, sheet).actual]).toEqual(["1", "100"]);
});

test("what is saved of a text, and why it isn't", () => {
  const edit = begun({ x: 20, y: 30 }, 1, sheet);
  expect(isTyped(edit)).toBe(false);
  expect(faultsOf(edit, size)).toEqual({ text: "Text is required." });
  expect(faultsOf({ ...edit, text: "x".repeat(250) }, size)).toEqual({ text: "This text is too long." });
  expect(faultsOf({ ...edit, text: "x", x: "401", y: "1.5", actual: "0" }, size)).toEqual({
    x: "A whole number from 0 to 400.",
    y: "A whole number from 0 to 300.",
    actual: "A number from 1 to 100.",
  });
  expect(draftOf({ ...edit, text: "Watch" }, sheet)).toEqual({
    add: { DocNum: 7, DrawType: "Text", DrawText: "20,30;Watch", FontSize: 8, ColorDraw: -1, ColorBack: CLEAR },
  });
});

test("of a stored text only what is different is saved", () => {
  const edit = opened(stored, 1);
  expect(edit).toMatchObject({ text: "Watch; this", x: "20", y: "30", actual: "12" });
  expect([draftOf(edit, sheet), isTyped(edit)]).toEqual([null, false]);
  expect(draftOf(placedAt(edit, { x: 500, y: -3 }, size), sheet)).toEqual({
    change: stored,
    to: { DrawText: "400,0;Watch; this" },
  });
  expect(draftOf({ ...edit, color: -5 }, sheet)).toEqual({ change: stored, to: { ColorDraw: -5 } });
  // The words and the size of a finding are the image analysis's own.
  const finding = { ...stored, DrawText: "1,1;", Finding: { Service: "Pearl", Layer: 11 } } as Drawing;
  expect(faultsOf(opened(finding, 1), size)).toEqual({});
});

test("what a colleague has changed meanwhile stays, unless it is the same", () => {
  const edit = { ...opened(stored, 1), color: -5 };
  const theirs = { ...stored, DrawText: "20,30;Look at this" } as Drawing;
  const { edit: now, isClash } = against(edit, theirs);
  expect([now.text, now.color, isClash]).toEqual(["Look at this", -5, false]);
  expect(draftOf(now, sheet)).toEqual({ change: theirs, to: { ColorDraw: -5 } });
  const both = against({ ...opened(stored, 1), text: "Mine" }, theirs);
  expect([both.edit.text, both.isClash]).toEqual(["Mine", true]);
});
