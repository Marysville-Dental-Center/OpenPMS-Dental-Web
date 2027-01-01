// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  autoNoteOf,
  boxNameOf,
  drawingOf,
  endsOf,
  type Field,
  fieldOf,
  type Laid,
  laidOut,
  listOf,
  nameOf,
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

const noTables: ReadonlyMap<string, number> = new Map();
const words = "Some words that go over more lines than one in a field of this width, and more of them.";

test("a sheet has as many pages as its fields need, and a label always one", () => {
  const pages = (YPos: number, paper = letter) => laidOut([field("a", { YPos })], noTables, paper).pages;
  expect([1080, 1081, 2020, 2021].map((y) => pages(y))).toEqual([1, 2, 2, 3]);
  expect(endsOf(letter, 3)).toEqual([1040, 2040]);
  expect(pages(900, paperOf({ SheetType: "Rx", Width: 425, Height: 550 }))).toBe(1);
  expect(paperOf({ Width: 850, Height: 1100, IsLandscape: true })).toMatchObject({ width: 1100, height: 850 });
});

test("a text that needs more room moves all below it, or only what is in its way, as far as on the paper", () => {
  const rest = [
    field("below", { YPos: 50 }),
    field("beside that", { YPos: 50, XPos: 300 }),
    field("elsewhere", { YPos: 190, XPos: 300 }),
    field("above", { YPos: 0, XPos: 300 }),
  ];
  const laid = (GrowthBehavior: "DownGlobal" | "DownLocal" | "None", FieldValue = words) =>
    places(laidOut([field("text", { YPos: 10, GrowthBehavior, FieldValue }), ...rest], noTables, letter).fields);
  const all = laid("DownGlobal");
  const by = (all.below?.[0] ?? 0) - 50;
  expect(by).toBeGreaterThan(60);
  expect(all).toMatchObject({ "beside that": [50 + by, 20], elsewhere: [190 + by, 20], above: [0, 20] });
  // What is below makes room for the text as it is printed, a little more than was measured.
  expect(by).toBe(Math.ceil((all.text?.[1] ?? 0) * 1.04) - 20);
  expect(laid("DownLocal")).toMatchObject({ below: [50 + by, 20], "beside that": [50 + by, 20], above: [0, 20] });
  expect(laid("None").below).toEqual([50, 20]);
  // Nothing shrinks.
  expect(laid("DownGlobal", "one").text).toEqual([10, 20]);
});

test("the lines of a text are those of the paper, in the letters of the paper, and a text over two pages is one", () => {
  const of = (more: Partial<Field>) =>
    laidOut([field("text", { FieldValue: words, FontName: "Arial", FontSize: 10, ...more })], noTables, letter);
  const { written } = of({}).fields[0] as Laid;
  expect(written?.pieces.length).toBeGreaterThan(4);
  // No letter of it gets lost, also where its place is too low.
  expect(written?.pieces.map(({ text }) => text.trim()).join(" ")).toBe(words);
  expect(written).toMatchObject({ family: "Liberation Sans" });
  expect(written?.size).toBeCloseTo((10 * 100) / 72);
  const [first, second] = written?.pieces ?? [];
  expect((second?.baseline ?? 0) - (first?.baseline ?? 0)).toBeCloseTo((written?.pitch ?? 0) * (written?.size ?? 0));
  const long = `${words} ${words}`;
  const over = of({ YPos: 1000, GrowthBehavior: "DownGlobal", FieldValue: long });
  expect(over).toMatchObject({ pages: 2, fields: [{ YPos: 1000 }] });
  const lines = over.fields[0]?.written?.pieces ?? [];
  expect(lines.map(({ text }) => text.trim()).join(" ")).toBe(long);
  expect(lines.map(({ baseline }) => baseline)).toEqual(
    lines.map(({ baseline }) => baseline).toSorted((a, b) => a - b),
  );
  // The line that the end of the page would cut stands below it.
  expect(lines.some(({ baseline }) => baseline > 1040 && baseline < 1060)).toBe(true);
  // A font that no paper can be drawn with is measured as Arial, and a field without one has that of its sheet.
  expect(of({ FontName: "Made-up Font" }).fields[0]?.written).toEqual(written);
  const own = paperOf({ Width: 850, Height: 1100, FontName: "Courier New", FontSize: 12 });
  expect(laidOut([field("a", { FieldValue: "a" })], noTables, own).fields[0]?.written?.family).toBe("Liberation Mono");
});

test("a table is as high as it stands on the page, and moves what is below", () => {
  const table = field("table", { FieldType: "Grid", GrowthBehavior: "DownGlobal", Height: 31 });
  const laid = laidOut([table, field("below", { YPos: 40 })], new Map([["table", 131]]), letter).fields;
  expect(places(laid)).toEqual({ table: [0, 131], below: [146, 20] });
  expect(places(laidOut([table], noTables, letter).fields)).toEqual({ table: [0, 31] });
});

test("a box for a signature isn't cut by the end of a page", () => {
  const laid = laidOut(
    [
      field("box", { FieldType: "SigBox", YPos: 1000, Height: 79 }),
      field("date", { YPos: 1060 }),
      field("last", { YPos: 1200 }),
    ],
    noTables,
    letter,
  );
  expect(places(laid.fields)).toEqual({ box: [1041, 79], date: [1101, 20], last: [1241, 20] });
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

test("what is prescribed gets smaller letters where it has no room, as on paper; on another sheet it keeps them", () => {
  const sig = field("sig", {
    FieldType: "OutputText",
    FieldName: "Sig",
    FieldValue: `${words} ${words}`,
    FontName: "Arial",
    FontSize: 11,
    Width: 300,
    Height: 60,
  });
  const size = (SheetType: "Rx" | "PatientForm") =>
    laidOut([sig], noTables, paperOf({ SheetType, Width: 550, Height: 425 })).fields[0]?.written?.size ?? 0;
  expect(size("PatientForm")).toBeCloseTo((11 * 100) / 72);
  expect(size("Rx")).toBeLessThan(size("PatientForm"));
  expect(size("Rx")).toBeGreaterThanOrEqual((8 * 100) / 72 - 1e-6);
});
