// SPDX-License-Identifier: AGPL-3.0-or-later
// Expected from ToothChartPainter, OrthoHardwares and FillTrackSlider of the Windows app.
import { expect, test } from "vitest";
import type { Schemas } from "../../api/types";
import { chartColors, lastExam } from "../../app/picking/marks";
import { everything, type Filter } from "./filters";
import type { Chart, Row } from "./rows";
import { daysOf, onTeeth, ownProviders, rowsOnTeeth } from "./teethContent";
import { codes, makeChart, makeLists, other, PatNum, placeColor, procedure, today } from "./testing";

const filter: Filter = { boxes: everything(), dates: { from: null, to: null }, teeth: [] };
const draw = (
  rows: readonly Row[],
  {
    day = today,
    chart = {},
    lists = makeLists(),
    own = null,
  }: {
    day?: string;
    chart?: Partial<Chart>;
    lists?: ReturnType<typeof makeLists>;
    own?: ReadonlySet<number> | null;
  } = {},
) => onTeeth(makeChart(chart), rowsOnTeeth(rows, filter, lists, null), day, lists, own);
const treatments = (...given: Parameters<typeof draw>) => draw(...given).content.treatments ?? [];
const mark = (InitialType: Schemas["ToothInitialType"], ToothNum: string, more = {}): Schemas["ToothInitial"] => ({
  InitialType,
  ToothNum,
  ...more,
});

test("the color goes by status, dark or light by the code's kind of picture", () => {
  const dark = (["TP", "C", "EC", "EO", "R", "Cn"] as const).map((status) =>
    procedure(codes.filling, status, { ToothNum: "3", Surf: "MO" }),
  );
  expect(treatments(dark).map((one) => one.color)).toEqual([0, 1, 2, 3, 4, 16].map((place) => placeColor(place, 2)));
  const light = (["TP", "C", "EC", "EO", "R", "Cn"] as const).map((status) =>
    procedure(codes.crown, status, { ToothNum: "3" }),
  );
  expect(treatments(light).map((one) => one.color)).toEqual([5, 6, 7, 8, 9, 17].map((place) => placeColor(place, 2)));
  expect(treatments(dark)[0]).toEqual({
    kind: "filling",
    tooth: "3",
    surfaces: "MO",
    color: placeColor(0, 2),
    note: "planned",
  });
});

test("a code's own color comes first; an invalid one is white", () => {
  expect(treatments([procedure(codes.own, "C", { ToothNum: "3" })])[0]?.color).toBe("#778899");
  expect(treatments([procedure(codes.crown, "D", { ToothNum: "3", IsLocked: true })])[0]?.color).toBe("#ffffff");
});

test("dentures over their teeth or a whole arch, space maintainers over a quadrant, the watch mark, the band on the tongue's side", () => {
  const teeth = (row: Row) => treatments([row]).map((one) => one.tooth);
  expect(teeth(procedure(codes.denture, "C", { ToothRange: "3,5,x" }))).toEqual(["3", "5"]);
  expect(teeth(procedure(codes.arch, "C", { Surf: "L" }))).toEqual(
    Array.from({ length: 14 }, (_, index) => String(18 + index)),
  );
  expect(teeth(procedure(codes.spacer, "C", { Surf: "LR" }))).toEqual(["25", "26", "27", "28", "29"]);
  expect(treatments([procedure(codes.watch, "Cn", { ToothNum: "8" })])[0]?.kind).toBe("watch");
  expect(
    treatments([procedure(codes.filling, "C", { ToothNum: "8", Surf: "L", IsLingualClassV: true })])[0],
  ).toMatchObject({ surfaces: "L5" });
});

test("nothing for the whole mouth, without a picture, or where the picture is hidden", () => {
  expect(
    treatments([
      procedure(codes.cleaning, "C"),
      procedure(codes.quadrant, "C", { Surf: "UR" }),
      procedure(codes.crown, "C", { ToothNum: "3", HideGraphics: true }),
      procedure(999, "C", { ToothNum: "3" }),
      other("Commlog"),
    ]),
  ).toEqual([]);
});

