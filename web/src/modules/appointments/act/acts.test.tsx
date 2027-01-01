// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { pin, unpin } from "../../../app/pins";
import { missingIn } from "../../../app/rights";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import * as made from "../made-up/day.mjs";
import { Practice, patients, Stream, settle } from "../testing";
import { type Act, breakingOf, brokenOf, kindsCharted, nextsOf, type Subject, subjectOf, toDo, whyNot } from "./rules";

giveSizes();

const all = [
  "AppointmentsModule",
  "AppointmentCreate",
  "AppointmentEdit",
  "AppointmentMove",
  "AppointmentResize",
  "AppointmentDelete",
  "ApptConfirmStatusEdit",
  "ProcComplCreate",
  "TextMessageSend",
];

// ---- The rules ---------------------------------------------------------------------------------------------------------------------------

const today = "2027-01-12";
const one = subjectOf(
  {
    AptNum: 7,
    ETag: '"1"',
    AptStatus: "Scheduled",
    AptDateTime: "2027-01-12T09:00:00-08:00",
    PatNum: 912,
    ProcDescript: "Crown",
  },
  { LName: "Sample", FName: "Anna", MiddleI: "", Preferred: "" } as Parameters<typeof subjectOf>[1],
  [5],
);
const granted = (names: readonly string[]) => ({
  missing: (name: Parameters<typeof missingIn>[1]) => missingIn(names.map((PermType) => ({ PermType })) as never, name),
});
const settings = (prefs: Record<string, string> = {}) =>
  ({
    Prefs: Object.entries(prefs).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
    ProcedureCodes: [{ CodeNum: 6, ProcCode: "D9986" }],
  }) as unknown as Parameters<typeof whyNot>[3];
const why = (name: Act, more: Partial<Subject> = {}, prefs = {}, has: readonly string[] = all) => {
  const { needs, why: reason } = whyNot(name, { ...one, ...more }, granted(has), settings(prefs), today);
  return needs ?? reason ?? null;
};

test("what may be done with an appointment, in the words of the Windows app", () => {
  for (const name of ["pin", "unschedule", "break", "asap", "complete", "delete"] as const)
    expect(why(name)).toBeNull();
  const note = { AptStatus: "PtNote" } as const;
  expect(why("break", note)).toBe("Patient Notes cannot be broken.");
  expect(why("unschedule", note)).toBe("Patient Notes cannot be sent to the Unscheduled List.");
  const complete = { AptStatus: "Complete" } as const;
  expect(why("pin", complete)).toBe("Not allowed to move completed appointments.");
  expect(why("break", complete)).toMatch(/Completed/i);
  expect(why("delete", complete)).toMatch(/Complete/i);
  expect(why("pin", { isRestricted: true })).toContain("patient restriction");
  expect(why("unschedule", {}, {}, ["AppointmentEdit"])).not.toBeNull();
  // A planned one is copied to the pinboard, so it needs no right to move.
  expect(why("pin", { AptStatus: "Planned" }, {}, [])).toBeNull();
});

test("Set Complete: not ahead of time and not without procedures, unless the practice allows it", () => {
  const later = { AptDateTime: "2027-01-13T09:00:00-08:00" };
  expect(why("complete", later)).toBe("Not allowed to set future appointments complete.");
  expect(why("complete", later, { ApptAllowFutureComplete: "1" })).toBe(
    "Not allowed to set procedures complete with future dates.",
  );
  expect(why("complete", later, { ApptAllowFutureComplete: "1", FutureTransDatesAllowed: "1" })).toBeNull();
  expect(why("complete", { CodeNums: [] })).toBe("Appointments without procedures attached cannot be set complete.");
  expect(why("complete", { CodeNums: [] }, { ApptAllowEmptyComplete: "1" })).toBeNull();
  expect(why("complete", { CodeNums: [], AptStatus: "PtNote" })).toBeNull();
});

