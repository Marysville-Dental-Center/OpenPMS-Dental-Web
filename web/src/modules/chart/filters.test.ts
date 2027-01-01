// SPDX-License-Identifier: AGPL-3.0-or-later
// Expected from DoesGridProgRowPassFilter, ShouldDisplayProc, ProcStatDesired, the boxes' Click methods, ProgNotesGroupOrder and ChartReadOlder
// of the Windows app.
import { expect, test } from "vitest";
import {
  type Boxes,
  boxesOf,
  datesOf,
  everything,
  type Filter,
  inGroups,
  linesShown,
  merged,
  none,
  search,
  ticked,
} from "./filters";
import type { ChartView } from "./lists";
import { keyOf, type Row } from "./rows";
import { codes, linesOf, makeChart, makeLists, other, procedure, today } from "./testing";

const nothing = none(everything());
const all = { from: null, to: null };
const filter = (boxes: Partial<Boxes>, more: Partial<Filter> = {}): Filter => ({
  boxes: { ...nothing, ...boxes },
  dates: all,
  teeth: [],
  ...more,
});
const rowsKeys = (rows: readonly Row[]) => rows.map(keyOf);
const shown = (rows: readonly Row[], one: Filter, lists = makeLists(), chart = makeChart()) =>
  linesShown(linesOf(rows, lists, chart), one, chart, lists).map((line) => line.row);

test("each box lets its statuses through, and nobody else's", () => {
  const rows = (["TP", "C", "EC", "EO", "R", "Cn", "D", "TPi"] as const).map((status) =>
    procedure(codes.crown, status),
  );
  const statuses = (boxes: Partial<Boxes>, more?: Partial<Filter>) =>
    shown(rows, filter(boxes, more)).map((row) => row.Procedure?.ProcStatus);
  expect(statuses({ planned: true })).toEqual(["TP"]);
  expect(statuses({ completed: true })).toEqual(["C"]);
  expect(statuses({ existing: true })).toEqual(["EC", "EO"]);
  expect(statuses({ referred: true })).toEqual(["R"]);
  expect(statuses({ conditions: true })).toEqual(["Cn"]);
  expect(statuses({ audit: true })).toEqual(["D"]);
  expect(statuses({}, { showsPlans: true })).toEqual(["TPi"]);
  const invalid = procedure(codes.crown, "D", { IsLocked: true });
  expect(shown([invalid], filter({ completed: true }))).toEqual([invalid]);
});

test("other rows: one box for each kind, the forms share one, and some e-mails never show", () => {
  const mail = (HideIn: "None" | "ChartProgNotes") =>
    other("Email", { Email: { SentOrReceived: "Sent", HtmlType: "Regular", HideIn: [HideIn] } });
  const rows = [
    other("Appointment", { Appointment: { AptStatus: "Complete" } }),
    other("LabCase"),
    other("Rx"),
    other("Sheet"),
    other("EForm"),
    other("Questionnaire"),
    other("ChartLetter"),
    mail("None"),
    mail("ChartProgNotes"),
  ];
  const kinds = (boxes: Partial<Boxes>) => shown(rows, filter(boxes)).map((row) => row.ObjectType);
  expect(kinds({ appointments: true })).toEqual(["Appointment"]);
  expect(kinds({ labCases: true, rx: true })).toEqual(["LabCase", "Rx"]);
  expect(kinds({ sheets: true })).toEqual(["Sheet", "EForm", "Questionnaire", "ChartLetter"]);
  expect(kinds({ email: true })).toEqual(["Email"]);
});

test("commlogs and tasks of the family, and of those outside it", () => {
  const rows = [undefined, 913, 950].map((PatNum) =>
    other("Commlog", { ...(PatNum && { PatNum }), Commlog: { CommType: 422, CommSource: "User" } }),
  );
  const task = other("Task", { PatNum: 913, Task: { TaskStatus: "New" } });
  const whose = (boxes: Partial<Boxes>, prefs = {}) =>
    shown([...rows, task], filter(boxes), makeLists({ prefs })).map((row) => row.PatNum);
  expect(whose({ commlog: true })).toEqual([undefined]);
  expect(whose({ commlog: true, family: true }, { ShowFeatureSuperfamilies: "1" })).toEqual([undefined, 913]);
  expect(whose({ commlog: true, family: true, superFamily: true }, { ShowFeatureSuperfamilies: "1" })).toEqual([
    undefined,
    913,
    950,
  ]);
  // Without that feature there is no such box, and nothing is held back.
  expect(whose({ commlog: true, family: true })).toEqual([undefined, 913, 950]);
  expect(whose({ tasks: true })).toEqual([]);
  expect(whose({ tasks: true, family: true })).toEqual([913]);
});

test("automatic commlogs by the user's own setting", () => {
  const sent = other("Commlog", { Commlog: { CommType: 421, CommSource: "ApptReminder" } });
  expect(shown([sent], filter({ commlog: true }))).toEqual([sent]);
  expect(shown([sent], filter({ commlog: true }, { showsAutomatic: false }))).toEqual([]);
});

test("the first and the last day count", () => {
  const rows = ["2026-05-03", "2026-05-04", "2026-05-06", "2026-05-07"].map((day) =>
    procedure(codes.crown, "C", {}, { Date: day }),
  );
  const days = shown(rows, filter({ completed: true }, { dates: { from: "2026-05-04", to: "2026-05-06" } }));
  expect(days.map((row) => row.Date)).toEqual(["2026-05-04", "2026-05-06"]);
  expect(datesOf("Yesterday", today)).toEqual({ from: "2027-01-11", to: "2027-01-11" });
  expect(datesOf("LastYear", today)).toEqual({ from: "2026-01-01", to: "2026-12-31" });
  expect(datesOf("ThisYear", today)).toEqual({ from: "2027-01-01", to: "2027-12-31" });
});

