// SPDX-License-Identifier: AGPL-3.0-or-later
// When maintenance is due, and what its results say. The days are those of the tests of the Windows app.
import { expect, test } from "vitest";
import { formOf, nameOf, pictureFault } from "./files";
import {
  assigneeOf,
  calendarOf,
  daysText,
  dueDate,
  firstFrom,
  hasDay,
  type Item,
  isMine,
  movedText,
  rowsOf,
  scheduleText,
  statusOf,
  withDay,
} from "./schedule";
import { bodyOf, draftOf, faultsOf, fieldFaults, moved, newDraft, newField, newStep } from "./setup";
import {
  changesOf,
  checklistText,
  correctiveFault,
  type Field,
  isFlagged,
  isLineFlagged,
  limitsText,
  lineFault,
  newLines,
  recordedLines,
  resultsText,
  shownValue,
  stored,
  type Value,
  valuesOf,
} from "./values";
import { namesOf, weekdaysOf } from "./WorkDaysPanel";

const item = (more: Partial<Item>): Item => ({
  ItemName: "Filter",
  ScheduleType: "Interval",
  IntervalCount: 1,
  IntervalUnit: "Months",
  DateAnchor: "2027-01-31",
  LeadDays: 7,
  ...more,
});
const done = (last: string | null, covered = last) => ({ DateLastDone: last, DateCoveredThrough: covered });
const never = done(null);
/** Every day is a work day. */
const always = calendarOf({ ScheduledDays: [], Holidays: [], Weekdays: 127 });
const weekdays = calendarOf({ ScheduledDays: [], Holidays: [], Weekdays: 62 });

test("the days of a schedule are counted from the first one, so the ends of months don't drift", () => {
  const monthly = item({});
  expect(firstFrom(monthly, "2027-02-01")).toBe("2027-02-28");
  expect(firstFrom(monthly, "2027-03-01")).toBe("2027-03-31");
  expect(firstFrom(monthly, "2031-12-31")).toBe("2031-12-31");
  expect(firstFrom(monthly, "2026-01-01")).toBe("2027-01-31");
  expect(firstFrom(item({ IntervalUnit: "Weeks", IntervalCount: 2 }), "2027-02-15")).toBe("2027-02-28");
  expect(firstFrom(item({ IntervalUnit: "Years", DateAnchor: "2024-02-29" }), "2025-01-01")).toBe("2025-02-28");
  expect(firstFrom(item({ ScheduleType: "Weekdays", Weekdays: 2 + 16, DateAnchor: "2027-01-12" }), "2027-01-01")).toBe(
    "2027-01-14",
  );
  expect(firstFrom(item({ ScheduleType: "Weekdays", Weekdays: 0 }), "2027-01-01")).toBeNull();
});

test("what was done covers its due date and every one until the day it was done", () => {
  const weekly = item({ IntervalUnit: "Weeks", DateAnchor: "2027-01-04" });
  expect(dueDate(weekly, never, always)).toBe("2027-01-04");
  // Three days early, for the 11th.
  expect(dueDate(weekly, done("2027-01-08", "2027-01-11"), always)).toBe("2027-01-18");
  expect(dueDate(weekly, done("2027-01-20"), always)).toBe("2027-01-25");
  const after = item({ ScheduleType: "AfterCompletion", IntervalCount: 30, IntervalUnit: "Days" });
  expect(dueDate(after, done("2027-01-08", "2027-02-01"), always)).toBe("2027-02-07");
  expect(dueDate(after, never, always)).toBe("2027-01-31");
  expect(dueDate(item({ DateAnchor: null }), never, always)).toBeNull();
});