test("missed and canceled as the practice charts them, and only what somebody has entered is sent", () => {
  const kinds = ["0", "1", "2", "3"].map((BrokenApptProcedure) =>
    kindsCharted(settings({ BrokenApptProcedure }).Prefs),
  );
  expect(kinds).toEqual([[], ["Missed"], ["Cancelled"], ["Missed", "Cancelled"]]);
  const both = breakingOf(["Missed", "Cancelled"]);
  expect(both.kind).toBeNull();
  expect(toDo(both, settings(), today)).toBe("Choose missed or canceled.");
  const missed = breakingOf(["Missed"]);
  expect(toDo(missed, settings(), today)).toBeNull();
  expect(brokenOf(missed, settings())).toEqual({ BreakType: "Missed" });
  expect(brokenOf({ ...missed, fee: 2550, note: "Called twice" }, settings())).toEqual({
    BreakType: "Missed",
    ProcFee: 25.5,
    Note: "Called twice",
  });
  expect(brokenOf({ ...missed, isCharged: false }, settings())).toEqual({
    BreakType: "Missed",
    IsProcedureCharted: false,
  });
  expect(toDo({ ...missed, date: "2027-01-13" }, settings(), today)).toContain("future dates");
  // The practice has no code for a canceled one: nothing is charged.
  expect(brokenOf({ ...missed, kind: "Cancelled", fee: 100 }, settings())).toEqual({ BreakType: "Cancelled" });
});

test("a recall that the practice keeps off the Unscheduled List is deleted instead", () => {
  const free = () => ({});
  expect(nextsOf(one, free).map((each) => each.value)).toEqual(["Unscheduled", "Pinboard", "Stay"]);
  expect(nextsOf({ ...one, isRecall: true }, free).map((each) => each.value)).toEqual(["Delete", "Pinboard", "Stay"]);
  const [first] = nextsOf(one, (name) => (name === "unschedule" ? { needs: "Appointment Move" } : {}));
  expect(first?.why).toContain("Appointment Move");
});

// ---- Through the page -------------------------------------------------------------------------------------------------------------------

let practice: Practice;
const before = HTMLElement.prototype.scrollIntoView;
beforeEach(() => {
  practice = new Practice([...all]);
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => {
  cleanup();
  practice.end();
  Element.prototype.scrollIntoView = before;
});

const box = (AptNum: number) => document.querySelector<HTMLElement>(`[data-appointment="${AptNum}"]`);
const now = (AptNum: number) => made.appointment(AptNum)?.one as unknown as Record<string, unknown> | undefined;
/** The first one in a doctor's operatory after lunch, of a day of their own for each test. */
async function start(day: string) {
  history.replaceState(null, "", `/appointments/book?date=${day}`);
  render(<Frame />);
  await screen.findByRole("region", { name: /^Appointments on / });
  const found = made
    .period({ DateFrom: day, DateTo: day }, patients)
    .Appointments.filter(({ Op, AptDateTime }) => Op === 1 && AptDateTime.slice(11, 13) >= "13");
  const [first] = found;
  if (!first) throw new Error("nobody comes on this day");
  return first.AptNum;
}
async function menu(AptNum: number, ...entries: (string | RegExp)[]) {
  const element = box(AptNum);
  if (!element) throw new Error("not in the book");
  fireEvent.contextMenu(element, { clientX: 300, clientY: 300 });
  for (const name of entries) fireEvent.click(await screen.findByRole("menuitem", { name }));
}
const dialog = () => screen.findByRole("dialog");

test("the menu has the old entries in the old order, and Break its own", async () => {
  const AptNum = await start("2027-02-01");
  await menu(AptNum);
  const names = screen.getAllByRole("menuitem").map((entry) => entry.querySelector("span:nth-child(2)")?.textContent);
  expect(names.slice(0, 7)).toEqual([
    "Copy to Pinboard",
    "Send to Unscheduled List",
    "Break Appointment",
    "Mark as ASAP",
    "Set Complete Not allowed to set future appointments complete.",
    "Delete",
    "Patient Appointments",
  ]);
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("menuitem", { name: /^Break Appointment/ }));
  const broken = screen.getAllByRole("menuitem").map((entry) => entry.textContent);
  expect(broken).toEqual([
    "Break Appointment",
    "Missed - Send to Unscheduled List",
    "Missed - Copy To Pinboard",
    "Missed - Leave on Appt Book",
    "Canceled - Send to Unscheduled List",
    "Canceled - Copy To Pinboard",
    "Canceled - Leave on Appt Book",
  ]);
  expect(document.activeElement?.textContent).toBe("Missed - Send to Unscheduled List");
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "ArrowLeft" });
  await waitFor(() => expect(document.activeElement?.textContent).toMatch(/^Break Appointment/));
  await settle();
});

