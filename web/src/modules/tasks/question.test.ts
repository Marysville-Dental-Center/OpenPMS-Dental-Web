// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { noFilter } from "./filter";
import { withPrefs } from "./invented";
import {
  addressOf,
  atTop,
  inList,
  type Place,
  placeIn,
  questionOf,
  type Showing,
  showingAtFirst,
  tabsOf,
} from "./question";

const today = "2027-01-12";
const usual = tabsOf(withPrefs({}).Prefs);
const older = tabsOf(withPrefs({ TasksUseRepeating: "1", TasksShowOpenTickets: "1" }).Prefs);
const plain: Showing = { finishedSince: null, withArchived: false, isByAppointment: false };
const nobody = { PatNum: null, ClinicNum: null };

test("which tabs there are", () => {
  expect(usual).toEqual(["User", "New", "Patient", "Main", "Reminders"]);
  expect(older).toEqual(["User", "New", "Open", "Patient", "Main", "Repeating", "Day", "Week", "Month"]);
});

test("the address says where one is, and back", () => {
  const places: readonly Place[] = [
    atTop("User", today),
    atTop("Day", today),
    { ...atTop("Week", today), day: "2027-02-01" },
    inList(atTop("Main", today), 110),
    inList(inList(atTop("Main", today), 110), 111),
  ];
  for (const place of places) expect(placeIn(addressOf(place, today), older, today)).toEqual(place);
  expect(addressOf(atTop("User", today), today)).toEqual({});
  expect(places.at(-1)).toMatchObject({ list: 111, top: 110 });
});

test("an address that isn't true here", () => {
  // Reminders instead of repeating lists: these have no days.
  expect(placeIn({ show: "week" }, usual, today)).toEqual(atTop("User", today));
  expect(placeIn({ show: "constructor", list: "x" }, usual, today)).toEqual(atTop("User", today));
  expect(placeIn({ show: "new", list: "5" }, usual, today).list).toBeNull();
  expect(placeIn({ show: "day", date: "tomorrow" }, older, today).day).toBe(today);
});

test("the question for the lists", () => {
  expect(questionOf(atTop("User", today), plain, null, nobody)).toEqual({ Tab: "User", Limit: 500 });
  const deep = inList(inList(atTop("Main", today), 110), 111);
  const all: Showing = { finishedSince: "", withArchived: true, isByAppointment: true };
  expect(questionOf(deep, all, noFilter, { PatNum: 7, ClinicNum: 5 })).toEqual({
    Tab: "Main",
    TaskListNum: 111,
    TopTaskListNum: 110,
    PatNum: 7,
    FinishedSince: "1900-01-01",
    IncludeArchived: true,
    SortByAppointment: true,
    ClinicNum: 5,
    Filter: "None",
    Limit: 500,
  });
  // New never has done tasks, and what isn't a list isn't sorted by appointment.
  expect(questionOf(atTop("New", today), { ...all, withArchived: false }, null, nobody)).toEqual({
    Tab: "New",
    Limit: 500,
  });
  expect(questionOf(atTop("Month", today), plain, null, nobody)).toMatchObject({ Tab: "Month", Date: today });
  expect(showingAtFirst(withPrefs({ TaskSortApptDateTime: "1" }).Prefs).isByAppointment).toBe(true);
});
