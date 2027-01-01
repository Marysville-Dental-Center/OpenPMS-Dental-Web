// SPDX-License-Identifier: AGPL-3.0-or-later
// Expected from SetBoxesOfChartView, EasyHideClinicalData, RefreshModuleScreen, FunctionKeyPressContrChart and GetProgNotesTitle of the
// Windows app, and from docs/pages/chart.md.
import { expect, test } from "vitest";
import { boxesOf, everything } from "./filters";
import type { ChartView } from "./lists";
import { olderState } from "./reading";
import {
  boxGroups,
  datesText,
  emptyText,
  filterOf,
  limitsOf,
  listName,
  partsAsked,
  partsOfPage,
  showingOf,
  showsAutomatic,
  statusOf,
  viewKeys,
} from "./showing";
import { makeLists, today } from "./testing";

const view = (ChartViewNum: number, more: Partial<ChartView> = {}): ChartView => ({
  ChartViewNum,
  Description: `View ${ChartViewNum}`,
  ItemOrder: ChartViewNum,
  ProcStatuses: ["TP"],
  ObjectTypes: [],
  ShowProcNotes: true,
  IsAudit: false,
  SelectedTeethOnly: true,
  DatesShowing: "ThisYear",
  IsTpCharting: false,
  ...more,
});
const ChartViews = [view(42, { ItemOrder: 1, IsTpCharting: true }), view(41, { ItemOrder: 0 })];
const nothing = { view: null, boxes: null, dates: null };
const on = (...names: string[]) => ({ prefs: Object.fromEntries(names.map((name) => [name, "1"])) });

test("the first view counts until another is taken; one that is gone gives way to the first", () => {
  const lists = makeLists({ ChartViews });
  const first = showingOf(lists, nothing, today);
  expect(first.view?.ChartViewNum).toBe(41);
  expect(first.dates).toEqual({ from: "2027-01-01", to: "2027-12-31" });
  expect(first).toMatchObject({ isCustom: false, hasPlans: false });
  expect(showingOf(lists, { ...nothing, view: 42 }, today)).toMatchObject({
    hasPlans: true,
    view: { ChartViewNum: 42 },
  });
  expect(showingOf(lists, { ...nothing, view: 99 }, today).view?.ChartViewNum).toBe(41);
});

test("without any view everything shows, the plans too", () => {
  const showing = showingOf(makeLists(), nothing, today);
  expect(showing).toEqual({
    view: undefined,
    boxes: everything(),
    dates: { from: null, to: null },
    isCustom: false,
    hasPlans: true,
  });
});

test("a box or dates changed by hand make a custom view, and the rest is still that of the view", () => {
  const lists = makeLists({ ChartViews });
  const dates = { from: today, to: null };
  const byDates = showingOf(lists, { ...nothing, dates }, today);
  expect(byDates).toMatchObject({ isCustom: true, dates });
  expect(byDates.boxes).toEqual(boxesOf(view(41)));
  expect(showingOf(lists, { ...nothing, boxes: everything() }, today)).toMatchObject({
    isCustom: true,
    boxes: everything(),
    dates: { from: "2027-01-01" },
  });
});

test("a medical practice has no teeth to go by", () => {
  const medical = makeLists({ ChartViews, ...on("PracticeIsMedicalOnly") });
  expect(showingOf(makeLists({ ChartViews }), nothing, today).boxes.selectedTeeth).toBe(true);
  expect(showingOf(medical, nothing, today).boxes.selectedTeeth).toBe(false);
});

test("the keys F1 to F12 take the first twelve views", () => {
  const keys = viewKeys(Array.from({ length: 13 }, (_, index) => view(index + 1)));
  expect(keys[0]?.keys).toBe("F1");
  expect(keys.map((one) => one.keys).slice(10)).toEqual(["F11", "F12", undefined]);
  expect(keys[12]?.view.ChartViewNum).toBe(13);
});

test("plans and pictures are asked for only while they show", () => {
  const extra = (showsPlans: boolean, showsPictures: boolean) =>
    partsAsked(makeLists(), { showsPlans, showsPictures }).filter((part) => part === "TreatPlans" || part === "Images");
  expect(extra(false, false)).toEqual([]);
  expect(extra(true, false)).toEqual(["TreatPlans"]);
  expect(extra(true, true)).toEqual(["TreatPlans", "Images"]);
});

test("automatic commlogs by the user's own setting, and shown to who has none", () => {
  const UserOdPrefs = [
    { UserNum: 1, FkeyType: "ShowAutomatedCommlog", ValueString: "0" },
    { UserNum: 2, FkeyType: "ShowAutomatedCommlog", ValueString: "1" },
  ];
  expect([1, 2, 3].map((UserNum) => showsAutomatic(makeLists({ UserOdPrefs }), UserNum))).toEqual([false, true, true]);
});