test("broken and missed: the charge as the practice has it, the commlog, and it leaves the book", async () => {
  const AptNum = await start("2027-02-02");
  await menu(AptNum, /^Break Appointment/, "Missed - Send to Unscheduled List");
  const question = await dialog();
  expect(within(question).getByRole("heading").textContent).toBe("Break this appointment");
  const radio = (name: string) => within(question).getByRole<HTMLInputElement>("radio", { name });
  expect([radio("Missed").checked, radio("Unscheduled List").checked]).toEqual([true, true]);
  await waitFor(() =>
    expect(within(question).getByRole<HTMLInputElement>("textbox", { name: "Amount" }).value).toBe("50.00"),
  );
  await expectNoAxeFaults();
  fireEvent.click(within(question).getByRole("button", { name: "Break" }));
  await screen.findByText(/: broken \(missed\), now on the Unscheduled List$/);
  const [save] = practice.saves("/Break");
  expect(save?.body).toMatchObject({ Broken: { BreakType: "Missed" }, Then: "Unscheduled" });
  expect(save?.body.Broken.ProcFee).toBeUndefined();
  expect(save?.headers.get("If-Match")).toBeTruthy();
  await waitFor(() => expect(practice.saves("/commlogs/Batch")).toHaveLength(1));
  expect(practice.saves("/commlogs/Batch")[0]?.body).toMatchObject({
    Origin: "Appointment",
    Items: [{ TypeAuto: "APPT", Note: expect.stringMatching(/^Appt BROKEN for .*Tue 02\/02\/2027 \d+:\d\d [AP]M$/) }],
  });
  await waitFor(() => expect(box(AptNum)).toBeNull());
});