test("due on a work day: the last one before, and never the same work twice", () => {
  // January 31, 2027 is a Sunday.
  expect(dueDate(item({}), never, weekdays)).toBe("2027-01-29");
  expect(movedText(item({}), never, "2027-01-29", weekdays)).toBe("(moved from Sun 01/31/2027)");
  // Done on that Friday, which covers the Sunday too.
  expect(dueDate(item({}), done("2027-01-29"), weekdays)).toBe("2027-02-26");
  const daily = item({ ScheduleType: "AfterCompletion", IntervalUnit: "Days", DateAnchor: "2027-01-01" });
  // The day after a Friday is no work day, and the last one before is the Friday itself.
  expect(dueDate(daily, done("2027-01-08"), weekdays)).toBe("2027-01-11");
  const saturdays = item({ ScheduleType: "Weekdays", Weekdays: 64 + 2, DateAnchor: "2027-01-09" });
  expect(dueDate(saturdays, never, weekdays)).toBe("2027-01-11");
  const none = calendarOf({ ScheduledDays: ["2026-01-01", "2030-01-01"], Holidays: [], Weekdays: 62 });
  expect(dueDate(item({}), never, none)).toBe("2027-01-31");
  expect(movedText(item({}), never, "2027-01-31", none)).toBe("(no work day found)");
});

test("work days: schedules where there are any, else the chosen weekdays, and never a holiday", () => {
  const { isWorkDay } = calendarOf({
    ScheduledDays: ["2027-01-09", "2027-01-12"],
    Holidays: ["2027-01-18"],
    Weekdays: 62,
  });
  expect(isWorkDay("2027-01-09")).toBe(true);
  expect(isWorkDay("2027-01-11")).toBe(false);
  expect(isWorkDay("2027-01-13")).toBe(true);
  expect(isWorkDay("2027-01-18")).toBe(false);
  expect(withDay(62, 0, true)).toBe(63);
  expect(withDay(62, 1, false)).toBe(60);
  expect(hasDay(60, 1)).toBe(false);
  expect(weekdaysOf(["Monday", "Saturday"])).toBe(66);
  expect(weekdaysOf(undefined)).toBe(62);
  expect(namesOf(66)).toEqual(["Monday", "Saturday"]);
});

test("how urgent: today is due soon, and the lead time says from when", () => {
  const today = "2027-01-12";
  expect(statusOf(item({}), "2027-01-11", today)).toBe("Overdue");
  expect(statusOf(item({ LeadDays: 0 }), today, today)).toBe("Due soon");
  expect(statusOf(item({}), "2027-01-19", today)).toBe("Due soon");
  expect(statusOf(item({}), "2027-01-20", today)).toBe("Upcoming");
  expect(statusOf(item({}), null, today)).toBe("No schedule");
  expect(statusOf(item({ IsHidden: true }), "2027-01-01", today)).toBe("Hidden");
  expect(["2027-01-09", today, "2027-01-13", "2027-01-17"].map((due) => daysText(due, today))).toEqual([
    "3 overdue",
    "Today",
    "Tomorrow",
    "in 5",
  ]);
  const names = rowsOf(
    [
      { Item: item({ ItemName: "Later", DateAnchor: "2027-03-01" }), ...never, LastRecord: null },
      { Item: item({ ItemName: "Gone", IsHidden: true }), ...never, LastRecord: null },
      { Item: item({ ItemName: "Old", DateAnchor: "2026-12-01" }), ...never, LastRecord: null },
      { Item: item({ ItemName: "Soon", DateAnchor: today }), ...never, LastRecord: null },
    ],
    always,
    today,
  ).map(({ item: { ItemName } }) => ItemName);
  expect(names).toEqual(["Old", "Soon", "Later", "Gone"]);
});

test("the schedule in words, and whose it is", () => {
  expect(scheduleText(item({}))).toBe("Every month from 01/31/2027");
  expect(scheduleText(item({ IntervalCount: 3 }))).toBe("Every 3 months from 01/31/2027");
  expect(scheduleText(item({ ScheduleType: "Weekdays", Weekdays: 42 }))).toBe("Mon, Wed, Fri");
  expect(scheduleText(item({ ScheduleType: "AfterCompletion", IntervalCount: 30, IntervalUnit: "Days" }))).toBe(
    "30 days after last done",
  );
  const me = { UserNum: 1, groups: [3] };
  expect(assigneeOf(item({ UserGroupNumAssigned: 3 }))).toBe("G3");
  expect(isMine(item({ UserGroupNumAssigned: 3 }), me)).toBe(true);
  expect(isMine(item({ UserNumAssigned: 2 }), me)).toBe(false);
  expect(isMine(item({}), me)).toBe(false);
});

