// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ApiError } from "../../../api/client";
import { codes, makeLists } from "../testing";
import { answered, askingOf, countOpen, filled, isDone, leftOut } from "./asking";
import { catalogOf, findChoices } from "./names";
import { afterEntering, commonOf, forNextPatient, nothingChosen, understand } from "./picks";
import { canPick, type Entry, type Lacking, type PickProblem } from "./server";
import { buttonsOf, noSurfaces, pressed, readSurfaces, storedOf, surfaceLabel } from "./surfaces";
import { readTyped } from "./typed";

const places = (text: string, numbering: Parameters<typeof readTyped>[1] = "universal") =>
  readTyped(text, numbering).places.map(({ teeth, area, surfaces }) =>
    [teeth.join(","), area, surfaces?.letters].filter(Boolean).join(" "),
  );

// ---- Surfaces --------------------------------------------------------------------------------------------------------------------------

test("the first selected tooth names the buttons, and L and L5 put each other out", () => {
  expect(["OI", "BF", "B5"].map((one) => surfaceLabel(one as "OI", "8"))).toEqual(["I", "F", "F5"]);
  expect(["OI", "BF", "B5"].map((one) => surfaceLabel(one as "OI", "3"))).toEqual(["O", "B", "B5"]);
  expect(["OI", "BF"].map((one) => surfaceLabel(one as "OI", undefined))).toEqual(["O/I", "B/F"]);
  expect(["BF", "B5"].map((one) => surfaceLabel(one as "BF", "8", true))).toEqual(["V", "5"]);
  const both = pressed(pressed(noSurfaces, "L"), "L5");
  expect([...both]).toEqual(["L5"]);
  expect([...pressed(both, "L")]).toEqual(["L"]);
  expect([...pressed(both, "L5")]).toEqual([]);
});

test("surfaces are stored as the program stores them", () => {
  const all = (["D", "OI", "M", "B5", "L5"] as const).reduce(pressed, noSurfaces);
  expect(storedOf(all, "3")).toEqual({ letters: "MODVL", isLingualClassV: true });
  expect(storedOf(all, "8")).toEqual({ letters: "MIDVL", isLingualClassV: true });
  expect(storedOf(noSurfaces, "3")).toBeNull();
  expect([...buttonsOf({ letters: "IFL", isLingualClassV: true })]).toEqual(["OI", "BF", "L5"]);
});

test.each([
  ["mo", "MO", false],
  ["MOD", "MOD", false],
  ["b5", "V", false],
  ["f5", "V", false],
  ["5", "V", false],
  ["mol5", "MOL", true],
  ["mm", null, false],
  ["b5v", null, false],
  ["fil", "FIL", false],
  ["oi", null, false],
  ["crown", null, false],
  ["", null, false],
])("%s is read as surfaces", (word, letters, isLingualClassV) => {
  expect(readSurfaces(word)).toEqual(letters === null ? null : { letters, isLingualClassV });
});

// ---- The line --------------------------------------------------------------------------------------------------------------------------

test("teeth, each with its surfaces, then what is done", () => {
  expect(places("11 b, 12, 13 mo fil")).toEqual(["11 B", "12", "13 MO"]);
  expect(readTyped("11 b, 12, 13 mo fil", "universal").name).toBe("fil");
  expect(places("12 do fil")).toEqual(["12 DO"]);
  expect(places("3,4 mo comp")).toEqual(["3,4 MO"]);
  expect(places("2-5 bridge part")).toEqual(["2,3,4,5"]);
  expect(readTyped("2-5 bridge part", "universal").name).toBe("bridge part");
  expect(places("#a b fil")).toEqual(["A B"]);
  expect(places("a-c seal")).toEqual(["A,B,C"]);
});

test("no run goes from one jaw to the other, or from primary to permanent teeth", () => {
  for (const text of ["15-18 x", "3-a x", "2- x", "33 x"]) expect(places(text)).toEqual([]);
});

test("areas", () => {
  expect(places("ur clean")).toEqual(["UR"]);
  expect(places("lower dent")).toEqual(["L"]);
  expect(places("s3 x")).toEqual(["3"]);
});

test("a status stands first; c and r are teeth unless a tooth follows", () => {
  const status = (text: string) => readTyped(text, "universal").status;
  expect([status("tp 3 x"), status("ec 3 x"), status("eo 3 x"), status("cn 3 x")]).toEqual(["TP", "EC", "EO", "Cn"]);
  expect([status("c 3 x"), status("r 3 x")]).toEqual(["C", "R"]);
  expect([status("c crown"), status("r mo fil")]).toEqual([null, null]);
  expect(places("c crown")).toEqual(["C"]);
  expect(places("c 3 mo x")).toEqual(["3 MO"]);
});

test("each practice types its own numbers", () => {
  expect(places("18 x", "fdi")).toEqual(["1"]);
  expect(places("16-14 x", "fdi")).toEqual(["3,4,5"]);
  expect(places("ur8 x", "palmer")).toEqual(["1"]);
});

test("what comes behind a comma and is no tooth is said", () => {
  expect(readTyped("3, 99 fil", "universal").fault).toBe('"99" is no tooth here.');
  // A comma within a name is no place's end.
  expect(readTyped("exam, cleaning", "universal")).toMatchObject({ places: [], name: "exam, cleaning", fault: null });
});

// ---- Names -----------------------------------------------------------------------------------------------------------------------------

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
const names = (name: string, hasSurfaces = false) =>
  findChoices(catalog, name, hasSurfaces).map(({ kind, num }) => `${kind} ${num}`);

