// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  autoNoteOf,
  boxNameOf,
  drawingOf,
  endsOf,
  type Field,
  fieldOf,
  laidOut,
  listOf,
  nameOf,
  pagesOf,
  paperOf,
  pointsOf,
  smaller,
  ticked,
  touched,
  withChosen,
} from "./paper";

const field = (key: string, more: Partial<Field>): Field =>
  fieldOf({ FieldType: "InputField", XPos: 0, YPos: 0, Width: 100, Height: 20, GrowthBehavior: "None", ...more }, key);
const letter = paperOf({ SheetType: "PatientForm", Width: 850, Height: 1100 });
const places = (fields: readonly Field[]) =>
  Object.fromEntries(fields.map(({ key, YPos, Height }) => [key, [YPos, Height]]));

test("a sheet has as many pages as its fields need, and a label always one", () => {
  const at = (YPos: number) => [field("a", { YPos })];
  expect([1080, 1081, 2040, 2041].map((y) => pagesOf(letter, at(y)))).toEqual([1, 2, 3, 3]);
  expect(endsOf(letter, 3)).toEqual([1040, 2040]);
  expect(pagesOf(paperOf({ SheetType: "Rx", Width: 425, Height: 550 }), at(900))).toBe(1);
  expect(paperOf({ Width: 850, Height: 1100, IsLandscape: true })).toMatchObject({ width: 1100, height: 850 });
});

test("a text that needs more room moves all below it, or only what is in its way", () => {
  const rest = [
    field("below", { YPos: 50 }),
    field("beside that", { YPos: 50, XPos: 300 }),
    field("elsewhere", { YPos: 90, XPos: 300 }),
    field("above", { YPos: 0, XPos: 300 }),
    field("drawn", { YPos: 60, FieldType: "Drawing" }),
  ];
  const laid = (GrowthBehavior: "DownGlobal" | "DownLocal" | "None", height: number) =>
    places(laidOut([field("text", { YPos: 10, GrowthBehavior }), ...rest], new Map([["text", height]]), letter));
  expect(laid("DownGlobal", 60)).toEqual({
    text: [10, 60],
    below: [90, 20],
    "beside that": [90, 20],
    elsewhere: [130, 20],
    above: [0, 20],
    drawn: [100, 20],
  });
  const local = laid("DownLocal", 60);
  expect(local).toMatchObject({ below: [90, 20], "beside that": [90, 20], above: [0, 20], drawn: [60, 20] });
  expect(laid("None", 60).below).toEqual([50, 20]);
  // Nothing shrinks.
  expect(laid("DownGlobal", 5).text).toEqual([10, 20]);
});

test("a box for a signature isn't cut by the end of a page", () => {
  const laid = laidOut(
    [
      field("box", { FieldType: "SigBox", YPos: 1000, Height: 79 }),
      field("date", { YPos: 1060 }),
      field("last", { YPos: 1200 }),
    ],
    new Map(),
    letter,
  );
  expect(places(laid)).toEqual({ box: [1041, 79], date: [1101, 20], last: [1241, 20] });
});

test("of check boxes that belong together one stays ticked", () => {
  const box = (key: string, more: Partial<Field>) => field(key, { FieldType: "CheckBox", FieldName: "misc", ...more });
  const all = [
    box("yes", { RadioButtonGroup: "Care", FieldValue: "X" }),
    box("no", { RadioButtonGroup: "Care" }),
    box("other", { RadioButtonGroup: "Smoke", FieldValue: "X" }),
    box("alone", { FieldValue: "X" }),
    box("sex1", { FieldName: "Gender", RadioButtonValue: "Male", FieldValue: "X" }),
    box("sex2", { FieldName: "Gender", RadioButtonValue: "Female" }),
  ];
  const on = (key: string) =>
    ticked(all, all.find((one) => one.key === key) as Field)
      .filter(({ FieldValue }) => FieldValue)
      .map(({ key: one }) => one);
  expect(on("no")).toEqual(["no", "other", "alone", "sex1"]);
  expect(on("sex2")).toEqual(["yes", "other", "alone", "sex2"]);
  expect(on("yes")).toEqual(["other", "alone", "sex1"]);
  expect(on("alone")).toEqual(["yes", "other", "sex1"]);
});

test("a list keeps its choices beside what is chosen", () => {
  expect(listOf("Text;Phone|Text")).toEqual({ chosen: "Text", choices: ["Phone", "Text"] });
  expect(listOf("Phone|Text")).toEqual({ chosen: "", choices: ["Phone", "Text"] });
  expect([withChosen("Text;Phone|Text", "Phone"), withChosen("Phone|Text", "Text")]).toEqual([
    "Phone;Phone|Text",
    "Text;Phone|Text",
  ]);
});

test("a drawing is its points, and the eraser finds it by one of them", () => {
  const drawn = drawingOf(
    [
      [10, 10],
      [20, 30],
    ],
    "d",
  );
  expect(drawn.FieldValue).toBe("10,10;20,30");
  expect(pointsOf("10,10;x;20,30;1,2,3")).toEqual([
    [10, 10],
    [20, 30],
  ]);
  expect(touched([drawn], [24, 34])?.key).toBe("d");
  expect(touched([drawn], [40, 40])).toBeUndefined();
});

test("smaller letters, and the number of an auto note", () => {
  const sizes = smaller([
    field("a", { FontSize: 10 }),
    field("b", { FontSize: 2.25 }),
    field("c", { FieldType: "Line" }),
  ]);
  expect(sizes.map(({ FontSize }) => FontSize)).toEqual([9.5, 2, undefined]);
  expect(["AutoNoteNum:12", "AutoNoteNum:0", " AutoNoteNum:12", "12"].map(autoNoteOf)).toEqual([12, null, null, null]);
});

test("each field has a name for those who hear the page", () => {
  const words = (key: string, XPos: number, YPos: number, FieldValue: string) =>
    field(key, { FieldType: "StaticText", XPos, YPos, FieldValue });
  const box = field("box", { FieldType: "SigBox", XPos: 0, YPos: 100, Width: 362, Height: 79 });
  const all = [words("1", 0, 0, "Physician"), words("2", 220, 0, "Yes"), words("3", 0, 78, "Parent"), box];
  const typed = field("t", { XPos: 110, FieldName: "misc" });
  expect(nameOf(typed, all)).toBe("Physician");
  expect(nameOf({ ...typed, ReportableName: "Doctor" }, all)).toBe("Doctor");
  expect(nameOf(field("c", { FieldType: "CheckBox", XPos: 200, RadioButtonGroup: "Care" }), all)).toBe("Care: Yes");
  expect(nameOf(field("n", { YPos: 400, FieldName: "City" }), all)).toBe("City");
  expect([boxNameOf(box, all), boxNameOf({ ...box, YPos: 500 }, all)]).toEqual(["Parent", "Signature"]);
});