test("a finished extraction shows its X unless the practice doesn't want that", () => {
  const rows = (["TP", "C", "EC", "EO"] as const).map((status) =>
    procedure(codes.extraction, status, { ToothNum: "3" }),
  );
  expect(treatments(rows)).toHaveLength(4);
  const ForkSettings = [{ SettingKey: "ToothChartShowCompletedExtractions", SettingValue: "0" }];
  expect(treatments(rows, { lists: makeLists({ ForkSettings }) })).toHaveLength(1);
});

test("the slider: each day something was planned, entered or done, and today", () => {
  const row = procedure(codes.crown, "C", { DateTP: "2026-01-05", DateEntryC: "2026-03-01" }, { Date: "2026-02-28" });
  expect(daysOf([row, procedure(codes.crown, "TP", {}, { Date: null })], today)).toEqual([
    "2026-01-05",
    "2026-02-28",
    "2026-03-01",
    today,
  ]);
});

test("the day of a visit to come is no step, what is planned as of a later day is one", () => {
  const visit = procedure(codes.crown, "TP", { DateTP: "2026-12-11" }, { Date: "2027-02-04" });
  expect(daysOf([visit], today)).toEqual(["2026-12-11", today]);
  const later = procedure(codes.crown, "TP", { DateTP: "2027-03-01" }, { Date: "2027-03-01" });
  expect(daysOf([visit, later], today)).toEqual(["2026-12-11", today, "2027-03-01"]);
});

test("as it was on an earlier day", () => {
  const dates = { ToothNum: "3", DateTP: "2026-01-05", DateEntryC: "2026-03-01" };
  const noteOn = (day: string, status: "C" | "EO") =>
    treatments([procedure(codes.crown, status, dates)], { day }).map((one) => one.note);
  expect(noteOn("2026-01-04", "C")).toEqual([]);
  expect(noteOn("2026-01-05", "C")).toEqual(["planned"]);
  expect(noteOn("2026-03-01", "C")).toEqual(["completed"]);
  expect(noteOn("2026-02-01", "EO")).toEqual([]);
});

test("a tooth that was taken out later was still there", () => {
  const ToothInitials = [mark("Missing", "3"), mark("Missing", "4")];
  const out = procedure(codes.extraction, "C", { ToothNum: "3", DateTP: "2026-01-05", DateEntryC: "2026-03-01" });
  const gone = (day: string) => draw([out], { day, chart: { ToothInitials } }).content.teeth?.map((one) => one.tooth);
  expect(gone("2026-01-01")).toEqual(["4"]);
  expect(gone("2026-02-01")).toEqual(["4"]);
  expect(gone("2026-03-01")).toEqual(["3", "4"]);
});

test("marks: missing, primary, moved, drawn and written", () => {
  const { content } = draw([], {
    chart: {
      ToothInitials: [
        mark("Primary", "4"),
        mark("Hidden", "1"),
        mark("Rotate", "8", { Movement: 20 }),
        mark("ShiftM", "8", { Movement: -2 }),
        mark("Missing", "AS"),
        mark("Drawing", "", { DrawingSegment: "1,2;3.5,4;", ColorDraw: -65536 }),
        mark("Text", "", { DrawText: "10,20;see; note", ColorDraw: -16777216 }),
      ],
    },
  });
  expect(content.teeth).toEqual([
    { kind: "primary", tooth: "4" },
    { kind: "hidden", tooth: "1" },
    { kind: "moved", tooth: "8", rotate: 20 },
    { kind: "moved", tooth: "8", shiftM: -2 },
  ]);
  expect(content.drawings).toEqual([
    {
      color: "#ff0000",
      points: [
        { x: 1, y: 2 },
        { x: 3.5, y: 4 },
      ],
    },
  ]);
  expect(content.labels).toEqual([{ text: "see; note", color: "#000000", at: { x: 10, y: 20 } }]);
  expect(content.colors).toEqual({
    background: placeColor(10, 2),
    // Those made up for the letters are as dark as the ground.
    text: "#ffffff",
    selectedText: "#ffffff",
    selectedBack: placeColor(13, 2),
  });
});

