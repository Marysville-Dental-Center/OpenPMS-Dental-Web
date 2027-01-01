// SPDX-License-Identifier: AGPL-3.0-or-later
// What stands beside the numbers: red ones, sums, earlier exams, names, the practice's settings.
import { expect, test } from "vitest";
import { allReadings, chartOf, gingMarginTerm, hasReadings, numberAt } from "./chart";
import { afterDeleting, changesOf, clashes, grayOf, lastOf, numberOf, probingRows, shortNote } from "./exams";
import { exam, mobility, reading } from "./invented";
import { type Cell, cellOf, type Kind, rowName, rowsOf, type Site, toothName } from "./places";
import { compared, indexOf, isRed, type Limits, nextLimit, redTeeth, sitesOf } from "./red";
import { ownPrevious, ownSequence, type PerioLists, settingsOf } from "./settings";
import { roomFor, rowsShown } from "./view";

const limits: Limits = { Probing: 4, MGJ: 0, GingMargin: 2, CAL: 5, Furcation: 1, Mobility: 1, AttGing: null };
const at = (kind: Kind, tooth: number, site: Site) => cellOf(kind, tooth, site) as Cell;

test("red from the limit up, for MGJ and attached gingiva down, and never above the enamel", () => {
  expect([3, 4, 12].map((number) => isRed("Probing", number, limits))).toEqual([false, true, true]);
  expect([0, 1].map((number) => isRed("MGJ", number, limits))).toEqual([true, false]);
  expect([2, 1, 105].map((number) => isRed("GingMargin", number, limits))).toEqual([true, false, false]);
  expect(isRed("AttGing", -3, limits)).toBe(false);
  expect([1, 2].map((number) => isRed("AttGing", number, { ...limits, AttGing: 1 }))).toEqual([true, false]);
  expect(isRed("Probing", null, limits)).toBe(false);
});

test("teeth with red numbers count once, in the order of the chart", () => {
  const chart = chartOf([
    reading("Probing", 30, 5, 2, 5, 6),
    reading("Probing", 3, 4),
    reading("GingMargin", 3, 1, -1, 3),
    reading("GingMargin", 8, 105),
    mobility(25, 1),
  ]);
  expect(redTeeth(chart, "Probing", limits)).toEqual([3, 30]);
  expect(redTeeth(chart, "GingMargin", limits)).toEqual([3]);
  expect(redTeeth(chart, "CAL", limits)).toEqual([3]);
  expect(redTeeth(chart, "Mobility", limits)).toEqual([25]);
  expect(redTeeth(chart, "AttGing", limits)).toEqual([]);
});

test("the index counts six sites for each tooth that isn't skipped, and rounds down", () => {
  const chart = chartOf([reading("BleedSupPlaqCalc", 3, 4, 5, 0, 4)]);
  expect(sitesOf([1, 16, 17, 32])).toBe(168);
  expect(indexOf(chart, [1, 16, 17, 32], "plaque")).toBe(1);
  expect(
    indexOf(
      chart,
      Array.from({ length: 31 }, (_, tooth) => tooth + 2),
      "plaque",
    ),
  ).toBe(50);
  expect(indexOf(chart, [], "calculus")).toBe(0);
  expect(
    indexOf(
      chart,
      Array.from({ length: 32 }, (_, tooth) => tooth + 1),
      "plaque",
    ),
  ).toBeNull();
});

test("the arrows beside the limits", () => {
  expect([nextLimit("Probing", 4, true), nextLimit("Probing", 0, false), nextLimit("MGJ", 1, false)]).toEqual([
    5, 0, 0,
  ]);
  expect([null, 0, 20].map((limit) => nextLimit("AttGing", limit, true))).toEqual([0, 1, 20]);
  expect([null, 0, 1].map((limit) => nextLimit("AttGing", limit, false))).toEqual([null, null, 0]);
});

test("against the exam before only sites that were measured twice are deeper or less deep", () => {
  const before = chartOf([reading("Probing", 3, 3, 3, 3)]);
  const now = chartOf([reading("Probing", 3, 4, 2, 3, 6)]);
  expect(compared(now, before, limits)).toEqual({ deeper: 1, lessDeep: 1, red: 2 });
});

const exams = [
  exam(11, "2025-06-03", [reading("Probing", 3, 3), reading("MGJ", 3, 6, 6, 6), mobility(8, 1)]),
  exam(12, "2025-12-12", [reading("Probing", 3, 4), reading("MGJ", 3, 7)]),
  exam(13, "2026-06-15", [reading("Probing", 3, 5)]),
];
const shown = exams[2] ?? exam(0, "");

