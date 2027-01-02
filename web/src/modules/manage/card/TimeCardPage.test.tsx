// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { currentSession, type Session, setSession } from "../../../api/client";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { Lost, openAt, refuse } from "../testing";

giveSizes();
const address = "/time-cards/1";
const all = ["ManageModule", "TimecardsEditAll", "TimecardDeleteEntry"];
const grid = (name = "Time Card") => screen.findByRole("grid", { name });
const rowWith = async (text: RegExp | string) =>
  (await within(await grid()).findByText(text)).closest('[role="row"]') as HTMLElement;
const openRow = async (text: RegExp | string) =>
  fireEvent.doubleClick((await rowWith(text)).firstElementChild as Element);
const panel = async (name: string) => within(await screen.findByRole("complementary", { name }));
const update = /^PUT \/clockevents\/\d+$/;

test("the card of the current pay period, with its totals", async () => {
  openAt(address, { has: all });
  await screen.findByRole("heading", { name: "Time Card for Fran Dummy" });
  await screen.findByText("01/03/2027 - 01/16/2027");
  // Changed by hand: red, and said.
  expect((await rowWith("Forgot to clock in")).textContent).toContain("7:45 AM (changed by hand)");
  expect((await rowWith("Agreed")).textContent).toContain("Vacation");
  expect(within(await grid()).getByText("Totals")).toBeTruthy();
  await expectNoAxeFaults(document.body);
});

test("decimal hours, another period, and the next employee in the same one", async () => {
  openAt(address, { has: all });
  await within(await grid()).findAllByText("8:00");
  fireEvent.click(screen.getByRole("radio", { name: "Decimal" }));
  expect((await within(await grid()).findAllByText("8.00")).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: "Previous pay period" }));
  await screen.findByText("12/20/2026 - 01/02/2027");
  expect(window.location.search).toBe("?period=13");
  fireEvent.click(screen.getByRole("button", { name: "Next employee" }));
  await screen.findByRole("heading", { name: "Time Card for Ira Example" });
  expect(`${window.location.pathname}${window.location.search}`).toBe("/time-cards/2?period=13");
});