test("the list is another one when view, boxes, dates or words change, and with teeth only where they decide", () => {
  const all = showingOf(makeLists(), nothing, today);
  const byTeeth = { ...all, boxes: { ...all.boxes, selectedTeeth: true } };
  expect(listName(all, ["3"], "")).toBe(listName(all, [], ""));
  expect(listName(byTeeth, ["3"], "")).not.toBe(listName(byTeeth, [], ""));
  expect(listName(all, [], "a")).not.toBe(listName(all, [], ""));
  const rest = { teeth: [], showsPlans: false, showsAutomatic: true };
  expect(filterOf(all, rest)).toEqual({ boxes: all.boxes, dates: all.dates, ...rest });
});

test("the words for the dates", () => {
  expect(datesText({ from: null, to: null }, today)).toBe("All dates");
  expect(datesText({ from: today, to: today }, today)).toBe("Today");
  expect(datesText({ from: "2026-01-01", to: "2026-12-31" }, today)).toBe("Last year");
  expect(datesText({ from: "2026-02-01", to: "2026-03-01" }, today)).toBe("from 02/01/2026 to 03/01/2026");
  expect(datesText({ from: null, to: "2026-03-01" }, today)).toBe("to 03/01/2026");
});

const names = (prefs: readonly string[], showsPlans = false) =>
  boxGroups(everything(), limitsOf(makeLists(on(...prefs)), showsPlans)).map((group) =>
    group.boxes.map((one) => one.name),
  );

test("the boxes by their old names and in their old order", () => {
  expect(names(["ShowFeatureSuperfamilies"])).toEqual([
    ["Appointments", "Commlog", "Family", "Super Family", "Tasks", "Email", "Lab Cases", "Rx", "Sheets"],
    ["Treat Plan", "Completed", "Existing", "Referred", "Conditions"],
    ["Proc Notes", "Audit", "Selected Teeth"],
  ]);
  expect(names([])[0]).not.toContain("Super Family");
  expect(names(["EasyHideClinical"])).toEqual([
    ["Appointments", "Family", "Tasks", "Email", "Lab Cases", "Sheets"],
    ["Treat Plan", "Completed", "Conditions"],
    ["Audit", "Selected Teeth"],
  ]);
  expect(names(["PracticeIsMedicalOnly"])[2]).toEqual(["Proc Notes", "Audit"]);
});

test("while the plans show, the boxes of the procedures are off, and say why", () => {
  const off = (showsPlans: boolean) =>
    boxGroups(everything(), limitsOf(makeLists(), showsPlans)).flatMap((group) =>
      group.boxes.filter((one) => one.why).map((one) => one.name),
    );
  expect(off(false)).toEqual([]);
  expect(off(true)).toEqual(["Treat Plan", "Completed", "Existing", "Referred", "Conditions", "Proc Notes"]);
});

test("the parts that stood in tabs", () => {
  const parts = (prefs: readonly string[], count = 0) => {
    const lists = makeLists(on(...prefs));
    return partsOfPage(lists, limitsOf(lists, false), count).map(([, name]) => name);
  };
  expect(parts(["OrthoShowInChart"], 2)).toEqual([
    "Enter Treatment",
    "Missing/Primary",
    "Movements",
    "Planned Appts 2",
    "Draw",
    "Ortho",
  ]);
  expect(parts(["PracticeIsMedicalOnly"])).toEqual(["Enter Treatment", "Planned Appts", "Draw"]);
});

test("what is said about the list", () => {
  const still = {
    isChanging: false,
    showsPlans: false,
    older: "here",
    words: "",
    countFound: 5,
  } as const;
  expect(statusOf(still)).toBe("");
  expect(statusOf({ ...still, older: "coming", words: "a" })).toBe("Older entries are being loaded. 5 found.");
  expect(statusOf({ ...still, older: "failed" })).toBe("Older entries can't be loaded now.");
  expect(statusOf({ ...still, older: "coming", showsPlans: true })).toBe("");
  expect(statusOf({ ...still, isChanging: true, showsPlans: true })).toBe("Loading");
  expect([emptyText(true, true), emptyText(false, true), emptyText(false, false)]).toEqual([
    "No entries.",
    "Nothing is found.",
    "No entries that these boxes and dates let through.",
  ]);
});

test("whether the older rows are here", () => {
  const rest = (isError: boolean, isDone: boolean) => ({ isError, isDone });
  expect(olderState(false, true, rest(false, false))).toBe("here");
  expect(olderState(true, true, rest(false, true))).toBe("coming");
  expect(olderState(true, false, rest(false, false))).toBe("coming");
  expect(olderState(true, false, rest(true, false))).toBe("failed");
  expect(olderState(true, false, rest(false, true))).toBe("here");
});