test("earlier exams stand between the teeth and the one that is shown, six rows at most", () => {
  const dates = (rows: ReturnType<typeof probingRows>) => rows.map((row) => row.exam.ExamDate);
  const all = { exams: true, probing: true };
  expect(dates(probingRows(exams, shown, all))).toEqual(["2025-06-03", "2025-12-12", "2026-06-15"]);
  expect(dates(probingRows(exams, exams[1] ?? shown, all))).toEqual(["2025-06-03", "2025-12-12"]);
  expect(dates(probingRows(exams, shown, { exams: true, probing: false }))).toEqual(["2026-06-15"]);
  expect(dates(probingRows(exams, shown, { exams: false, probing: true }))).toEqual(["2026-06-15"]);
  const many = Array.from({ length: 9 }, (_, count) => exam(count + 1, `2026-0${count + 1}-01`));
  expect(dates(probingRows(many, many[8] ?? shown, all))).toHaveLength(6);
  expect(dates(probingRows(many, many[8] ?? shown, all))[0]).toBe("2026-04-01");
  expect(probingRows(exams, shown, all).at(-1)?.chart).toBeNull();
});

test("in gray: the last reading of a tooth, whole, also where a site of it is empty; probing not", () => {
  const gray = grayOf(exams, shown, { exams: true, probing: false });
  expect(numberAt(gray, at("MGJ", 3, "MB"))).toBe(7);
  expect(numberAt(gray, at("MGJ", 3, "B"))).toBeNull();
  expect(numberAt(gray, at("Mobility", 8, "B"))).toBe(1);
  expect(numberAt(gray, at("Probing", 3, "MB"))).toBeNull();
  expect(numberAt(grayOf(exams, shown, { exams: false, probing: true }), at("MGJ", 3, "MB"))).toBeNull();
});

test("which exam opens, and which stands in the place of a deleted one", () => {
  expect(numberOf(lastOf(exams) ?? shown)).toBe(13);
  expect(lastOf([])).toBeUndefined();
  const left = exams.filter((one) => numberOf(one) !== 12);
  expect(numberOf(afterDeleting(left, 1) ?? exams[0] ?? shown)).toBe(13);
  expect(numberOf(afterDeleting(exams.slice(0, 2), 2) ?? shown)).toBe(12);
});

test("a long note is cut in the list", () => {
  expect(shortNote("Short.")).toBe("Short.");
  expect(shortNote("x".repeat(91))).toBe(`${"x".repeat(90)}(...)`);
  expect(shortNote("1\n2\n3\n4\n5\n6")).toBe("1\n2\n3\n4\n5(...)");
});

test("of date, provider and note only what changed is sent, and a clash is what both changed", () => {
  const before = { ExamDate: "2026-12-31", ProvNum: 7, Note: "" };
  const mine = { ...before, Note: "Made-up note" };
  expect(changesOf(before, before)).toBeNull();
  expect(changesOf(before, mine)).toEqual({ Note: "Made-up note" });
  expect(clashes(before, mine, { ...before, ProvNum: 8 })).toEqual([]);
  expect(clashes(before, mine, { ...before, Note: "Other" })).toEqual(["Note"]);
});

test("readings are the same when their numbers are, whether an empty row is there or not", () => {
  const stored = [reading("Probing", 3, 3, 2, 3)];
  expect(hasReadings(stored, [{ SequenceType: "Probing", IntTooth: 3, MBvalue: 3, Bvalue: 2, DBvalue: 3 }])).toBe(true);
  expect(hasReadings(stored, [reading("MGJ", 4)])).toBe(true);
  expect(hasReadings(stored, [reading("Probing", 3, 3, 2, 4)])).toBe(false);
  expect(allReadings(chartOf([...stored, reading("MGJ", 4), reading("BleedSupPlaqCalc", 3, 0, 0, 0)]))).toEqual(stored);
});

test("Recession only where the practice says so and nothing is above the enamel", () => {
  const plain = chartOf([reading("GingMargin", 3, 2)]);
  const above = chartOf([reading("GingMargin", 3, 2, 102)]);
  expect([gingMarginTerm(plain, true), gingMarginTerm(above, true), gingMarginTerm(plain, false)]).toEqual([
    "Recession",
    "Ging Marg",
    "Ging Marg",
  ]);
  expect(rowName("GingMargin", "Recession")).toBe("Recession");
});