test("a clock event is corrected: only what is different goes out, with the version that was read", async () => {
  const { asked } = openAt(address, { has: all });
  await openRow("Forgot to clock in");
  const edit = await panel("Edit Clock Event");
  await expectNoAxeFaults(document.body);
  fireEvent.change(edit.getByRole("textbox", { name: "Overtime, override" }), { target: { value: "0:30" } });
  fireEvent.click(edit.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Edit Clock Event" })).toBeNull());
  const [sent, ...others] = asked.filter(({ name }) => update.test(name));
  expect(others).toHaveLength(0);
  expect(sent?.body).toEqual({ OTimeHours: "00:30:00" });
  expect(sent?.headers.get("If-Match")).toMatch(/^"\d+"$/);
  await within(await grid()).findAllByText(/^0:30/);
});

test("somebody else was faster: theirs is read, what one typed stays, and a person saves again", async () => {
  const { asked, events } = openAt(address, { has: all });
  await openRow("Forgot to clock in");
  const edit = await panel("Edit Clock Event");
  const stored = events.find((one) => one.Note === "Forgot to clock in");
  Object.assign(stored ?? {}, { Note: "Agreed by phone" });
  fireEvent.change(edit.getByRole("textbox", { name: "Overtime, override" }), { target: { value: "0:30" } });
  fireEvent.click(edit.getByRole("button", { name: "Save" }));
  await edit.findByText(/Someone else changed this just now/);
  expect((edit.getByRole("textbox", { name: "Note" }) as HTMLTextAreaElement).value).toBe("Agreed by phone");
  fireEvent.click(edit.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(asked.filter(({ name }) => update.test(name))).toHaveLength(2));
  await waitFor(() => expect(stored).toMatchObject({ Note: "Agreed by phone", OTimeHours: "00:30:00" }));
});

test("a clock-out ahead of time is asked about by the server", async () => {
  const { asked, events } = openAt(address, { has: all });
  const stored = events.find((one) => one.Note === "Forgot to clock in");
  const before = stored?.TimeDisplayed2;
  await openRow("Forgot to clock in");
  const edit = await panel("Edit Clock Event");
  const days = edit.getAllByRole("textbox", { name: "Displayed: day" });
  fireEvent.change(days[1] as HTMLElement, { target: { value: "01/14/2027" } });
  fireEvent.click(edit.getByRole("button", { name: "Save" }));
  const question = within(await screen.findByRole("dialog"));
  question.getByText("Clock-out is in the future. Save anyway?");
  fireEvent.click(question.getByRole("button", { name: "No" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  // Nothing was saved, and what was typed stands there still.
  expect(stored?.TimeDisplayed2).toBe(before);
  fireEvent.click(edit.getByRole("button", { name: "Save" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Yes" }));
  await waitFor(() => expect(stored?.TimeDisplayed2).toMatch(/^2027-01-14/));
  expect(asked.findLast(({ name }) => update.test(name))?.body.Answers).toEqual({ future_clock_out: "Yes" });
});

test("rate 2 and rate 3 never stand together", async () => {
  openAt(address, { has: all });
  await openRow("Forgot to clock in");
  const edit = await panel("Edit Clock Event");
  const field = (name: string) => edit.getByRole("textbox", { name: `${name} Time, override` }) as HTMLInputElement;
  fireEvent.change(field("Rate 2"), { target: { value: "1" } });
  expect(field("Rate 3").value).toBe("0");
  fireEvent.change(field("Rate 3"), { target: { value: "2" } });
  expect(field("Rate 2").value).toBe("0");
});

test("an adjustment: added, and deleted after a question", async () => {
  const { of, asked } = openAt(address, { has: all });
  await grid();
  fireEvent.click(screen.getByRole("button", { name: "Add Adjustment" }));
  const add = await panel("Add Adjustment");
  await expectNoAxeFaults(document.body);
  fireEvent.click(add.getByRole("button", { name: "Save" }));
  await add.findByText("Please enter valid Hours and Minutes.");
  expect(of("POST /timeadjusts")).toHaveLength(0);
  fireEvent.change(add.getByRole("textbox", { name: "Hours" }), { target: { value: "1.5" } });
  fireEvent.change(add.getByRole("textbox", { name: "Note" }), { target: { value: "Course" } });
  fireEvent.click(add.getByRole("button", { name: "Save" }));
  await rowWith("Course");
  expect(of("POST /timeadjusts")[0]?.body).toMatchObject({
    EmployeeNum: 1,
    RegHours: "01:30:00",
    TimeEntry: "2027-01-12T09:12:00-08:00",
  });
  await openRow("Course");
  const edit = await panel("Edit Time Adjustment");
  fireEvent.click(edit.getByRole("button", { name: "Delete" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
  await waitFor(async () => expect(within(await grid()).queryByText("Course")).toBeNull());
  expect(asked.filter(({ name }) => name.startsWith("DELETE /timeadjusts/"))).toHaveLength(1);
});

test("the note of the period is saved when one leaves it", async () => {
  const { of } = openAt(address, { has: all });
  const note = (await screen.findByRole("textbox", { name: "Note" })) as HTMLTextAreaElement;
  expect(note.value).toBe("Covered the front desk alone on Monday");
  fireEvent.blur(note);
  fireEvent.change(note, { target: { value: "Two late days" } });
  fireEvent.blur(note);
  await screen.findByText("The note is saved.");
  const sent = of("POST /payperiods/14/SetNote");
  expect(sent.map(({ body }) => body)).toEqual([{ EmployeeNum: 1, Note: "Two late days" }]);
});

test("a colleague's note shows, is never saved away, and is asked about when one has typed another", async () => {
  const { of, hear } = openAt(address, { has: all });
  const note = (await screen.findByRole("textbox", { name: "Note" })) as HTMLTextAreaElement;
  const byColleague = async (Note: string) => {
    await fetch("/api/v1/payperiods/14/SetNote", { method: "POST", body: JSON.stringify({ EmployeeNum: 1, Note }) });
    hear("timeadjust.updated", { Key: 990 });
  };
  await byColleague("Comes later on Friday");
  await waitFor(() => expect(note.value).toBe("Comes later on Friday"));
  fireEvent.blur(note);
  const sent = of("POST /payperiods/14/SetNote");
  expect(sent).toHaveLength(1);

  fireEvent.change(note, { target: { value: "Two late days" } });
  const reads = of("GET /clockevents/Timecard").length;
  await byColleague("Ill on Friday");
  await waitFor(() => expect(of("GET /clockevents/Timecard").length).toBeGreaterThan(reads));
  await waitFor(async () => {
    fireEvent.blur(note);
    await screen.findByText(/Stored now: Ill on Friday/);
  });
  const question = within(await screen.findByRole("dialog"));
  expect(of("POST /payperiods/14/SetNote")).toHaveLength(2);
  fireEvent.click(question.getByRole("button", { name: "Replace" }));
  await screen.findByText("The note is saved.");
  expect(of("POST /payperiods/14/SetNote").at(-1)?.body.Note).toBe("Two late days");
});

test("a note whose answer was lost stays, with a word about it", async () => {
  const { office } = openAt(address, { has: all });
  const note = (await screen.findByRole("textbox", { name: "Note" })) as HTMLTextAreaElement;
  office.instead = ({ name }) => {
    if (name.endsWith("/SetNote")) throw new Lost();
  };
  fireEvent.change(note, { target: { value: "Two late days" } });
  fireEvent.blur(note);
  await screen.findByText(/It may have been saved/);
  expect(note.value).toBe("Two late days");
});

test("a note that was refused because nobody was signed in goes out once the same person is signed in again", async () => {
  const { office, of } = openAt(address, { has: all });
  const note = (await screen.findByRole("textbox", { name: "Note" })) as HTMLTextAreaElement;
  const first = currentSession() as Session;
  office.instead = ({ name }) => {
    if (name.endsWith("/SetNote")) throw refuse(401, "session_ended");
  };
  fireEvent.change(note, { target: { value: "Two late days" } });
  fireEvent.blur(note);
  await waitFor(() => expect(currentSession()).toBeNull());
  office.instead = () => undefined;
  act(() => setSession({ ...first, SessionId: "s2" }));
  await screen.findByText("The note is saved.");
  const sent = of("POST /payperiods/14/SetNote");
  expect(sent).toHaveLength(2);
  expect(sent[1]?.body).toEqual(sent[0]?.body);
  expect(sent[1]?.headers.get("Openpms-Session")).toBe("s2");
});

test("Calc Daily works it out on the server, and says what has to be corrected first", async () => {
  const { of } = openAt("/time-cards/8", { has: all });
  await grid();
  fireEvent.click(screen.getByRole("button", { name: "More for this time card" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /Calc Daily/ }));
  await screen.findByText(/the employee did not clock out/);
  expect(of("POST /clockevents/Calculate")[0]?.body).toEqual({
    DateStart: "2027-01-03",
    DateEnd: "2027-01-16",
    EmployeeNums: [8],
    Parts: ["Daily"],
  });
});

test("one's own card that is closed says why, and nothing opens", async () => {
  const prefs = { ClockEventAllowBreak: "1", TimecardSecurityEnabled: "1", TimecardUsersDontEditOwnCard: "1" };
  openAt(address, { has: ["ManageModule"], prefs });
  await screen.findByText("You cannot modify your time card.");
  await openRow("Forgot to clock in");
  expect((await screen.findAllByText("You do not have permission to modify your time card.")).length).toBeGreaterThan(
    0,
  );
  expect(screen.queryByRole("complementary", { name: "Edit Clock Event" })).toBeNull();
  expect((screen.getByRole("textbox", { name: "Note" }) as HTMLTextAreaElement).readOnly).toBe(true);
});

test("breaks by themselves, without adjustments", async () => {
  openAt(`${address}?view=breaks`, { has: all });
  await within(await grid("Breaks")).findByText("10:12 AM");
  expect(screen.queryByRole("button", { name: "Add Adjustment" })).toBeNull();
});

test("who types the note and goes on to the next employee isn't asked, and the note is saved", async () => {
  const { of } = openAt(address, { has: all });
  const note = (await screen.findByRole("textbox", { name: "Note" })) as HTMLTextAreaElement;
  fireEvent.change(note, { target: { value: "Two late days" } });
  fireEvent.blur(note);
  fireEvent.click(screen.getByRole("button", { name: "Next employee" }));
  await screen.findByRole("heading", { name: "Time Card for Ira Example" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(of("POST /payperiods/14/SetNote")).toHaveLength(1);
});

test("who goes on to the next employee from an adjustment that isn't saved is asked once", async () => {
  openAt(address, { has: all });
  await grid();
  fireEvent.click(screen.getByRole("button", { name: "Add Adjustment" }));
  const form = await panel("Add Adjustment");
  fireEvent.change(form.getByRole("textbox", { name: "Note" }), { target: { value: "Made-up words" } });
  fireEvent.click(screen.getByRole("button", { name: "Next employee" }));
  fireEvent.click(await screen.findByRole("button", { name: "Leave without saving" }));
  await waitFor(() => expect(location.pathname).not.toBe(address));
  expect(screen.queryByRole("dialog")).toBeNull();
});
