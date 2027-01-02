// SPDX-License-Identifier: AGPL-3.0-or-later
// Scheduling of a planned appointment, from its page.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import * as made from "../made-up/day.mjs";
import { Practice, patients, Stream, settle } from "../testing";

giveSizes();

let practice: Practice;
let AptNum = 0;
beforeEach(() => {
  practice = new Practice(["AppointmentsModule", "AppointmentCreate", "AppointmentEdit"]);
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
  const day = made.period({ DateFrom: "2027-03-09", DateTo: "2027-03-09" }, patients) as unknown as {
    Appointments: { AptNum: number }[];
  };
  AptNum = day.Appointments[0]?.AptNum ?? 0;
  made.saveEdit(AptNum, { AptStatus: "Planned", Priority: "Normal" });
});
afterEach(() => {
  cleanup();
  practice.end();
});

const stored = {
  ReleaseNum: 71,
  PatNum: 1,
  Mode: "SelfSchedule",
  State: "Open",
  WaitingFor: [],
  OperatoryNums: [1],
  Windows: [],
  AnyTime: false,
  DateEarliest: "2027-03-01",
  DateLatest: "2099-03-30",
  DateTimeCreated: "2027-01-01T08:00:00-08:00",
};
const withRelease = (all: readonly object[]) => {
  practice.instead.set("/scheduling/releases", ({ name }) =>
    name.startsWith("GET") ? { status: 200, body: { Items: all, Next: null } } : { status: 201, body: stored },
  );
  practice.instead.set("/scheduling/releases/Preview", () => ({ status: 200, body: { Count: 3, WaitingFor: [] } }));
  practice.instead.set("/scheduling/releases/71", () => ({ status: 200, body: all[0] ?? stored }));
};
const open = async () => {
  history.replaceState(null, "", `/appointments/${AptNum}`);
  render(<Frame />);
  const card = (await screen.findByRole("heading", { name: "Scheduling" })).closest("section") as HTMLElement;
  return within(card);
};
const choose = (field: HTMLElement, text: string) => {
  const option = within(field).getByRole<HTMLOptionElement>("option", { name: text });
  fireEvent.change(field, { target: { value: option.value } });
};

test("a visit that isn't released is given to staff, and a soon one is ASAP at the appointment too", async () => {
  withRelease([]);
  const card = await open();
  expect(card.getByText("Not released")).toBeTruthy();
  fireEvent.click(card.getByRole("button", { name: "Change" }));
  const field = await screen.findByLabelText("How it gets its date");
  const here = within(field.closest("[data-panel]") as HTMLElement);
  choose(field, "Staff schedule it");
  choose(here.getByLabelText("Urgency"), "Soon");
  fireEvent.click(here.getByLabelText("Morning"));
  await expectNoAxeFaults();
  fireEvent.click(here.getByRole("button", { name: /^Save/ }));
  await waitFor(() => expect(practice.saves("/scheduling/releases")).toHaveLength(1));
  expect(practice.saves("/scheduling/releases")[0]?.body).toEqual({
    PlannedAptNum: AptNum,
    Mode: "StaffSchedule",
    Notify: true,
    Preferences: { Urgency: "Soon", PartsOfDay: ["Morning"], NeedsAssistant: false, WithNextRecall: false },
  });
  await waitFor(() =>
    expect(practice.asked.some(({ body }) => body?.Priority === "ASAP" && body?.AptNums?.[0] === AptNum)).toBe(true),
  );
  await settle();
});

test("handed to staff, an emptied note is empty, and another last day goes along", async () => {
  let all: object[] = [{ ...stored, PlannedAptNum: AptNum, NoteStaff: "Call first" }];
  const ofStaff = { ...stored, ReleaseNum: 72, PlannedAptNum: AptNum, Mode: "StaffSchedule", Windows: [] };
  withRelease(all);
  practice.instead.set("/scheduling/releases", () => ({ status: 200, body: { Items: all, Next: null } }));
  practice.instead.set("/scheduling/releases/72", () => ({ status: 200, body: ofStaff }));
  practice.instead.set("/Withdraw", () => {
    all = [ofStaff];
    return { status: 200, body: ofStaff };
  });
  const card = await open();
  await card.findByText("Online until 03/30/2099");
  fireEvent.click(card.getByRole("button", { name: "Change" }));
  const field = await screen.findByLabelText("How it gets its date");
  const here = within(field.closest("[data-panel]") as HTMLElement);
  choose(field, "Staff schedule it");
  fireEvent.change(here.getByLabelText("Note to staff"), { target: { value: "" } });
  fireEvent.change(here.getByLabelText("Latest"), { target: { value: "04/15/2099" } });
  fireEvent.blur(here.getByLabelText("Latest"));
  fireEvent.click(here.getByRole("button", { name: /^Save/ }));
  await waitFor(() => expect(practice.saves("/scheduling/releases/71/Withdraw")).toHaveLength(1));
  // Null would say that the note stays as it was.
  expect(practice.saves("/scheduling/releases/71/Withdraw")[0]?.body).toMatchObject({
    HandToStaff: true,
    NoteStaff: "",
  });
  await waitFor(() => expect(practice.saves("/scheduling/releases/72")).toHaveLength(1));
  expect(practice.saves("/scheduling/releases/72")[0]?.body).toEqual({ DateLatest: "2099-04-15", Notify: false });
  await settle();
});

test("one that the patient books is taken back in one save, and handed to staff in one", async () => {
  withRelease([{ ...stored, PlannedAptNum: AptNum }]);
  practice.instead.set("/Withdraw", () => ({ status: 200, body: { ...stored, State: "Withdrawn" } }));
  const card = await open();
  await card.findByText("Online until 03/30/2099");
  fireEvent.click(card.getByRole("button", { name: "Change" }));
  const field = await screen.findByLabelText("How it gets its date");
  const here = within(field.closest("[data-panel]") as HTMLElement);
  choose(field, "Staff schedule it");
  fireEvent.click(here.getByRole("button", { name: /^Save/ }));
  await waitFor(() => expect(practice.saves("/scheduling/releases/71/Withdraw")).toHaveLength(1));
  expect(practice.saves("/scheduling/releases/71/Withdraw")[0]?.body).toMatchObject({
    HandToStaff: true,
    Preferences: { Urgency: "Routine" },
  });
  expect(practice.saves("/scheduling/releases")).toHaveLength(0);
  await settle();
});

test("a release that loses its last day or all its operatories isn't said to be saved", async () => {
  withRelease([{ ...stored, PlannedAptNum: AptNum }]);
  const card = await open();
  await card.findByText("Online until 03/30/2099");
  fireEvent.click(card.getByRole("button", { name: "Change" }));
  const field = await screen.findByLabelText("How it gets its date");
  const here = within(field.closest("[data-panel]") as HTMLElement);
  fireEvent.change(here.getByLabelText("Latest"), { target: { value: "" } });
  fireEvent.blur(here.getByLabelText("Latest"));
  fireEvent.click(here.getByLabelText("Operatories"));
  fireEvent.click(await screen.findByRole("button", { name: "None" }));
  fireEvent.click(here.getByRole("button", { name: /^Save/ }));
  await here.findByText("Enter a date.");
  await here.findByText("Choose an operatory.");
  expect(screen.queryByText(/the release is saved/)).toBeNull();
  expect(practice.asked.filter(({ name }) => /^(PUT|POST).*releases\/71/.test(name))).toHaveLength(0);
  await settle();
});
