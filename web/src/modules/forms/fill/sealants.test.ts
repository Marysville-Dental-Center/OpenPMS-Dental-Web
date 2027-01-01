// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { type Field, fieldOf, nameOf } from "./paper";
import { chartOf, nameOfTicked, tickedSince, withMark } from "./sealants";

/** As the built-in layout has it: nothing is marked. */
const empty = "0;d,m,ling;d,m,ling;,,;,,;,,;,,;m,d,ling;m,d,ling;m,d,buc;m,d,buc;,,;,,;,,;,,;d,m,buc;d,m,buc";
const primary = `1;${Array.from({ length: 20 }, () => ",,").join(";")}`;
const named = (value: string) =>
  chartOf(value).teeth.map(({ name, places }) => `${name}${places.map((one) => one.surface).join("")}`);

test("the chart has the back teeth with three places each, and those before them with one", () => {
  expect(named(empty).join(" ")).toBe("2DML 3DML 4O 5O 12O 13O 14MDL 15MDL 18MDB 19MDB 20O 21O 28O 29O 30DMB 31DMB");
  expect(chartOf(empty).marked.flat().join("")).toBe("");
  expect(named(primary).join("")).toBe("AOBOCODOEOFOGOHOIOJOKOLOMONOOOPOQOROSOTO");
});

test("a mark stands at its place, and nothing puts the faint word back", () => {
  const one = withMark(empty, 1, 0, "S");
  expect(one.split(";").slice(1, 4)).toEqual(["d,m,ling", "S,m,ling", ",,"]);
  const two = withMark(one, 2, 0, "C");
  expect(two.split(";")[3]).toBe(",,C");
  expect(chartOf(two).marked.slice(0, 3)).toEqual([["", "", ""], ["S", "", ""], ["C"]]);
  expect(withMark(withMark(two, 2, 0, ""), 1, 0, "")).toBe(empty);
  // An old text that stops too early is read, and written whole.
  expect(chartOf("0;S,m,ling").marked[0]).toEqual(["S", "", ""]);
  expect(withMark("0", 0, 1, "S").split(";")).toHaveLength(17);
});

const chart = (FieldName: string, FieldValue: string): Field =>
  fieldOf({ FieldType: "ScreenChart", FieldName, FieldValue }, FieldName);
const box = (FieldName: string, FieldValue: string): Field =>
  fieldOf({ FieldType: "CheckBox", FieldName, FieldValue }, FieldName);
const found = (before: readonly Field[], now: readonly Field[]) =>
  tickedSince(before, now).map((one) => `${one.ProcStatus} ${nameOfTicked(one)}`);

test("a needed sealant is planned, a placed one is done, and what was there already isn't entered again", () => {
  const needed = withMark(withMark(withMark(empty, 1, 0, "S"), 1, 1, "S"), 3, 0, "S");
  const placed = withMark(empty, 14, 2, "S");
  const before = [chart("ChartSealantTreatment", empty), chart("ChartSealantComplete", empty)];
  const now = [chart("ChartSealantTreatment", needed), chart("ChartSealantComplete", placed)];
  expect(found(before, now)).toEqual(["TP D1351 #3 MD", "TP D1351 #5 O", "C D1351 #30 B"]);
  expect(found(now, now)).toEqual([]);
  // Another mark changes nothing, also one with an S in its letters.
  expect(found(now, [chart("ChartSealantTreatment", withMark(needed, 0, 0, "PS")), now[1] as Field])).toEqual([]);
  // One place less: the tooth has other surfaces now.
  expect(found(now, [chart("ChartSealantTreatment", withMark(needed, 1, 0, "")), now[1] as Field])).toEqual([
    "TP D1351 #3 M",
  ]);
  expect(found(now, [chart("ChartSealantTreatment", withMark(needed, 3, 0, "PS")), now[1] as Field])).toEqual([]);
});

test("primary teeth get no sealant", () => {
  const marked = withMark(primary, 0, 0, "S");
  expect(found([chart("ChartSealantTreatment", primary)], [chart("ChartSealantTreatment", marked)])).toEqual([]);
});

test("a box for a procedure enters it when it is ticked here, and only then", () => {
  const names = ["AssessmentProc", "FluorideProc", "Proc:EX101", "CariesExperience", "Proc:"];
  const before = names.map((name) => box(name, ""));
  const now = names.map((name) => box(name, "X"));
  expect(found(before, now)).toEqual(["C D0191", "C D1206", "C EX101"]);
  expect(found(now, now)).toEqual([]);
  expect(found(now, before)).toEqual([]);
  expect(found([], now)).toEqual([]);
});

test("the two boxes of the built-in sheet are called by what they enter, and not by the words of the next one", () => {
  const at = (FieldType: string, FieldName: string, XPos: number, FieldValue = "") =>
    ({ FieldType, FieldName, FieldValue, XPos, YPos: 338, Width: 85, Height: 18 }) as Field;
  const box = at("CheckBox", "AssessmentProc", 171);
  expect(
    nameOf(box, [at("StaticText", "", 60, "Assessment Proc:"), box, at("StaticText", "", 200, "Fluoride Proc:")]),
  ).toBe("Assessment Proc");
});
