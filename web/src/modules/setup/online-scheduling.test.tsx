// SPDX-License-Identifier: AGPL-3.0-or-later
// Booking online: what is typed in a rule set, what is wrong in it, what is saved, and the page against the made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import {
  bodyOf,
  changesOf,
  type Draft,
  draftOf,
  newAutoRule,
  newVisit,
  openText,
  type Rule,
  ruleFault,
  whoText,
} from "./scheduling/rule";
import {
  lengthFrom,
  lengthOf,
  lengthTo,
  readBreaks,
  readCodes,
  readTimes,
  showTimes,
  timeOfDay,
} from "./scheduling/typed";
import { openAt } from "./testing";

giveSizes();

test("lengths, times, breaks and codes as they are typed", () => {
  expect([lengthOf("1:30"), lengthOf("0:00"), lengthOf("1:60"), lengthOf("90")]).toEqual([90, 0, null, null]);
  expect([lengthTo("1:30"), lengthTo("120:05")]).toEqual(["01:30:00", "120:05:00"]);
  expect([lengthFrom("00:30:00", "x"), lengthFrom(null, "1:00"), lengthFrom("00:30:30", "x")]).toEqual([
    "0:30",
    "1:00",
    "00:30:30",
  ]);
  expect([timeOfDay("8:05"), timeOfDay("24:00"), timeOfDay("24:00", true), timeOfDay("24:01", true)]).toEqual([
    485,
    null,
    1440,
    null,
  ]);
  expect(readBreaks("9:00-9:15, 12:00–13:00").value).toEqual([
    { Start: "09:00", End: "09:15" },
    { Start: "12:00", End: "13:00" },
  ]);
  expect(readBreaks("13:00-12:00").fault).toMatch(/ends before/);
  expect(readBreaks("noon").fault).toMatch(/Start-End/);
  const times = readTimes("Mo-We, Fr 8:00-12:00; 9:00-10:00").value ?? [];
  expect(times).toEqual([
    { Days: ["Monday", "Tuesday", "Wednesday", "Friday"], Start: "08:00", End: "12:00" },
    { Start: "09:00", End: "10:00" },
  ]);
  expect(showTimes(times)).toBe("Mo-We, Fr 08:00-12:00; 09:00-10:00");
  expect(readTimes("Xy 8:00-9:00").fault).toMatch(/Mo Tu We/);
  const isCode = (code: string) => code === "EX110";
  expect(readCodes("EX110, EX140 - EX394 EX110", isCode).value).toEqual(["EX110", "EX140-EX394"]);
  expect(readCodes("EX111", isCode).fault).toMatch(/not a procedure code/);
  expect(readCodes("EX394-EX140", isCode).fault).toMatch(/ends before/);
  expect(readCodes("", isCode).fault).toMatch(/type the procedure codes/);
});

const known = { typeName: () => "Check", isCode: () => false };
const visit = { ...newVisit(0, []), type: 3 };
const whole: Draft = { ...draftOf(null), name: "A", operatories: [1], visits: [visit] };
const fault = (more: Partial<Draft>) => ruleFault({ ...whole, ...more }, known)?.text ?? null;

test("what is wrong in a rule set, and where", () => {
  expect(fault({})).toBeNull();
  expect(fault({ name: " " })).toBe("General: type a name for the rule set.");
  expect(fault({ operatories: [] })).toMatch(/^General: check the operatories/);
  expect(fault({ visits: [] })).toMatch(/^Visit types: add/);
  expect(fault({ busy: [] })).toMatch(/also block a time/);
  expect(fault({ visits: [visit, { ...visit, key: 1 }] })).toBe("Visit types: Check is offered twice.");
  expect(fault({ visits: [{ ...visit, providers: [] }] })).toMatch(/its providers/);
  const { days } = draftOf(null);
  const monday = (more: object) => fault({ days: { ...days, Monday: { ...days.Monday, ...more } } });
  expect(monday({ close: "08:00" })).toBe("Hours: Monday: the close time is not after the open time.");
  expect(monday({ latest: "17:00" })).toMatch(/latest start is not between/);
  expect(monday({ breaks: "7:00-9:00" })).toMatch(/not inside the open hours/);
  expect(monday({ breaks: "7:00-9:00", isOpen: false })).toBeNull();
  expect(fault({ step: "0:00" })).toMatch(/^Booking/);
  expect(fault({ mostHeld: "0" })).toMatch(/no limit/);
  expect(fault({ isPacked: true, gapTo: "0:30" })).toMatch(/packing/);
  expect(fault({ gapTo: "0:30" })).toBeNull();
  expect(fault({ window: "" })).toMatch(/^Cancellation/);
  expect(fault({ feeCode: "EX1" })).toBe("Cancellation: EX1 is not a procedure code.");
  expect(fault({ reasons: [{ key: 0, reason: "Pain", type: 0, needsProcedures: false }] })).toMatch(/reason 1: choose/);
  expect(fault({ autoRules: [{ ...newAutoRule(0), name: "A", codes: "EX1-EX2", minutes: "5" }] })).toMatch(
    /^Releases: automatic rule 1: type the longest visit/,
  );
});

