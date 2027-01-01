// SPDX-License-Identifier: AGPL-3.0-or-later
// What the line says and sends. How it is read, and what is asked before entering: app/picking.
import { expect, test } from "vitest";
import { catalogOf } from "../../../app/picking/names";
import { codes, makeLists } from "../testing";
import { afterEntering, commonOf, forNextPatient, nothingChosen, understand } from "./picks";

const lists = makeLists({
  ProcButtons: [
    { ProcButtonNum: 21, Description: "Build-up and crown", Category: 431, ItemOrder: 0, IsMultiVisit: true },
    { ProcButtonNum: 22, Description: "Hidden away", Category: 432, ItemOrder: 1, IsMultiVisit: false },
  ],
  Defs: [
    { DefNum: 431, Category: "ProcButtonCats", ItemName: "Crowns", ItemOrder: 0, IsHidden: false },
    { DefNum: 432, Category: "ProcButtonCats", ItemName: "Old ones", ItemOrder: 1, IsHidden: true },
    { DefNum: 441, Category: "ProcCodeCats", ItemName: "Never used", ItemOrder: 0, IsHidden: true },
  ],
  ProcedureCodes: [
    { CodeNum: 1, ProcCode: "EX001", Descript: "Sample filling", LaymanTerm: "", AbbrDesc: "Fil", TreatArea: "Surf" },
    { CodeNum: 2, ProcCode: "EX002", Descript: "Sample crown", LaymanTerm: "", AbbrDesc: "Cr", TreatArea: "Tooth" },
    { CodeNum: 3, ProcCode: "EX005", Descript: "Sample filling, back", LaymanTerm: "", AbbrDesc: "FilB" },
    { CodeNum: 4, ProcCode: "EX090", Descript: "Gone filling", LaymanTerm: "", AbbrDesc: "Gone", ProcCat: 441 },
    { CodeNum: codes.group, ProcCode: "~GRP~", Descript: "Group Note", LaymanTerm: "", AbbrDesc: "" },
  ],
});
const catalog = catalogOf(lists, [
  { ProcButtonQuickNum: 32, Description: "Watch", CodeValue: "EX002", YPos: 1, ItemOrder: 0 },
  { ProcButtonQuickNum: 31, Description: "Crowns", CodeValue: "EX002", YPos: 0, ItemOrder: 1 },
  { ProcButtonQuickNum: 30, Description: "Findings", IsLabel: true, YPos: 0, ItemOrder: 0 },
]);
const look = (text: string, more: Partial<Parameters<typeof understand>[1]> = {}) =>
  understand(text, { catalog, numbering: "universal", selected: [], chosen: nothingChosen, ...more });

test("the line says what it means while one types, and sends one pick for each place", () => {
  const line = look("11 b, 12, 13 mo fil");
  expect(line.words).toBe("Tooth 11, B; Tooth 12; Tooth 13, MO: Sample filling, TreatPlan");
  expect(line.teeth).toEqual(["11", "12", "13"]);
  expect(line.picks).toEqual([
    { CodeNum: 1, TeethSelected: ["11"], Surfaces: "B" },
    { CodeNum: 1, TeethSelected: ["12"] },
    { CodeNum: 1, TeethSelected: ["13"], Surfaces: "MO" },
  ]);
  expect(look("3, 4, 5 cr").picks).toEqual([{ CodeNum: 2, TeethSelected: ["3", "4", "5"] }]);
  expect(look("c 3 l5 fil").picks).toEqual([
    { CodeNum: 1, TeethSelected: ["3"], Surfaces: "L", IsLingualClassV: true },
  ]);
  expect(look("c 3 l5 fil")).toMatchObject({ status: "C", words: "Tooth 3, L5: Sample filling, Complete" });
});

test("without a typed tooth it is for the selected ones, with the surfaces that are pressed", () => {
  const chosen = { ...nothingChosen, surfaces: new Set(["OI", "D"] as const) };
  expect(look("fil", { selected: ["12"], chosen }).picks).toEqual([
    { CodeNum: 1, TeethSelected: ["12"], Surfaces: "OD" },
  ]);
  expect(look("mo fil", { selected: ["12"], chosen }).picks).toEqual([
    { CodeNum: 1, TeethSelected: ["12"], Surfaces: "MO" },
  ]);
  // Typed teeth have the surfaces that are typed, and no others.
  expect(look("13 fil", { selected: ["12"], chosen }).picks).toEqual([{ CodeNum: 1, TeethSelected: ["13"] }]);
});

test("letters of surfaces at the end are a name where there is one", () => {
  expect(look("13 fil").words).toBe("Tooth 13: Sample filling, TreatPlan");
  expect(look("8 fil fil").picks).toEqual([{ CodeNum: 1, TeethSelected: ["8"], Surfaces: "FIL" }]);
  expect(look("fil back", { selected: ["3"] }).picks).toEqual([{ CodeNum: 3, TeethSelected: ["3"] }]);
});

test("nothing is sent while something is open", () => {
  for (const [text, words] of [
    ["", "Type a tooth and what is planned"],
    ["12 do", "Tooth 12, DO: what is done there?"],
    ["12 xyz", 'Nothing is called "xyz".'],
    ["12 sample", "Several fit. Choose one."],
    ["ur build", "A button takes teeth and no area."],
  ] as const)
    expect(look(text)).toMatchObject({ words, picks: [], isReady: false });
  const several = look("12 sample");
  expect(several.choices).toHaveLength(3);
  expect(look("12 sample", { chosenChoice: several.choices[1] ?? null }).picks).toEqual([
    { CodeNum: 2, TeethSelected: ["12"] },
  ]);
  // It was chosen for another text.
  expect(look("12 build", { chosenChoice: several.choices[1] ?? null }).picks).toEqual([
    { ProcButtonNum: 21, TeethSelected: ["12"] },
  ]);
});

test("the day, the status and what belongs to it go once for all", () => {
  const chosen = { ...nothingChosen, day: "2027-01-05", diagnosis: 411, priority: 401 };
  expect(commonOf(chosen)).toEqual({ ProcStatus: "TP", DateTP: "2027-01-05", Priority: 401, Dx: 411, Prognosis: null });
  expect(commonOf(nothingChosen, "EO")).toEqual({ ProcStatus: "EO", Priority: null, Dx: null, Prognosis: null });
  const used = { ...chosen, status: "C" as const, surfaces: new Set(["M"] as const) };
  expect(afterEntering(used)).toEqual({ ...chosen, status: "C", diagnosis: null });
  expect(forNextPatient(used, true).status).toBe("TP");
  expect(forNextPatient(used, false).status).toBe("C");
});
