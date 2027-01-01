// SPDX-License-Identifier: AGPL-3.0-or-later
// Add Procs: what is read from a row, which codes are found, and to which rows a refusal belongs.
import { expect, test } from "vitest";
import { type AddRow, findCodes, picksOf, readRow, rowsRefused } from "./adding";
import { hasFeature } from "./can";
import type { Code } from "./lists";

const code = (CodeNum: number, TreatArea: string, more: Partial<Code> = {}) =>
  ({
    ...{ CodeNum, ProcCode: `EX00${CodeNum}`, Descript: "", LaymanTerm: "", AbbrDesc: "", TreatArea },
    ...more,
  }) as Code;
const row = (code: Code, teeth = "", place = "", more: Partial<AddRow> = {}): AddRow => ({
  ...{ key: 1, code, quick: null, teeth, place },
  ...more,
});
const read = (...given: Parameters<typeof row>) => readRow(row(...given), "universal");
const [surface, tooth, mouth, quad, arch, range, sextant] = [
  code(1, "Surf"),
  code(2, "Tooth"),
  code(3, "Mouth"),
  code(4, "Quad"),
  code(5, "Arch"),
  code(6, "ToothRange"),
  code(7, "Sextant"),
] as [Code, Code, Code, Code, Code, Code, Code];

test("a row becomes one pick with its teeth and surfaces, and one for each area that is named", () => {
  expect(read(surface, "4, 5", "do")).toMatchObject({
    picks: [{ CodeNum: 1, TeethSelected: ["4", "5"], Surfaces: "DO" }],
    count: 2,
    missing: null,
  });
  expect(read(surface, "19", "ol5").picks).toEqual([
    { CodeNum: 1, TeethSelected: ["19"], Surfaces: "OL", IsLingualClassV: true },
  ]);
  expect(read(tooth, "3-5")).toMatchObject({ count: 3, picks: [{ TeethSelected: ["3", "4", "5"] }] });
  expect(read(mouth)).toMatchObject({ count: 1, picks: [{ CodeNum: 3 }] });
  expect(read(quad, "", "ur, lr").picks).toEqual([
    { CodeNum: 4, Area: "UR" },
    { CodeNum: 4, Area: "LR" },
  ]);
  expect(read(arch, "", "upper").picks).toEqual([{ CodeNum: 5, Area: "U" }]);
  expect(read(sextant, "", "s2").picks).toEqual([{ CodeNum: 7, Area: "2" }]);
  expect(read(range, "3-5")).toMatchObject({ count: 1 });
  expect(read(surface, "3", "mod", { quick: 31 }).picks[0]).toMatchObject({ ProcButtonQuickNum: 31 });
});

test("what is missing, and what can't be read, is said and not sent", () => {
  expect(read(surface).missing).toBe("Tooth is missing");
  expect(read(surface, "4").missing).toBe("Surface is missing");
  expect(read(quad).missing).toBe("Quadrant is missing");
  expect(read(range).missing).toBe("Teeth are missing");
  expect(read(tooth, "99").faults.teeth).toContain("99 is no tooth");
  expect(read(surface, "4", "mm").faults.place).toContain("for example MOD");
  expect(read(quad, "", "ur, x").faults.place).toContain("UR, UL, LR or LL");
  for (const one of [read(surface), read(surface, "4"), read(tooth, "99"), read(quad, "", "x")])
    expect(one.picks).toEqual([]);
});

test("codes are found by code and by words, the one typed whole first", () => {
  const all = [
    code(12, "Mouth", { ProcCode: "EX0012", Descript: "Exam" }),
    code(1, "Surf", { Descript: "Sample filling" }),
    code(2, "Tooth", { Descript: "Large filling", LaymanTerm: "Cap" }),
    code(3, "Mouth", { ProcCode: "~GRP~", Descript: "Group note filling" }),
  ];
  const found = (typed: string) => findCodes(all, typed).map((one) => one.CodeNum);
  expect(found("ex001")).toEqual([1, 12]);
  expect(found("fil lar")).toEqual([2]);
  expect(found("filling")).toEqual([1, 2]);
  expect(found(" ")).toEqual([]);
});

test("a refusal belongs to the row whose pick it is about", () => {
  const rows = [
    [row(quad, "", "ur, ul", { key: 7 }), read(quad, "", "ur, ul")],
    [row(tooth, "3", "", { key: 9 }), read(tooth, "3")],
  ] as const;
  const { picks, of } = picksOf(rows);
  expect([picks.length, of]).toEqual([3, [7, 7, 9]]);
  const problem = { type: "", title: "No", status: 409, code: "x" };
  const Entries = [{ Pick: 0 }, { Pick: 1 }, { Pick: 2 }];
  const said = (more: object) => [...rowsRefused({ ...problem, ...more }, of)];
  expect(said({ Entries, Lacking: [{ Entry: 2, Kind: "Surfaces" }] })).toEqual([[9, "Surface is missing"]]);
  expect(said({ errors: [{ field: "Picks[1].Area", code: "invalid", message: "Not there." }] })).toEqual([
    [7, "Not there."],
  ]);
  expect(said({ Entries, Entry: 2, detail: "The code is hidden." })).toEqual([[9, "The code is hidden."]]);
  expect(said({})).toEqual([]);
});

test("a feature counts only at its own address", () => {
  const parts = [
    { Name: "patient" as const, Resources: [{ Path: "/treatplans", Since: "1.1", Features: ["SaveAsShown"] }] },
  ];
  expect(hasFeature(parts, "/treatplans", "SaveAsShown")).toBe(true);
  expect(hasFeature(parts, "/patients", "SaveAsShown")).toBe(false);
  expect(hasFeature([], "/treatplans", "SaveAsShown")).toBe(false);
});
