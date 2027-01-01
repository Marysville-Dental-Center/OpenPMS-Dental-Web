// SPDX-License-Identifier: AGPL-3.0-or-later
// Letters to many: what is kept is what was printed, one that fails holds up no other one, and a lost answer makes none twice.
import { expect, test } from "vitest";
import { emptyIn, inParts, type Sheet, storedOf, whyNotPrinted } from "./many";
import { bottomOf } from "./measure";

const widthOf = (text: string, { size }: { size: number }) => (text.length * size * 100) / 72 / 2;
const sheet = (Fields: object[], more = {}): Sheet =>
  ({ Sheet: { Width: 850, Height: 1100, FontSize: 10, ...more }, Fields, Grids: [] }) as unknown as Sheet;
const text = (FieldValue: string, more = {}) => ({
  FieldType: "StaticText",
  FieldValue,
  XPos: 50,
  YPos: 50,
  Width: 700,
  Height: 20,
  GrowthBehavior: "DownGlobal",
  ...more,
});

test("what has nothing for this patient, and a word in brackets that nobody knew", () => {
  const one = sheet([
    text("Dear [nickname], welcome"),
    text("", { FieldType: "OutputText", FieldName: "patient.recallDue" }),
    text("x", { FieldType: "OutputText", FieldName: "patient.address" }),
    text(",  ", { FieldType: "OutputText", FieldName: "patient.cityStateZip" }),
  ]);
  expect(emptyIn(one)).toEqual(["[nickname]", "recall due", "city state zip"]);
});

test("a letter that needs a second page isn't printed, as it would be cut off", () => {
  expect(whyNotPrinted(sheet([text("short")]), widthOf)).toBeUndefined();
  expect(whyNotPrinted(sheet([text("one line\n".repeat(90))]), widthOf)).toMatch(/more than one page/);
  expect(whyNotPrinted(sheet([{ FieldType: "SigBox" }]), widthOf)).toMatch(/signature box/);
  // A long text wraps in its place, and pushes down what is below.
  const long = sheet([text("words ".repeat(300)), text("below", { YPos: 80 })]);
  expect(bottomOf(long, widthOf)).toBeGreaterThan(
    bottomOf(sheet([text("words"), text("below", { YPos: 80 })]), widthOf),
  );
});

test("what is kept is the sheet that was printed, without numbers", () => {
  const one = sheet([text("Dear Ines", { SheetFieldNum: 0, SheetNum: 0 })], {
    PatNum: 912,
    SheetNum: 0,
    Description: "Recall",
  });
  const { Sheets } = storedOf(one);
  expect(Sheets).toHaveLength(1);
  expect(Sheets[0]?.Sheet).toEqual({ Width: 850, Height: 1100, FontSize: 10, PatNum: 912, Description: "Recall" });
  expect(Sheets[0]?.Fields[0]).toMatchObject({ FieldValue: "Dear Ines" });
  expect(Sheets[0]?.Fields[0]).not.toHaveProperty("SheetFieldNum");
});

test("they are asked for in parts", () => {
  expect(inParts([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  expect(inParts([], 2)).toEqual([]);
});