const temperature: Field = {
  MaintFieldNum: 2,
  FieldName: "Temperature",
  FieldType: "Number",
  Unit: "°C",
  HasMin: true,
  ValueMin: 2,
  HasMax: true,
  ValueMax: 8,
};
const question: Field = { MaintFieldNum: 3, FieldName: "Leaks?", FieldType: "YesNo", FailingAnswer: "Yes" };

test("what is flagged: a Fail, the failing answer, a number outside of the limits", () => {
  expect(["1.9", "2", "8", "8.1", ""].map((value) => isFlagged(temperature, value))).toEqual([
    true,
    false,
    false,
    true,
    false,
  ]);
  expect(isFlagged(question, "1")).toBe(true);
  expect(isFlagged({ ...question, FailingAnswer: "None" }, "1")).toBe(false);
  expect(isFlagged({ FieldType: "PassFail" }, "0")).toBe(true);
  expect(isFlagged({ FieldType: "Text" }, "0")).toBe(false);
  expect(limitsText(temperature)).toBe("2 to 8 °C");
  expect(limitsText({ ...temperature, HasMax: false })).toBe("at least 2 °C");
  expect(limitsText(question)).toBe("fails on Yes");
});

test("what is typed, as the API keeps it, and as it reads", () => {
  const today = "2027-01-12";
  expect(stored("Number", " 04.50 ", today)).toEqual({ value: "4.5" });
  expect(stored("Number", "warm", today)).toEqual({ fault: "Please enter a number." });
  expect(stored("Text", "L-22 ", today)).toEqual({ value: "L-22 " });
  expect(shownValue({ FieldType: "Number", ValueText: "4.5", Unit: "°C" })).toBe("4.5 °C");
  expect(shownValue({ FieldType: "Date", ValueText: "2027-01-12" })).toBe("01/12/2027");
  expect(shownValue({ FieldType: "PassFail", ValueText: "0" })).toBe("Fail");
});

const recorded = (more: Partial<Value>): Value => ({
  MaintRecordValueNum: 1,
  Label: "Temperature",
  FieldType: "Number",
  MaintFieldNum: 2,
  Unit: "°C",
  ValueText: "9",
  ...more,
});

test("a completion: its lines, what lacks, and what goes out", () => {
  const [step, result] = newLines([{ MaintStepNum: 5, Description: "Drain" }], [{ ...temperature, IsRequired: true }]);
  if (!step || !result) throw new Error("two lines");
  expect(lineFault(step)).toBeNull();
  expect(lineFault(result)).toBe("A value is required.");
  const lines = [
    { ...step, value: "1" },
    { ...result, value: "9" },
  ];
  expect(correctiveFault(lines, " ")).toMatch(/corrective actions/);
  expect(valuesOf(lines)).toMatchObject([
    { ItemOrder: 0, MaintStepNum: 5, MaintFieldNum: null, FieldType: "ChecklistStep", Label: "Drain", ValueText: "1" },
    { ItemOrder: 1, MaintStepNum: null, MaintFieldNum: 2, Unit: "°C", ValueText: "9", IsFlagged: true },
  ]);
});