test("rows from top to bottom, and teeth as the practice writes them", () => {
  expect(rowsOf(0)).toEqual(["Probing", "MGJ", "AttGing", "GingMargin", "CAL", "Furcation", "Mobility"]);
  expect(rowsOf(1)).toEqual(["Furcation", "CAL", "GingMargin", "Probing"]);
  expect(rowsOf(2).at(-1)).toBe("Furcation");
  expect([toothName(3, "universal"), toothName(3, "fdi"), toothName(3, "universal", true)]).toEqual(["3", "16", "3i"]);
});

test("what the practice and the person chose", () => {
  const pref = (PrefName: string, ValueString: string) => ({ PrefName, ValueString });
  const own = (FkeyType: string, ValueString: string) => ({ FkeyType, ValueString });
  const lists = (prefs: object[], owns: object[] = [], fork: object[] = []) =>
    ({
      Prefs: prefs,
      UserOdPrefs: owns,
      ForkSettings: fork,
      Defs: [0, 1, 2, 3, 4, 5].map((ItemOrder) => ({ Category: "MiscColors", ItemOrder, ItemColor: -(ItemOrder + 1) })),
      Providers: [
        { ProvNum: 7, Abbr: "MUS", IsHidden: false },
        { ProvNum: 8, Abbr: "PAT", IsHidden: true },
      ],
    }) as unknown as PerioLists;
  const usual = settingsOf(lists([pref("PerioRedProb", "4"), pref("PerioRedAttGing", "")]));
  expect([usual.limits.Probing, usual.limits.AttGing, usual.limits.MGJ]).toEqual([4, null, 0]);
  expect([usual.savesWhileTyping, usual.hasDefault, usual.sequence]).toEqual([true, false, "MaxFirst"]);
  expect(usual.previous).toEqual({ exams: true, probing: true });
  expect(usual.providersFor(7).map((one) => one.name)).toEqual(["MUS"]);
  expect(usual.providersFor(8).map((one) => one.name)).toEqual(["MUS", "PAT (hidden)"]);
  expect(usual.colors.plaque).toBe("#fffffb");
  const other = settingsOf(
    lists(
      [pref("PerioDefaultProbeDepths", "3".repeat(192)), pref("PerioRedAttGing", "1")],
      [own("PerioAutoAdvanceFacialsFirst", "1"), own("PerioCurrentExamOnly", "1")],
      [{ SettingKey: "PerioAutoSaveSeconds", SettingValue: "0" }],
    ),
  );
  expect([other.savesWhileTyping, other.hasDefault, other.sequence, other.limits.AttGing]).toEqual([
    false,
    true,
    "FacialsFirst",
    1,
  ]);
  expect(other.previous).toEqual({ exams: false, probing: true });
  expect(ownSequence("FacialsFirst")[0]?.ValueString).toBe("1");
  expect(ownPrevious({ exams: false, probing: true }).map((one) => one.ValueString)).toEqual(["1", "0"]);
});

test("what is drawn: the open row outside, earlier numbers in gray, and a row that is the same says so", () => {
  const chart = chartOf(shown.Measures);
  const view = (now = chart) =>
    rowsShown({
      exams,
      exam: shown,
      chart: now,
      previous: { exams: true, probing: true },
      limits,
      usesRecession: false,
      most: 6,
    });
  const rows = view();
  expect(rows[0].map((row) => row.name).slice(0, 4)).toEqual(["06/15/2026", "12/12/2025", "06/03/2025", "MGJ"]);
  expect(rows[3].map((row) => row.name).at(-1)).toBe("06/15/2026");
  expect(rows[0].filter((row) => row.isOpen).map((row) => row.kind)).toEqual([
    "Probing",
    "MGJ",
    "GingMargin",
    "Furcation",
    "Mobility",
  ]);
  // MB of tooth 3 is the right one of its three places.
  expect(rows[0][0]?.cells[8]).toEqual({ text: "5", isRed: true, isOld: false, marks: 0 });
  expect(rows[0][3]?.cells[8]).toMatchObject({ text: "7", isOld: true });
  expect(rows[0].at(-1)?.cells).toHaveLength(16);
  const other = view(chartOf([reading("Probing", 30, 2)]));
  expect(other[1].map((row) => row.print)).toEqual(rows[1].map((row) => row.print));
  expect(other[3].at(-1)?.print).not.toBe(rows[3].at(-1)?.print);
});

test("as many earlier exams as have room, two at least, and rows that fill the height", () => {
  expect(roomFor(576, 9)).toMatchObject({ most: 3 });
  expect(roomFor(850, 9).most).toBe(6);
  expect(roomFor(850, 1).row).toBe(27);
  expect(roomFor(0, 4, true)).toEqual({ most: 3, row: 20 });
});
