// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ApiError } from "../../../api/client";
import {
  type ClockEvent,
  doneText,
  isMade,
  outsOf,
  refusalText,
  type State,
  spansOf,
  standingOf,
  standingText,
} from "./standing";

const now = Date.parse("2027-01-12T09:12:04-08:00");
const state = (more: Partial<State>): State => ({
  EmployeeNum: 1,
  LastClockStatus: "Home",
  IsOpen: false,
  Until: null,
  ClockedOut: null,
  ...more,
});
const refused = (code: string, more = {}) =>
  refusalText(new ApiError({ type: "", title: code, status: 409, code, ...more }, null));

test("where somebody stands", () => {
  expect(standingOf(state({ LastClockStatus: null }), now)).toBe("never");
  expect(standingOf(state({ IsOpen: true }), now)).toBe("in");
  expect(standingOf(state({ LastClockStatus: "Lunch", IsOpen: true }), now)).toBe("in");
  expect(standingOf(state({ LastClockStatus: "Lunch" }), now)).toBe("out");
  expect(standingOf(state({ LastClockStatus: "Break", IsOpen: true }), now)).toBe("break");
});

test("a clock-out entered ahead of time leaves somebody clocked in until then", () => {
  const Until = "2027-01-12T17:00:00-08:00";
  expect(standingOf(state({ Until, ClockedOut: Until }), now)).toBe("in");
  expect(standingOf(state({ Until, ClockedOut: Until }), Date.parse(Until))).toBe("out");
});

test("without breaks Lunch is called Break, and is sent as Lunch", () => {
  expect(outsOf(true).map(({ text }) => text)).toEqual(["Home", "Lunch", "Break"]);
  expect(outsOf(false)).toEqual([
    { value: "Home", text: "Home" },
    { value: "Lunch", text: "Break" },
  ]);
  expect(standingText(state({ LastClockStatus: "Lunch" }), "out", false)).toBe("Break");
  expect(doneText("Lunch", "2027-01-12T12:02:10-08:00", false)).toBe("Clocked out for Break at 12:02 PM.");
});

test("whether a punch is what the server has", () => {
  expect(isMade("In", state({ IsOpen: true }), "in")).toBe(true);
  expect(isMade("In", state({ LastClockStatus: "Break", IsOpen: true }), "break")).toBe(false);
  expect(isMade("Lunch", state({ LastClockStatus: "Lunch" }), "out")).toBe(true);
  expect(isMade("Lunch", state({ LastClockStatus: "Home" }), "out")).toBe(false);
  // At work again after lunch: the last status is still Lunch.
  expect(isMade("Lunch", state({ LastClockStatus: "Lunch", IsOpen: true }), "in")).toBe(false);
});

test("the refusals in the words of the Windows app", () => {
  expect(refused("too_early", { NotBefore: "07:45:00" })).toBe("Cannot clock in until 7:45 AM.");
  expect(refused("clocked_in_until", { Until: "2027-01-12T17:00:00-08:00" })).toBe("Already clocked in until 5:00 PM.");
  expect(refused("already_clocked_in")).toBe("Already clocked in.");
  expect(refused("something_else")).toBeNull();
});

test("what the server has of a day stands in the order of its times", () => {
  const event = (
    ClockEventNum: number,
    from: string,
    to: string | null,
    ClockStatus: "Home" | "Lunch" | "Break",
  ): ClockEvent => ({
    ClockEventNum,
    TimeDisplayed1: `2027-01-12T${from}:00-08:00`,
    TimeDisplayed2: to && `2027-01-12T${to}:00-08:00`,
    ClockStatus,
  });
  const spans = spansOf(
    [event(3, "13:00", null, "Lunch"), event(1, "07:52", "12:02", "Lunch"), event(2, "10:00", "10:12", "Break")],
    true,
  );
  expect(spans.map((one) => [one.from, one.to, one.for])).toEqual([
    ["7:52 AM", "12:02 PM", "Lunch"],
    ["10:00 AM", "10:12 AM", "Break"],
    ["1:00 PM", "", ""],
  ]);
});