test("selected teeth: by the area of the code; never mouth and sextant; a group note with one of its procedures", () => {
  const on3 = procedure(codes.filling, "C", { ToothNum: "3", Surf: "O" });
  const on14 = procedure(codes.filling, "C", { ToothNum: "14", Surf: "O" });
  const range = procedure(codes.denture, "C", { ToothRange: "2,3,4" });
  const right = procedure(codes.quadrant, "C", { Surf: "UR" });
  const left = procedure(codes.quadrant, "C", { Surf: "UL" });
  const upper = procedure(codes.arch, "C", { Surf: "U" });
  const mouth = procedure(codes.cleaning, "C");
  const sextant = procedure(codes.sextant, "C", { Surf: "1" });
  const noteOf = (...GroupProcNums: number[]) => procedure(codes.group, "EC", { GroupProcNums });
  const with3 = noteOf(on14.ObjectNum, on3.ObjectNum);
  const with14 = noteOf(on14.ObjectNum);
  const alone = noteOf();
  const rows = [on3, on14, range, right, left, upper, mouth, sextant, with3, with14, alone];
  const boxes = { completed: true, existing: true, selectedTeeth: true };
  expect(shown(rows, filter(boxes, { teeth: ["3"] }))).toEqual([on3, range, right, upper, with3, alone]);
  expect(shown(rows, filter(boxes, { teeth: [] }))).toEqual([alone]);
});

test("boxes that work on each other", () => {
  const start = everything();
  expect(ticked(start, "commlog", false)).toMatchObject({ commlog: false, family: false, superFamily: false });
  expect(ticked(start, "family", false)).toMatchObject({ commlog: true, family: false, superFamily: false });
  expect(ticked(nothing, "family", true)).toMatchObject({ commlog: true, family: true, superFamily: false });
  expect(ticked(nothing, "superFamily", true)).toMatchObject({ commlog: true, family: true, superFamily: true });
  const byTeeth = ticked({ ...start, planned: false }, "selectedTeeth", true);
  expect(byTeeth).toMatchObject({ planned: true, notes: true, appointments: false, commlog: false, sheets: false });
  expect(ticked(byTeeth, "selectedTeeth", false)).toEqual(start);
  expect(Object.values(none(start)).some(Boolean)).toBe(false);
});

const view: ChartView = {
  ChartViewNum: 1,
  Description: "Tx",
  ItemOrder: 0,
  ProcStatuses: ["TP", "EC"],
  ObjectTypes: ["Appointments", "CommLog"],
  ShowProcNotes: false,
  IsAudit: true,
  SelectedTeethOnly: false,
  DatesShowing: "All",
  IsTpCharting: false,
};

test("a chart view sets the boxes; without any view everything is on", () => {
  const on = (boxes: Boxes) => Object.entries(boxes).flatMap(([box, is]) => (is ? [box] : []));
  expect(on(boxesOf(view)).toSorted()).toEqual(["appointments", "audit", "commlog", "existing", "planned"]);
  expect(boxesOf(undefined)).toEqual(everything());
  expect(
    boxesOf({ ...view, ObjectTypes: ["All"], ProcStatuses: ["All"], ShowProcNotes: true, IsAudit: false }),
  ).toEqual(everything());
});

test("the search: every word somewhere, in what shows", () => {
  const lines = linesOf([
    procedure(codes.filling, "C", { Notes: [{ ProcNoteNum: 1, EntryDateTime: null, Note: "Shade A2" }] }),
    procedure(codes.crown, "C"),
  ]);
  const texts = (line: (typeof lines)[number]) => [line.description];
  const found = (words: string, notes = true) => search(lines, words, texts, notes).map((line) => line.description);
  expect(found("  a2  FILL")).toEqual(["Filling"]);
  expect(found("a2", false)).toEqual([]);
  expect(found("")).toHaveLength(2);
  expect(found("filling treatment")).toEqual([]);
});

test("the procedures of a group note stand right above it, with the newest of several", () => {
  const one = procedure(codes.crown, "C");
  const between = other("Commlog");
  const two = procedure(codes.crown, "C");
  const older = procedure(codes.group, "EC", { GroupProcNums: [one.ObjectNum] });
  const newer = procedure(codes.group, "EC", { GroupProcNums: [one.ObjectNum, two.ObjectNum] });
  const order = inGroups(linesOf([one, between, two, newer, older])).map((line) => line.row);
  expect(order).toEqual([between, one, two, newer, older]);
});

test("older rows come in at their day, none twice, and bring the notes that were left out", () => {
  const first = procedure(codes.crown, "C", { IsNoteLeftOut: true }, { Date: "2020-01-02" });
  const last = procedure(codes.crown, "C", {}, { Date: "2026-01-02" });
  const old = other("Commlog", { Date: "2020-01-02" });
  const oldest = other("Appointment", { Date: "2019-01-02" });
  const twice = { ...last, Note: "another" };
  const chart = makeChart({ ProgressNotes: [first, last], NotesNext: "2021-01-01" });
  const Notes = [{ ProcNoteNum: 1, EntryDateTime: null, Note: "late" }];
  const part = makeChart({ ProgressNotes: [oldest, old, twice], ProcNotes: [{ ProcNum: first.ObjectNum, Notes }] });
  const rows = merged(chart, [part]);
  expect(rowsKeys(rows)).toEqual(rowsKeys([oldest, first, old, last]));
  expect(rows[1]?.Procedure?.Notes).toEqual(Notes);
  expect(rows[3]?.Note).toBeUndefined();
  expect(merged(chart, [])).toBe(chart.ProgressNotes);
});