test("a correction: what isn't changed keeps its flag, whatever the limits are today", () => {
  const before = { note: "", corrective: "" };
  const [line] = recordedLines([recorded({ IsFlagged: false })], [], [temperature]);
  if (!line) throw new Error("one line");
  expect(isLineFlagged(line)).toBe(false);
  expect(isLineFlagged({ ...line, value: "10" })).toBe(true);
  expect(changesOf([line], before, before)).toEqual([]);
  expect(changesOf([{ ...line, value: "5" }], before, { ...before, note: "Read wrongly" })).toEqual([
    "Temperature: 9 °C → 5 °C",
    "Note: (blank) → Read wrongly",
  ]);
  // Its field is gone: the limits aren't known any more.
  const [old] = recordedLines([recorded({})], [], []);
  expect(old && isLineFlagged({ ...old, value: "99" })).toBe(false);
});

test("the history in words", () => {
  const values = [
    recorded({ FieldType: "ChecklistStep", Label: "Drain", ValueText: "1" }),
    recorded({ FieldType: "ChecklistStep", Label: "Refill", ValueText: "0" }),
    recorded({}),
  ];
  expect(checklistText(values)).toBe("1 of 2, not done: Refill");
  expect(resultsText(values, "Cooled down ")).toBe("Temperature: 9 °C; Corrective actions: Cooled down");
});

test("setting an item up: what is asked for, and the whole of it as the API wants it", () => {
  const draft = { ...newDraft("2027-01-12"), name: " Filter " };
  expect(Object.values(faultsOf(draft)).filter(Boolean)).toEqual([]);
  expect(faultsOf({ ...draft, count: "0", lead: "366" })).toMatchObject({
    count: expect.stringContaining("1 to 1000"),
    lead: expect.stringContaining("0 to 365"),
  });
  expect(faultsOf({ ...draft, schedule: "Weekdays" }).weekdays).toBeTruthy();
  const number = { ...newField("a"), name: "Temperature", type: "Number" as const, min: "8", max: "2" };
  expect(fieldFaults(number)).toEqual({ max: "The minimum must not be greater than the maximum." });
  const body = bodyOf({
    ...draft,
    weekdays: 2,
    assigned: "G3",
    steps: [{ ...newStep("b"), text: "Drain" }],
    fields: [
      { ...number, max: "" },
      { ...newField("c"), name: "Leaks?", unit: "left over", type: "YesNo", failing: "Yes" },
    ],
  });
  expect(body.Item).toMatchObject({ ItemName: "Filter", Weekdays: 0, UserGroupNumAssigned: 3, UserNumAssigned: null });
  expect(body.Steps).toEqual([{ Description: "Drain", ImageFileName: "" }]);
  expect(body.Fields).toMatchObject([
    { HasMin: true, ValueMin: 8, HasMax: false, FailingAnswer: "No" },
    { Unit: "", FailingAnswer: "Yes" },
  ]);
  const again = draftOf(item({}), [{ MaintStepNum: 5, Description: "Drain" }], [temperature]);
  expect(bodyOf(again).Steps[0]).toMatchObject({ MaintStepNum: 5 });
  expect(again.fields[0]).toMatchObject({ min: "2", max: "8" });
  expect(moved(["a", "b", "c"], 2, -1)).toEqual(["a", "c", "b"]);
  expect(moved(["a"], 0, -1)).toEqual(["a"]);
});

test("files have the practice's time in their name, and nothing that a name can't have", async () => {
  const at = { day: "2027-01-12", minutes: 9 * 60 + 5 };
  expect(nameOf("C:\\photos\\gauge: 1?.jpg", at, false)).toBe("20270112-090500_gauge_ 1_.jpg");
  expect(nameOf("gauge (1).jpg", at, true)).toBe("20270112-090500_gauge _1_.jpg");
  expect(nameOf(`${"x".repeat(200)}.jpeg`, at, false)).toHaveLength(16 + 150);
  expect(pictureFault({ name: "a.pdf", size: 1 })).toMatch(/choose a picture/);
  expect(pictureFault({ name: "a.JPG", size: 1 })).toBeNull();
  const form = await formOf(new Blob(["abc"]), "a.jpg", "Result");
  const about = JSON.parse(await (form.get("About") as Blob).text());
  expect(about).toEqual({
    Use: "Result",
    FileName: "a.jpg",
    Sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  });
});