const stored = (): Rule => ({
  ...bodyOf({ ...draftOf(null), name: "A", operatories: [2, 1] }, null),
  RuleNum: 5,
  IsEnabled: false,
  Releases: { Presets: [{ ProvNum: 1 }], AutoRules: [] },
  Requests: { MaxPreferredTimes: 4, Length: "01:00:00" },
});

test("only what was changed is saved, and what no page shows stays", () => {
  const rule = stored();
  expect(rule.OperatoryNums).toEqual([1, 2]);
  expect(changesOf(draftOf(rule), rule)).toEqual({});
  const draft = { ...draftOf(rule), recallHold: "60", releases: true };
  expect(changesOf(draft, rule)).toMatchObject({
    Requests: { MaxPreferredTimes: 4, RecallHoldDays: 60 },
    Releases: { Presets: [{ ProvNum: 1 }], Enabled: true },
  });
  expect(Object.keys(changesOf(draft, rule))).toEqual(["Requests", "Releases"]);
  expect(openText(rule.Days)).toBe("Mon-Fri");
  expect([whoText(rule.Audiences), whoText(["Link"]), whoText([])]).toEqual([
    "Everyone",
    "Links in messages",
    "nobody",
  ]);
});

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const has = ["Setup", "PatientServicesSetup"];

test("a rule set is opened below the list, and the part with the fault comes up", async () => {
  const { last } = openAt("/setup/appointments/online", { has });
  fireEvent.click(await screen.findByRole("button", { name: "Made-up street, everyone" }));
  const nav = await screen.findByRole("navigation", { name: "Parts of the rule set" });
  fireEvent.click(within(nav).getByRole("button", { name: "Hours" }));
  fireEvent.change(screen.getByLabelText("Close, Friday"), { target: { value: "7:00" } });
  await expectNoAxeFaults();
  fireEvent.click(within(nav).getByRole("button", { name: "Booking" }));
  press("Save");
  await screen.findByText("Hours: Friday: the close time is not after the open time.");
  fireEvent.change(screen.getByLabelText("Close, Friday"), { target: { value: "14:00" } });
  press("Save");
  await waitFor(() => expect(last("PUT /api/v1/scheduling/rules/{}")).toBeDefined());
  const body = last("PUT /api/v1/scheduling/rules/{}")?.body as { Days: object[] };
  expect(Object.keys(body)).toEqual(["Days"]);
  expect(body.Days.at(-1)).toMatchObject({ Day: "Friday", Close: "14:00", Breaks: [{ Start: "12:00", End: "13:00" }] });
});

test("one is turned on in the list, and a new one needs a name", async () => {
  const { last } = openAt("/setup/appointments/online", { has });
  fireEvent.click(await screen.findByRole("switch", { name: "Enabled: Saturday opening" }));
  await waitFor(() => expect(last("PUT /api/v1/scheduling/rules/{}")?.body).toEqual({ IsEnabled: true }));
  press("Add");
  await screen.findByRole("heading", { name: "Add Rule Set" });
  press("Save");
  await screen.findByText("General: type a name for the rule set.");
  fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "New one" } });
  expect(screen.getByLabelText("Enabled")).toHaveProperty("checked", true);
  press("Save");
  await screen.findByText("General: check the operatories that may be booked online.");
  expect(last("POST /api/v1/scheduling/rules")).toBeUndefined();
});

test("Cancel asks before it loses what was typed in a rule set", async () => {
  openAt("/setup/appointments/online", { has });
  await screen.findByRole("switch", { name: "Enabled: Saturday opening" });
  press("Add");
  await screen.findByRole("heading", { name: "Add Rule Set" });
  fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "New one" } });
  press("Cancel");
  await screen.findByRole("dialog", { name: "Leave without saving?" });
  press("Stay");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByLabelText(/^Name/)).toHaveProperty("value", "New one");
  press("Cancel");
  await screen.findByRole("dialog", { name: "Leave without saving?" });
  press("Leave without saving");
  await waitFor(() => expect(screen.queryByRole("heading", { name: "Add Rule Set" })).toBeNull());
});