test("the practice's ground: its letters as chosen where they can be read on it, or else black or white", () => {
  const colorsOf = (own: Record<number, number>) =>
    chartColors(Array.from({ length: 14 }, (_, place) => ({ ItemColor: own[place] ?? 0 })));
  const [gray, black, white, yellow] = [0x959196, -16777216, 0xffffff, 0xffff00];
  expect(colorsOf({ 10: gray, 11: black })).toMatchObject({ background: "#959196", text: "#000000" });
  expect(colorsOf({ 10: black, 11: black })).toMatchObject({ background: "#000000", text: "#ffffff" });
  expect(colorsOf({ 10: black, 11: yellow })).toMatchObject({ text: "#ffff00" });
  expect(colorsOf({ 11: white })).toMatchObject({ background: "#ffffff", text: "#000000" });
});

test("the line below: texts of codes that paint no tooth, by their day", () => {
  const paints = (text: string) => ({ ...makeLists().code(codes.below), CodeNum: 50, PaintText: text });
  const lists = makeLists({ ProcedureCodes: [makeLists().code(codes.below), paints("Retainer")] });
  const rows = [
    procedure(50, "C", {}, { Date: "2026-06-01" }),
    procedure(codes.below, "C", {}, { Date: "2026-05-01" }),
    procedure(codes.below, "C", { HideGraphics: true }, { Date: "2026-04-01" }),
  ];
  expect(draw(rows, { lists }).below).toBe("Night guard; Retainer");
});

test("with the plans shown: all but what is planned, and what the chosen plans hold", () => {
  const on = procedure(codes.crown, "TPi");
  const off = procedure(codes.crown, "TP");
  const done = procedure(codes.crown, "C");
  const deleted = procedure(codes.crown, "D");
  const boxes = { ...everything(), completed: false };
  expect(rowsOnTeeth([on, off, done, deleted], { ...filter, boxes }, makeLists(), new Set([on.ObjectNum]))).toEqual([
    on,
    done,
  ]);
});

test("whose work keeps its color", () => {
  const UserOdPrefs = [1, 2].map((UserNum) => ({
    UserNum,
    FkeyType: "ToothChartUsesDiffColorByProv",
    ValueString: "",
  }));
  const lists = makeLists({ UserOdPrefs });
  const appointment = { PatNum, ProvNum: 2, AptDateTime: `${today}T09:00:00` } as Schemas["Appointment"];
  const own = (chart: Partial<Chart>, UserNum: number) => {
    const found = ownProviders(makeChart(chart, { PriProv: 1 }), lists, UserNum, today);
    return found && [...found];
  };
  expect(own({}, 3)).toBeNull();
  expect(own({ Appointments: [appointment] }, 2)).toEqual([1]);
  expect(own({ Appointments: [appointment] }, 1)).toEqual([2]);
  expect(own({}, 1)).toEqual([1]);
  const row = procedure(codes.crown, "C", { ToothNum: "3" }, { ProvNum: 2 });
  expect(treatments([row], { own: new Set([1]) })[0]?.color).toBe(placeColor(8, 2));
  expect(treatments([row], { own: new Set([2]) })[0]?.color).toBe(placeColor(6, 2));
});

test("hardware of the last exam: brackets, a wire from tooth to tooth, elastics", () => {
  const piece = (OrthoHardwareType: Schemas["EnumOrthoHardwareType"], ToothRange: string, more = {}) => ({
    OrthoHardwareType,
    ToothRange,
    DateExam: "2026-05-04",
    ...more,
  });
  const OrthoHardwares = [
    piece("Bracket", "8"),
    piece("Bracket", "9", { IsHidden: true }),
    piece("Bracket", "10", { DateExam: "2025-05-04" }),
    piece("Wire", "9-7"),
    piece("Elastic", "6,27,28"),
  ];
  const { content } = draw([], { chart: { OrthoHardwares } });
  const color = "#808080";
  expect(lastExam(OrthoHardwares)).toBe("2026-05-04");
  expect(content.treatments).toEqual([{ kind: "bracket", tooth: "8", color }]);
  expect(content.wires).toEqual([
    { kind: "inBracket", tooth: "7", color },
    { kind: "wire", from: "7", to: "8", color },
    { kind: "inBracket", tooth: "8", color },
    { kind: "wire", from: "8", to: "9", color },
    { kind: "inBracket", tooth: "9", color },
    { kind: "elastic", from: "6", to: "27", color },
    { kind: "elastic", from: "27", to: "28", color },
  ]);
});