test("buttons stand in their lines and categories; what is hidden isn't there", () => {
  expect(catalog.quick.map((line) => line.map((one) => one.Description))).toEqual([["Findings", "Crowns"], ["Watch"]]);
  expect(catalog.categories.map(({ name, buttons }) => [name, buttons.length])).toEqual([["Crowns", 1]]);
  expect(names("gone")).toEqual([]);
  expect(names("group")).toEqual([]);
  expect(names("findings")).toEqual([]);
});

test("a code goes before a short name, a short name before the beginning of a name, and that before its words", () => {
  expect(names("ex001")).toEqual(["code 1"]);
  expect(names("fil")).toEqual(["code 1"]);
  expect(names("sample")).toEqual(["code 1", "code 2", "code 3"]);
  expect(names("fill back")).toEqual(["code 3"]);
  expect(names("build")).toEqual(["button 21"]);
});

test("with surfaces a quick button gives way to its code, as it would bring its own", () => {
  expect(names("crowns")).toEqual(["quick 31"]);
  expect(names("crowns", true)).toEqual(["code 2"]);
});

// ---- What is sent ----------------------------------------------------------------------------------------------------------------------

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

test("whether the server makes the procedures, it says itself", () => {
  const part = (Features: string[], Path = "/procedurelogs") => [
    { Name: "patient" as const, Resources: [{ Path, Since: "1.0", Features }] },
  ];
  expect(canPick(part(["ProcedurePicks"]))).toBe(true);
  expect(canPick(part(["Other"]))).toBe(false);
  expect(canPick(part(["ProcedurePicks"], "/patients"))).toBe(false);
});

// ---- What is asked ---------------------------------------------------------------------------------------------------------------------

const refused = (code: string, more: Partial<PickProblem>) =>
  new ApiError({ type: "about:blank", title: "Refused", status: 409, code, ...more } as PickProblem, null);
const base = { picks: [{ CodeNum: 1, TeethSelected: ["12"] }], common: commonOf(nothingChosen) };
const entries: Entry[] = [
  { CodeNum: 1, ToothNum: "12", Pick: 0 },
  { CodeNum: 2, ToothNum: "13", Pick: 0 },
  { CodeNum: 3, Pick: 0 },
];
const lacks = (Entry: number, Member: Lacking["Member"], more: Partial<Lacking> = {}): Lacking => ({
  Entry,
  Member,
  Kind: "Surfaces",
  Choices: ["M", "O", "D", "B", "V", "L"],
  Suggested: null,
  ...more,
});
const incomplete = () =>
  askingOf(
    refused("entries_incomplete", {
      Entries: entries,
      Lacking: [lacks(0, "Surf"), lacks(2, "Surf", { Kind: "Arch", Choices: ["U", "L"], Suggested: "L" })],
    }),
    base,
  );

test("all that lacks is asked at once, and what is suggested is filled in", () => {
  const asking = incomplete();
  if (!asking) throw new Error("nothing is asked");
  expect(asking.entries[2]?.Surf).toBe("L");
  expect([0, 1, 2].map((at) => isDone(asking, at))).toEqual([false, true, true]);
  const now = filled(asking, 0, "Surf", "MOL", true);
  expect(now.entries[0]).toMatchObject({ Surf: "MOL", IsLingualClassV: true });
  expect(countOpen(now)).toBe(0);
  expect(countOpen(filled(now, 0, "Surf", ""))).toBe(1);
});

test("the questions about codes come after that, and what was answered stays beside them", () => {
  const before = filled(incomplete() as NonNullable<ReturnType<typeof askingOf>>, 0, "Surf", "MO");
  const question = refused("question", {
    Entries: before.entries,
    Entry: 1,
    CodeNum: 3,
    question: { code: "auto_code", text: "Change procedure code and fee?", choices: [] },
  });
  const asking = askingOf(question, { ...base, before });
  if (!asking) throw new Error("nothing is asked");
  expect(asking.cards[0]?.lacks).toHaveLength(1);
  expect(asking.cards[1]?.code).toEqual({ CodeNum: 3, text: "Change procedure code and fee?", answer: null });
  expect(countOpen(asking)).toBe(1);
  const now = answered(asking, 1, "No");
  expect(now.entries[1]?.AutoCode).toBe("No");
  expect(countOpen(now)).toBe(0);
});

test("one that is refused can be left out, and the others keep their places", () => {
  const asking = askingOf(refused("hidden_code", { Entries: entries, Entry: 1, detail: "It is hidden." }), base);
  if (!asking) throw new Error("nothing is asked");
  expect(asking.cards[1]?.refusal).toBe("It is hidden.");
  expect(isDone(asking, 1)).toBe(false);
  const now = leftOut(asking, 1);
  expect(now?.entries.map(({ CodeNum }) => CodeNum)).toEqual([1, 3]);
  expect(now && countOpen(now)).toBe(0);
  expect(leftOut({ ...asking, entries: entries.slice(0, 1), cards: asking.cards.slice(0, 1) }, 0)).toBeNull();
});

test("any other refusal isn't asked about here", () => {
  expect(askingOf(refused("setting_complete_off", {}), base)).toBeNull();
  expect(askingOf(refused("code_missing", { Pick: 0 }), base)).toBeNull();
  expect(askingOf(new TypeError("no answer"), base)).toBeNull();
});