test("nobody has said why: the button waits; another amount is sent, and without the charge nothing is charted", async () => {
  practice.set({ BrokenApptCommLog: "0" });
  const AptNum = await start("2027-02-03");
  fireEvent.click(box(AptNum) as HTMLElement);
  fireEvent.click(await screen.findByRole("button", { name: "More for this appointment" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Break Appointment/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Canceled - Leave on Appt Book" }));
  const question = await dialog();
  const amount = await within(question).findByRole<HTMLInputElement>("textbox", { name: "Amount" });
  await waitFor(() => expect(amount.value).toBe("25.00"));
  fireEvent.change(amount, { target: { value: "" } });
  fireEvent.blur(amount);
  const press = () => fireEvent.click(within(question).getByRole("button", { name: "Break" }));
  press();
  expect(practice.saves("/Break")).toHaveLength(0);
  fireEvent.change(amount, { target: { value: "10" } });
  press();
  await screen.findByText(/: broken \(canceled\)$/);
  expect(practice.saves("/Break")[0]?.body).toMatchObject({
    Broken: { BreakType: "Cancelled", ProcFee: 10 },
    Then: "Stay",
  });
  expect(now(AptNum)?.AptStatus).toBe("Broken");
  await settle();
  expect(practice.saves("/commlogs/Batch")).toHaveLength(0);
});

test("to the Unscheduled List and back to its place", async () => {
  const AptNum = await start("2027-02-04");
  const was = { ...now(AptNum) };
  await menu(AptNum, "Send to Unscheduled List");
  fireEvent.click(within(await dialog()).getByRole("button", { name: "Send" }));
  await screen.findByText(/: on the Unscheduled List$/);
  expect(now(AptNum)).toMatchObject({ AptStatus: "UnschedList", Op: null });
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  await screen.findByText(/: back at Thu 02\/04\/2027 /);
  expect(now(AptNum)).toMatchObject({ AptStatus: "Scheduled", Op: was.Op, AptDateTime: was.AptDateTime });
});

test("where it must be broken before it goes, that is asked with it", async () => {
  practice.set({ BrokenApptRequiredOnMove: "1", BrokenApptProcedure: "0" });
  const AptNum = await start("2027-02-05");
  await menu(AptNum, "Send to Unscheduled List");
  const question = await dialog();
  const send = () => within(question).getByRole("button", { name: "Send" });
  expect(send().getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(within(question).getByRole("radio", { name: "Canceled" }));
  fireEvent.click(within(question).getByRole("checkbox", { name: "Charge for the canceled visit" }));
  fireEvent.click(send());
  await screen.findByText(/: on the Unscheduled List$/);
  expect(practice.saves("/Unschedule")[0]?.body.Broken).toEqual({
    BreakType: "Cancelled",
    IsProcedureCharted: false,
  });
  // What was entered for it isn't undone by putting it back.
  expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  await settle();
});

test("on the ASAP list and off it; deleted, with its note kept", async () => {
  const AptNum = await start("2027-02-08");
  made.saveEdit(AptNum, { Priority: "Normal", Note: "Mornings are best, and never on a day with rain." });
  cleanup();
  await start("2027-02-08");
  await menu(AptNum, "Mark as ASAP");
  await screen.findByText(/: on the ASAP list$/);
  expect(now(AptNum)?.Priority).toBe("ASAP");
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  await screen.findByText(/: not on the ASAP list$/);
  expect(now(AptNum)?.Priority).toBe("Normal");
  await settle();
  await menu(AptNum, "Delete");
  const question = await dialog();
  expect(question.textContent).toContain("Mornings are best, and never o...");
  // The harmless one has the keyboard.
  expect(document.activeElement?.textContent).toBe("Cancel");
  fireEvent.click(within(question).getByRole("button", { name: "Delete" }));
  await screen.findByText(/: appointment deleted$/);
  expect(practice.saves("/Remove")[0]?.body).toEqual({
    AptNums: [AptNum],
    Source: "Schedule",
    SaveNotesInCommlog: true,
  });
  await waitFor(() => expect(box(AptNum)).toBeNull());
});

test("what the API refuses stays as it was, with its reason", async () => {
  const AptNum = await start("2027-02-09");
  const problem = { type: "about:blank", title: "Protected", status: 409, code: "completed_procedures" };
  practice.instead.set("/SetPriority", () => ({ status: 409, body: problem }));
  await menu(AptNum, "Mark as ASAP");
  await screen.findByText(/stays as it was/);
});

test("over the pinboard to another day: the card, and by key into the book", async () => {
  const AptNum = await start("2027-02-10");
  await menu(AptNum, "Copy to Pinboard");
  // In a narrow window the cards lie behind a button.
  fireEvent.click(await screen.findByRole("button", { name: /, pinboard: 1$/ }));
  const board = await screen.findByRole("region", { name: "Pinboard" });
  const more = await within(board).findByRole("button", { name: /on the pinboard$/ });
  // It stays where it is until it has its new place.
  expect(box(AptNum)).not.toBeNull();
  await expectNoAxeFaults();
  act(() => history.pushState(null, "", "/appointments/book?date=2027-02-11"));
  cleanup();
  await start("2027-02-11");
  fireEvent.click(await screen.findByRole("button", { name: /, pinboard: 1$/ }));
  const there = await screen.findByRole("region", { name: "Pinboard" });
  fireEvent.click(await within(there).findByRole("button", { name: /on the pinboard$/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Put in the book" }));
  const key = async (name: string) =>
    act(async () => void fireEvent.keyDown(document.activeElement ?? document.body, { key: name }));
  await key("ArrowDown");
  await key("Enter");
  await waitFor(() => expect(practice.saves("/Move")).toHaveLength(1));
  expect(practice.saves("/Move")[0]?.body).toMatchObject({
    Source: "Pinboard",
    AptDateTime: expect.stringMatching(/^2027-02-11T01:10:00/),
    Op: 1,
  });
  await waitFor(() => expect(box(AptNum)).not.toBeNull());
  await waitFor(() => expect(within(there).queryByRole("button", { name: /on the pinboard$/ })).toBeNull());
  expect(more).toBeTruthy();
  unpin(AptNum);
  await settle();
});

test("a quick hand pulls a card off the pinboard, though it never moved on it", async () => {
  const AptNum = await start("2027-02-10");
  act(() => pin(AptNum));
  fireEvent.click(await screen.findByRole("button", { name: /, pinboard: 1$/ }));
  const board = await screen.findByRole("region", { name: "Pinboard" });
  const card = (await within(board).findByRole("button", { name: /on the pinboard$/ })).closest("li") as HTMLElement;
  const mouse = { pointerType: "mouse", pointerId: 1, button: 0, buttons: 1 };
  const isHeld = () => document.querySelector("[data-held]") !== null;
  fireEvent.pointerDown(card, { ...mouse, clientX: 10, clientY: 10 });
  expect(isHeld()).toBe(false);
  fireEvent.pointerLeave(card, { ...mouse, clientX: 10, clientY: 90 });
  await waitFor(() => expect(isHeld()).toBe(true));
  fireEvent.keyDown(document.body, { key: "Escape" });
  await waitFor(() => expect(isHeld()).toBe(false));
  act(() => unpin(AptNum));
  await settle();
});

test("the patient's numbers are called from the menu", async () => {
  const AptNum = await start("2027-04-21");
  await menu(AptNum, /^Call Home Phone/);
  await screen.findByRole("heading", { name: "Call" });
  await settle();
});

test("the chart of orthodontics is in the menu where the practice wants it there", async () => {
  practice.set({ ApptModuleShowOrthoChartItem: "1" });
  const AptNum = await start("2027-04-20");
  await menu(AptNum, "Go To Ortho Chart");
  await waitFor(() => expect(location.pathname).toBe(`/patients/${now(AptNum)?.PatNum}/ortho`));
  await settle();
});

test("Set Complete completes no procedures that one hasn't seen, and says which there are now", async () => {
  practice.set({ ApptAllowFutureComplete: "1", FutureTransDatesAllowed: "1" });
  const AptNum = await start("2027-04-19");
  const shown = String(now(AptNum)?.ProcDescript);
  // On another computer, and nobody has told this page yet.
  made.saveWhole(
    { AptNum, Appointment: { ProcDescript: "Something else" }, ProcNums: [] },
    patients,
    String(now(AptNum)?.ETag),
  );
  made.confirm(AptNum, 506);
  await menu(AptNum, "Set Complete");
  const told = await screen.findByText(/so it was not set complete/);
  expect(told.textContent).toContain(`This screen showed: ${shown}. The appointment has now: Something else.`);
  expect(now(AptNum)?.AptStatus).toBe("Scheduled");
  await settle();
});

test("the practice's confirmation text from the menu, and its status with it", async () => {
  practice.instead.set("/comm/texts", ({ name }) =>
    name.startsWith("GET") ? undefined : { status: 201, body: { State: "Sent", ErrorCode: null } },
  );
  practice.instead.set("/comm/texts/Check", () => ({
    status: 200,
    body: { Allowed: true, Code: null, NeedsQuietHoursConfirmation: false, RemainingToday: 200 },
  }));
  const AptNum = await start("2027-04-15");
  // Left message. One that is confirmed would stay so.
  made.confirm(AptNum, 506);
  await menu(AptNum, "Send Confirmation Text");
  const panel = await screen.findByRole("complementary", { name: /^Text to / });
  const send = await within(panel).findByRole("button", { name: /^Send/ });
  await waitFor(() => expect(send.getAttribute("aria-disabled")).toBeNull());
  expect(practice.saves("/comm/texts")).toHaveLength(0);
  await expectNoAxeFaults();
  fireEvent.click(send);
  await waitFor(() => expect(practice.saves("/ConfirmMany")).toHaveLength(1));
  expect(practice.saves("/comm/texts")).toHaveLength(1);
  expect(practice.saves("/ConfirmMany")[0]?.body).toMatchObject({ AptNums: [AptNum], Source: "ScheduleMessage" });
  await settle();
});

test("who can't get a text at all is named with the reason, at a late hour too", async () => {
  practice.instead.set("/comm/texts/Check", () => ({
    status: 200,
    body: { Allowed: false, Code: "opted_out", NeedsQuietHoursConfirmation: true, RemainingToday: 200 },
  }));
  const AptNum = await start("2027-04-16");
  await menu(AptNum, "Send Confirmation Text");
  const panel = await screen.findByRole("complementary", { name: /^Text to / });
  await within(panel).findByText("Left out: 1");
  expect(panel.textContent).toContain("Wants no such messages any more");
  fireEvent.click(within(panel).getByRole("button", { name: /^Send/ }));
  await settle();
  expect(practice.saves("/comm/texts")).toHaveLength(0);
});

// ---- On paper ----------------------------------------------------------------------------------------------------------------------------

/** The menu of the first scheduled appointment of the day, and there an entry of Print. */
const printFrom = async (entry: string) => {
  vi.stubGlobal("print", () => void setTimeout(() => window.dispatchEvent(new Event("afterprint"))));
  history.replaceState(null, "", "/appointments/book?date=2027-08-03");
  render(<Frame />);
  await screen.findByRole("region", { name: /^Appointments on / });
  const visit = await waitFor(() => {
    const found = document.querySelector("[data-appointment]");
    if (!found) throw new Error("no appointment yet");
    return found;
  });
  fireEvent.contextMenu(visit, { clientX: 20, clientY: 20 });
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Print/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: entry }));
};
const practiceOfPaper = () => {
  const practice = new Practice([...all, "FamilyModule", "CommlogCreate"]);
  practice.instead.set("/sheets/Fill", () => ({
    status: 200,
    body: { Sheet: { SheetType: "RoutingSlip", Width: 850, Height: 1100 }, Fields: [], Grids: [] },
  }));
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
  return practice;
};

test("a routing slip by the layout that everybody has, and in the audit trail before it is printed", async () => {
  const practice = practiceOfPaper();
  await printFrom("Routing Slip");
  await waitFor(() => expect(practice.saves("/audit/trail/Printing")).toHaveLength(1));
  const [filled] = practice.saves("/sheets/Fill");
  expect(filled?.body).toEqual({ BuiltIn: "RoutingSlip", AptNum: expect.any(Number) });
  expect(practice.saves("/audit/trail/Printing")[0]?.body).toMatchObject({
    Kind: "Sheet",
    Name: "Routing Slip",
    Action: "Previewed",
  });
  await settle();
  // Only a card is sent to somebody.
  expect(practice.saves("/commlogs/Batch")).toHaveLength(0);
  practice.end();
});

test("with several layouts for a routing slip somebody chooses, and without an answer nothing is printed", async () => {
  const practice = practiceOfPaper();
  const own = (SheetDefNum: number, Description: string) => ({ SheetDefNum, SheetType: "RoutingSlip", Description });
  practice.give("SheetDefs", [own(72, "Short slip"), own(71, "Long slip")]);
  await printFrom("Routing Slip");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
  await settle();
  expect(practice.saves("/sheets/Fill")).toHaveLength(0);
  cleanup();
  await printFrom("Routing Slip");
  const question = await screen.findByRole("dialog");
  expect(
    within(question)
      .getAllByRole("button")
      .map((one) => one.textContent),
  ).toEqual(expect.arrayContaining(["Long slip", "Short slip", "Cancel"]));
  fireEvent.click(within(question).getByRole("button", { name: "Short slip" }));
  await waitFor(() => expect(practice.saves("/audit/trail/Printing")).toHaveLength(1));
  expect(practice.saves("/sheets/Fill")[0]?.body).toEqual({ SheetDefNum: 72, AptNum: expect.any(Number) });
  expect(practice.saves("/audit/trail/Printing")[0]?.body).toMatchObject({ Kind: "Sheet", SheetDefNum: 72 });
  practice.end();
});

test("a card has the visits after today, and its commlog only when somebody says that it came out", async () => {
  const practice = practiceOfPaper();
  const visit = (AptDateTime: string, AptStatus = "Scheduled") => ({ AptNum: 1, AptStatus, AptDateTime });
  practice.instead.set("/AppointmentsShown", ({ name }) => {
    const PatNum = Number(name.split("/")[2]);
    const Items = [visit("2001-01-02T09:00:00"), visit("2093-02-03T09:00:00"), visit("2093-02-04T09:00:00", "Broken")];
    return { status: 200, body: { Items, Undated: [], Family: [{ PatNum, FName: "Ines" }], Patient: { PatNum } } };
  });
  for (const { PatNum } of patients)
    practice.instead.set(`/patients/${PatNum}`, () => ({
      status: 200,
      body: {
        PatNum,
        Guarantor: PatNum,
        FName: "Ines",
        LName: "Demo",
        Address: "1 Example Street",
        City: "Sampletown",
      },
    }));
  await printFrom("Print Card");
  const words = await waitFor(() => {
    const paper = document.querySelector("[data-paper]");
    if (!paper) throw new Error("no paper yet");
    return paper.textContent;
  });
  expect(words).toContain("Ines: 2/3/2093 9:00 AM");
  expect(words).not.toContain("2001");
  expect(words).not.toContain("2/4/2093");
  expect(words).toContain("Ines Demo");
  const asks = await screen.findByRole("dialog");
  expect(practice.saves("/commlogs/Batch")).toHaveLength(0);
  fireEvent.click(within(asks).getByRole("button", { name: "Write the commlog" }));
  await waitFor(() => expect(practice.saves("/commlogs/Batch")).toHaveLength(1));
  expect(practice.saves("/commlogs/Batch")[0]?.body.Items[0]).toMatchObject({ Note: "Appointment card sent" });
  practice.end();
});
