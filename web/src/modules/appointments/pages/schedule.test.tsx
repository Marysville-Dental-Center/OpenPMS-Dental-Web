// SPDX-License-Identifier: AGPL-3.0-or-later
// The first slice (docs/plan.md) against the made-up practice of made-up/day.mjs: the day, a status with one click, the way back, a colleague.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { pin, unpin } from "../../../app/pins";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import * as made from "../made-up/day.mjs";

giveSizes();

const day = "2027-01-12";
const patients = Array.from({ length: 300 }, (_, index) => ({
  PatNum: 900 + index,
  Guarantor: 900 + index,
  LName: `Sample${index}`,
  FName: "Anna",
  MiddleI: "",
  Preferred: "",
  Age: 40,
  HmPhone: "(503)555-0101",
  WkPhone: "",
  WirelessPhone: "",
}));
let has: string[] = [];
let eventNum = 1;
/** What a test has put on the pinboard. */
const pinned: number[] = [];
/** This one is a planned appointment yet: it has no time, and is scheduled as a new one. */
let planned = 0;
/** The view that the user had last. */
let mine: object[] = [];
let isBroken = false;
/** Whether the day comes with a save. */
let hasScreen = true;
const asked: { name: string; headers: Headers; body: unknown; view: string | null }[] = [];
const names = () => asked.map((one) => one.name);

/** What a save answers with, as the API does it: no version of its own, but the day beside it has one for each appointment. */
function saved(one: object, screenOf: string | null) {
  eventNum += 1;
  const query = new URLSearchParams(screenOf?.split("?")[1]);
  const Body = made.period({ DateFrom: query.get("DateFrom") ?? day, DateTo: query.get("DateTo") ?? day }, patients);
  const Operation = "getAppointmentPeriod";
  const Screen = hasScreen
    ? { Operation, Result: "There", Body, AsOf: `a.${eventNum}` }
    : { Operation, Result: "Failed" };
  return { ...made.plain(one), Screen };
}

async function serve(
  address: string,
  { method = "GET", headers, body }: { method?: string; headers: Headers; body?: string },
) {
  const { pathname, searchParams } = new URL(address, "http://localhost");
  const name = `${method} ${pathname}`;
  const sent = body ? JSON.parse(body) : undefined;
  asked.push({ name, headers, body: sent, view: searchParams.get("ApptViewNum") });
  const say = (answer?: unknown, { status = 200 }: { status?: number } = {}) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: {
        "Content-Type": "application/json",
        ...(method === "GET" && { "Openpms-As-Of": `a.${eventNum}` }),
      },
    });
  const User = { UserNum: 1, UserName: "Fran Dummy" };
  if (pathname === "/app/session")
    return say({
      SessionId: "s1",
      CsrfToken: "c",
      User,
      EndsAt: "2030-01-01T00:00:00Z",
      IdleMinutes: 20,
      Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
      Version: "0",
    });
  if (pathname === "/api/v1/auth/me") return say({ User, Permissions: has.map((PermType) => ({ PermType })) });
  if (pathname === "/api/v1/capabilities") return say({ TimeZone: "America/Los_Angeles" });
  if (pathname === "/api/v1/referencedata")
    return say({
      Items: made.referenceData((searchParams.get("Lists") ?? "").split(",")),
      ServerDateTime: new Date().toISOString(),
    });
  if (pathname === "/api/v1/appointments/Period") {
    const all = made.period(
      {
        DateFrom: searchParams.get("DateFrom") ?? day,
        DateTo: searchParams.get("DateTo") ?? day,
        PinnedAptNums: searchParams.get("PinnedAptNums") ?? "",
        ApptViewNum: searchParams.get("ApptViewNum") ?? undefined,
      },
      patients,
    );
    const Appointments = all.Appointments.map((one) =>
      one.AptNum === planned ? { ...one, AptStatus: "Planned", AptDateTime: null } : one,
    );
    return say({ ...all, Appointments });
  }
  if (pathname === "/api/v1/userodapptviews")
    return isBroken
      ? say({ code: "internal", title: "", status: 500 }, { status: 500 })
      : say({ Items: mine, HasMore: false });
  if (pathname === "/api/v1/patients/Search")
    return say({
      Items: patients.filter((one) => sent.PatNums?.includes(one.PatNum)),
      HasMore: false,
      ServerDateTime: new Date().toISOString(),
    });
  const AptNum = Number(/\/(\d+)\//.exec(pathname)?.[1]);
  if (pathname.endsWith("/Edit")) return say(made.edit(AptNum, patients));
  if (pathname.endsWith("/Confirm")) {
    const one = made.confirm(AptNum, sent.Confirmed);
    return one ? say(saved(one, headers.get("Openpms-Screen"))) : say(undefined, { status: 404 });
  }
  if (pathname.endsWith("/SchedulePlanned"))
    return say({ Appointment: null, Placement: "Kept", Warnings: ["It is shorter now"], ProcNumsElsewhere: [7] });
  if (/\/(Move|Resize)$/.test(pathname)) {
    const isMove = pathname.endsWith("/Move");
    const { one, refusal } = (isMove ? made.move : made.resize)(AptNum, sent, headers.get("If-Match"));
    if (refusal) return say(refusal, { status: refusal.status });
    const { Screen, ...Appointment } = saved(one, headers.get("Openpms-Screen"));
    return say(
      isMove
        ? { Appointment, Placement: "Kept", Warnings: [], ProcNumsElsewhere: [], Screen }
        : { ...Appointment, Screen },
    );
  }
  if (pathname.endsWith("/SaveEdit")) {
    if (!made.isNow(sent.AptNum, headers.get("If-Match")))
      return say({ type: "about:blank", title: "", status: 412, code: "precondition_failed" }, { status: 412 });
    const one = made.saveEdit(sent.AptNum, sent.Appointment);
    return say(saved(one, headers.get("Openpms-Screen")));
  }
  return new Response(null, { status: 204 });
}

class Stream extends EventTarget {
  static last: Stream | undefined;
  constructor(readonly url: string) {
    super();
    Stream.last = this;
  }
  close() {}
  say(name: string, data: unknown) {
    act(() => void this.dispatchEvent(new MessageEvent(name, { data: JSON.stringify(data) })));
  }
}

beforeEach(() => {
  cleanup();
  for (const one of pinned.splice(0)) unpin(one);
  planned = 0;
  has = ["AppointmentsModule", "AppointmentEdit", "ApptConfirmStatusEdit", "AppointmentMove", "AppointmentResize"];
  mine = [];
  isBroken = false;
  hasScreen = true;
  asked.length = 0;
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
  Element.prototype.scrollIntoView = () => {};
});

const start = async (address = `/appointments/book?date=${day}`) => {
  history.replaceState(null, "", address);
  render(<Frame />);
  return screen.findByRole("region", { name: "Appointments on Tuesday, January 12, 2027" });
};
const boxes = (book: HTMLElement) => [...book.querySelectorAll<HTMLElement>("[data-appointment]")];
const box = (AptNum: number) => document.querySelector<HTMLElement>(`[data-appointment="${AptNum}"]`);
const numberOf = (element: HTMLElement | undefined) => Number(element?.getAttribute("data-appointment"));

test("the day shows, one appointment opens beside it, and its patient is the selected one", async () => {
  const book = await start();
  const all = boxes(book);
  expect(all.length).toBe(made.period({ DateFrom: day, DateTo: day }, patients).Appointments.length);
  expect(all[0]?.getAttribute("aria-label")).toMatch(
    /^8:\d\d AM to \d+:\d\d AM; Sample\d+, Anna; (Unconfirmed|Confirmed); /,
  );
  expect(
    within(book)
      .getAllByRole("heading")
      .map((one) => one.textContent),
  ).toEqual(["Op 1", "Op 2", "Op 3", "Hygiene 1", "Hygiene 2", "Consult"]);
  await expectNoAxeFaults();
  if (all[0]) fireEvent.click(all[0]);
  await screen.findByRole("heading", { name: /^Sample\d+, Anna$/ });
  expect(box(numberOf(all[0]))?.getAttribute("aria-pressed")).toBe("true");
  await screen.findByRole("link", { name: /^Patients\s*Sample\d+, Anna( · \d+)?$/ });
  await expectNoAxeFaults();
  // Nothing about a patient in the address.
  expect(location.pathname + location.search).toBe(`/appointments/book?date=${day}`);
});

test("Arrived with one click, in the panel and in the book, and the way back", async () => {
  const book = await start();
  const AptNum = numberOf(boxes(book)[1]);
  const before = box(AptNum)?.getAttribute("aria-label");
  const element = box(AptNum);
  if (element) fireEvent.click(element);
  fireEvent.click(await screen.findByRole("button", { name: "Mark as arrived" }));
  // What comes next has the button now, and the time stands at the step.
  await screen.findByRole("button", { name: /^Seat in / });
  await screen.findByText(/^\d+:\d\d [AP]M$/, { selector: "li span" });
  expect(box(AptNum)?.getAttribute("aria-label")).toContain("; Arrived; ");
  // The same element, with other words: nothing was drawn anew.
  expect(box(AptNum)).toBe(element);
  const save = asked.find((one) => one.name.endsWith("/Confirm"));
  expect(save?.body).toMatchObject({ Source: "Schedule" });
  expect(save?.headers.get("Idempotency-Key")).toBeTruthy();
  expect(save?.headers.get("Openpms-Screen")).toContain(`getAppointmentPeriod?DateFrom=${day}`);
  // The day came with the save and wasn't read again.
  expect(names().filter((one) => one.endsWith("/Period"))).toHaveLength(1);

  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(() => expect(box(AptNum)?.getAttribute("aria-label")).toBe(before));
  await screen.findByRole("button", { name: "Mark as arrived" });
  // The time had been filled in, so it takes the appointment's own save to empty it.
  expect(asked.find((one) => one.name.endsWith("/SaveEdit"))?.body).toMatchObject({
    AptNum,
    Appointment: { DateTimeArrived: null },
  });
});

test("nothing is taken back that somebody else has changed since", async () => {
  const book = await start();
  const AptNum = numberOf(boxes(book)[2]);
  const element = box(AptNum);
  if (element) fireEvent.click(element);
  fireEvent.click(await screen.findByRole("button", { name: "Mark as arrived" }));
  const undo = await screen.findByRole("button", { name: "Undo" });
  made.confirm(AptNum, 504);
  fireEvent.click(undo);
  await screen.findByText(/someone else changed this meanwhile/);
  expect(names().some((one) => one.endsWith("/SaveEdit"))).toBe(false);
});

test("what a colleague does shows by itself", async () => {
  const book = await start();
  const one = made.confirm(numberOf(boxes(book)[3]), 503);
  Stream.last?.say("position", { Series: "a", EventNum: eventNum });
  eventNum += 1;
  Stream.last?.say("change", { EventNum: eventNum, Type: "appointment.updated", PatNum: one?.PatNum, Days: [day] });
  await waitFor(() => expect(box(one?.AptNum ?? 0)?.getAttribute("aria-label")).toContain("; Arrived; "));
});

test("a right click has the statuses, and without the right each says which one is missing", async () => {
  has = ["AppointmentsModule"];
  const book = await start();
  const element = boxes(book)[0];
  if (!element) throw new Error("nothing there");
  fireEvent.contextMenu(element, { clientX: 300, clientY: 300 });
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Status/ }));
  const entry = await screen.findByRole("menuitemradio", { name: /^Arrived/ });
  expect(entry.textContent).toContain('You need the permission "');
  fireEvent.click(entry);
  fireEvent.keyDown(entry, { key: "Escape" });
  fireEvent.click(element);
  const arrived = await screen.findByRole("button", { name: "Mark as arrived" });
  expect(arrived.getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(arrived);
  expect(names().some((one) => one.endsWith("/Confirm"))).toBe(false);
});

test("without the module's own right nothing is read", async () => {
  has = [];
  history.replaceState(null, "", "/appointments/book");
  render(<Frame />);
  await screen.findByText(/^You need the permission "/);
  await screen.findByText("Nothing to show");
});

test("days and views by key, and the day as a list", async () => {
  await start();
  await act(async () => void fireEvent.keyDown(document.body, { key: "ArrowRight" }));
  const next = await screen.findByRole("region", { name: "Appointments on Wednesday, January 13, 2027" });
  expect(location.search).toBe("?date=2027-01-13");
  await act(async () => void fireEvent.keyDown(document.body, { key: "F2" }));
  await waitFor(() => expect(within(next).queryByRole("heading", { name: "Op 1" })).toBeNull());
  expect(location.search).toBe("?date=2027-01-13&view=2");
  fireEvent.click(screen.getByRole("radio", { name: "List" }));
  const list = await screen.findByRole("grid", { name: "Appointments on Wednesday, January 13, 2027" });
  expect(within(list).getAllByText("Hygiene 1").length).toBeGreaterThan(0);
  expect(within(list).getByText(/^To come · \d+$/)).toBeTruthy();
  await expectNoAxeFaults();
});

test("the week: each day with its operatories, free ends left out, and a day opens by its head", async () => {
  history.replaceState(null, "", `/appointments/book?date=${day}&show=week`);
  render(<Frame />);
  const week = await screen.findByRole("region", {
    name: "Appointments from Monday, January 11, 2027 to Friday, January 15, 2027",
  });
  expect(
    within(week)
      .getAllByRole("heading")
      .map((one) => one.textContent),
  ).toEqual(["Mon, Jan 11", "Tue, Jan 12", "Wed, Jan 13", "Thu, Jan 14", "Fri, Jan 15"]);
  // One read, from Sunday to Saturday.
  expect(asked.filter((one) => one.name.endsWith("/Period"))).toHaveLength(1);
  expect(week.querySelectorAll("[data-operatory]")).toHaveLength(30);
  screen.getByRole("button", { name: /^January 11 – 15/ });
  await expectNoAxeFaults();
  await act(async () => void fireEvent.keyDown(document.body, { key: "ArrowRight" }));
  await screen.findByRole("region", { name: /^Appointments from Monday, January 18, 2027/ });
  fireEvent.click(screen.getByRole("button", { name: "Wed, Jan 20" }));
  await screen.findByRole("region", { name: "Appointments on Wednesday, January 20, 2027" });
  expect(location.search).toBe("?date=2027-01-20");
});

test("in the week an appointment goes to another day, and back", async () => {
  history.replaceState(null, "", "/appointments/book?date=2027-02-02&show=week");
  render(<Frame />);
  const week = await screen.findByRole("region", { name: /^Appointments from Monday, February 1/ });
  const column = (on: string, Op: number) => week.querySelector(`[data-day="${on}"][data-operatory="${Op}"]`);
  const last = [...(column("2027-02-02", 5)?.querySelectorAll<HTMLElement>("[data-appointment]") ?? [])].at(-1);
  const AptNum = numberOf(last);
  const before = placeNow(AptNum);
  act(() => box(AptNum)?.focus());
  // To the free operatory of the same day, and from there on to the first one of the next day, after the day's work.
  await key("m", "ArrowRight", "ArrowRight", ...Array.from({ length: 30 }, () => "ArrowDown"));
  expect(screen.getByText(/^Wed, Feb 3, \d+:\d\d PM, Op 1$/)).toBeTruthy();
  await key("Enter");
  const dialog = await screen.findByRole("dialog", { name: /^Move .+\?$/ });
  expect(dialog.textContent).toMatch(/From Tue, Feb 2, .* to Wed, Feb 3, /);
  await waitFor(() =>
    expect(within(dialog).getByRole("button", { name: "Move" }).getAttribute("aria-disabled")).not.toBe("true"),
  );
  fireEvent.click(within(dialog).getByRole("button", { name: "Move" }));
  const undo = await screen.findByRole("button", { name: "Undo" });
  expect(String(placeNow(AptNum).AptDateTime)).toMatch(/^2027-02-03T.*-08:00$/);
  await waitFor(() => expect(column("2027-02-03", 1)?.contains(box(AptNum))).toBe(true));
  fireEvent.click(undo);
  await screen.findByText(/: back at Tue, Feb 2, /);
  expect(placeNow(AptNum)).toEqual(before);
});

test("the pinboard and the week's figures stand beside the week, and what lies there goes into any of its days", async () => {
  const { Appointments } = made.period({ DateFrom: "2027-02-16", DateTo: "2027-02-16" }, patients);
  // Its provider works in the first operatory too, so the place brings no question.
  const one = Appointments.find((each) => each.Op === 1);
  const AptNum = one?.AptNum ?? 0;
  history.replaceState(null, "", "/appointments/book?date=2027-02-09&show=week");
  render(<Frame />);
  await screen.findByRole("region", { name: /^Appointments from Monday, February 8/ });
  pinned.push(AptNum);
  act(() => pin(AptNum));
  fireEvent.click(await screen.findByRole("button", { name: /^Waiting: \d+, pinboard: 1$/ }));
  await screen.findByRole("region", { name: "Waiting room" });
  expect(screen.getByRole("region", { name: "The week" }).textContent).toMatch(/Booked\d+/);
  // Whose hours would stand there? As in the Windows app the staff stands beside a day alone.
  expect(screen.queryByRole("region", { name: "Working this day" })).toBeNull();
  await expectNoAxeFaults();
  const board = within(screen.getByRole("region", { name: "Pinboard" }));
  const more = await board.findByRole("button", { name: /on the pinboard$/ });
  // By mouse: as long as it isn't over the book it has no day, and let go there it stays on the pinboard.
  const card = more.closest("li") as HTMLElement;
  const mouse = { pointerId: 1, pointerType: "mouse", button: 0, buttons: 1 };
  fireEvent.pointerDown(card, { ...mouse, clientX: 10, clientY: 10 });
  fireEvent.pointerMove(card, { ...mouse, clientX: 40, clientY: 40 });
  const week = screen.getByRole("region", { name: /^Appointments from Monday, February 8/ });
  expect(week.getAttribute("data-held")).toBe("move");
  fireEvent.pointerUp(week, { ...mouse, buttons: 0 });
  await waitFor(() => expect(week.getAttribute("data-held")).toBeNull());
  fireEvent.click(more);
  fireEvent.click(await screen.findByRole("menuitem", { name: "Put in the book" }));
  // After the work of the day, where it is free.
  await key(...Array.from({ length: 100 }, () => "ArrowDown"), "Enter");
  const moved = await waitFor(() => {
    const save = asked.find((each) => each.name === `POST /api/v1/appointments/${AptNum}/Move`);
    if (!save) throw new Error("Nothing is saved yet");
    return save.body;
  });
  expect(moved).toMatchObject({ Source: "Pinboard", AptDateTime: expect.stringMatching(/^2027-02-08T/) });
  await board.findByText(/^Nothing is on it/);
});

test("a planned appointment is scheduled from the pinboard with the practice's time, and what the server left out is said", async () => {
  has = [...has, "AppointmentCreate"];
  const { Appointments } = made.period({ DateFrom: "2027-02-16", DateTo: "2027-02-16" }, patients);
  planned = Appointments.find((each) => each.Op === 1)?.AptNum ?? 0;
  const book = await start();
  pinned.push(planned);
  act(() => pin(planned));
  fireEvent.click(await screen.findByRole("button", { name: /^Waiting: \d+, pinboard: 1$/ }));
  const board = within(await screen.findByRole("region", { name: "Pinboard" }));
  fireEvent.click(await board.findByRole("button", { name: /on the pinboard$/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Put in the book" }));
  await waitFor(() => expect(book.getAttribute("data-held")).toBe("move"));
  await key(...Array.from({ length: 100 }, () => "ArrowDown"), "Enter");
  await board.findByText(/^Nothing is on it/);
  const saves = asked.filter(({ name }) => /^(POST|PUT)/.test(name) && /\/appointments\//.test(name));
  expect(saves.map(({ name }) => name)).toEqual([`POST /api/v1/appointments/${planned}/SchedulePlanned`]);
  // Without a version: a planned one stays as it is, and another appointment is made from it.
  expect(saves[0]?.headers.get("If-Match")).toBeNull();
  expect(saves[0]?.body).toMatchObject({ Op: 1, AptDateTime: expect.stringMatching(/^2027-01-12T[\d:]+-08:00$/) });
  await screen.findByText(/could not be scheduled because they were already attached.*It is shorter now/);
});

test("who has arrived stands in the waiting room, and opens from there", async () => {
  const today = made.now().day;
  const one = made.period({ DateFrom: today, DateTo: today }, patients).Appointments[0];
  // On a weekend the made-up practice is closed.
  if (!one) return;
  made.confirm(one.AptNum, 503);
  await start();
  // The window of the tests is narrow: the cards come when one asks for them.
  fireEvent.click(await screen.findByRole("button", { name: "Waiting: 1" }));
  const room = await screen.findByRole("region", { name: "Waiting room" });
  expect(room.textContent).toContain("1 waiting");
  fireEvent.click(within(room).getByRole("button", { name: /^Sample/ }));
  await screen.findByRole("button", { name: /^Seat in / });
  // The appointment takes the place of the cards, or stands beside the page where there is no room for them.
  expect(screen.getByRole("heading", { name: /^Sample\d+, Anna$/ })).toBeTruthy();
});

test("another day from the title: the calendar, and months ahead", async () => {
  await start();
  fireEvent.click(screen.getByRole("button", { name: /^Tuesday, January 12/ }));
  const box = await screen.findByRole("dialog", { name: "Another day" });
  await expectNoAxeFaults();
  fireEvent.click(within(box).getByRole("button", { name: "3 months" }));
  await screen.findByRole("region", { name: "Appointments on Monday, April 12, 2027" });
  expect(location.search).toBe("?date=2027-04-12");
});

test("up and down go from one appointment to the next", async () => {
  const book = await start();
  const inFirst = boxes(book);
  const first = inFirst.find((one) => one.tabIndex === 0);
  expect(inFirst.filter((one) => one.tabIndex === 0)).toHaveLength(1);
  act(() => first?.focus());
  if (first) fireEvent.keyDown(first, { key: "ArrowDown" });
  const second = document.activeElement;
  expect(second).not.toBe(first);
  expect(inFirst).toContain(second);
  if (second) fireEvent.keyDown(second, { key: "ArrowUp" });
  expect(document.activeElement).toBe(first);
});

const viewButton = () => screen.findByRole("button", { name: /^View: ./ });
const viewAsked = () => asked.filter((one) => one.name.endsWith("/Period")).map((one) => one.view);

test("the book opens with the view that the person had last, and keeps the next one", async () => {
  mine = [{ UserNum: 1, ClinicNum: null, ApptViewNum: 2 }];
  await start();
  const second = (await viewButton()).textContent;
  expect(viewAsked()).toEqual(["2"]);
  await act(async () => void fireEvent.keyDown(document.body, { key: "F1" }));
  await waitFor(() => expect(screen.getByRole("button", { name: /^View: ./ }).textContent).not.toBe(second));
  await waitFor(() => expect(asked.find((one) => one.name.endsWith("/Set"))?.body).toMatchObject({ ApptViewNum: 1 }));
});

test('a chosen "none" comes back, and is named to the API', async () => {
  mine = [{ UserNum: 1, ClinicNum: null, ApptViewNum: null }];
  await start();
  expect((await viewButton()).textContent).toBe("none");
  expect(viewAsked()).toEqual(["0"]);
});

test("a view that is gone never shows as an empty day", async () => {
  const book = await start(`/appointments/book?date=${day}&view=99`);
  expect(viewAsked()).toEqual(["1"]);
  expect(boxes(book).length).toBeGreaterThan(0);
});

test("when nobody knows the last view, the first one opens", async () => {
  isBroken = true;
  await start();
  expect(viewAsked()).toEqual(["1"]);
});

test("without a version there is no way back", async () => {
  hasScreen = false;
  const book = await start();
  const AptNum = numberOf(boxes(book)[4]);
  const element = box(AptNum);
  if (element) fireEvent.click(element);
  fireEvent.click(await screen.findByRole("button", { name: "Mark as arrived" }));
  await screen.findByText(/: Arrived$/);
  expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  // The day is read again instead.
  await waitFor(() => expect(box(AptNum)?.getAttribute("aria-label")).toContain("; Arrived; "));
});

// ---- Moving, and longer or shorter ----

const fields = ["AptDateTime", "Op", "ProvNum", "ProvHyg", "Pattern", "DateTimeAskedToArrive"] as const;
const placeNow = (AptNum: number) => {
  const one = made.appointment(AptNum)?.one;
  if (!one) throw new Error("no such appointment");
  return Object.fromEntries(fields.map((name) => [name, one[name]]));
};
const key = async (...names: string[]) => {
  for (const name of names)
    await act(async () => void fireEvent.keyDown(document.activeElement ?? document.body, { key: name }));
};
/** One of a doctor, in the afternoon of another day for each test. */
async function takeOne(onDay: string, Op = 1) {
  history.replaceState(null, "", `/appointments/book?date=${onDay}`);
  render(<Frame />);
  await screen.findByRole("region", { name: /^Appointments on / });
  const all = made.period({ DateFrom: onDay, DateTo: onDay }, patients).Appointments;
  const one = all.filter((other) => other.Op === Op && other.AptDateTime.slice(11, 13) >= "13").at(-1);
  if (!one) throw new Error("nothing in the afternoon");
  act(() => box(one.AptNum)?.focus());
  return one.AptNum;
}
const moves = () => asked.filter((one) => one.name.endsWith("/Move"));

test("moving by key: nothing is sent before the question, and Undo puts everything back", async () => {
  const AptNum = await takeOne("2027-01-13");
  const before = placeNow(AptNum);
  await key("m", "ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown");
  await key(...Array.from({ length: 24 }, () => "ArrowDown"));
  expect(screen.getByText(/^\d+:\d\d PM, Op 1$/)).toBeTruthy();
  // It stays where it is, and the day too.
  expect(placeNow(AptNum)).toEqual(before);
  await key("ArrowRight", "ArrowRight", "ArrowLeft", "ArrowLeft", "Enter");
  const dialog = await screen.findByRole("dialog", { name: /^Move .+\?$/ });
  expect(moves()).toHaveLength(0);
  await expectNoAxeFaults();
  fireEvent.click(within(dialog).getByRole("button", { name: "Move" }));
  const undo = await screen.findByRole("button", { name: "Undo" });
  expect(placeNow(AptNum).AptDateTime).not.toBe(before.AptDateTime);
  expect(moves()[0]?.headers.get("If-Match")).toBeTruthy();
  expect(moves()[0]?.headers.get("Idempotency-Key")).toBeTruthy();
  expect(location.search).toBe("?date=2027-01-13");
  fireEvent.click(undo);
  await screen.findByText(/: back at \d+:\d\d PM, Op 1$/);
  expect(placeNow(AptNum)).toEqual(before);
});

test("another operatory brings its provider and the length for them, all asked in one place", async () => {
  const AptNum = await takeOne("2027-01-14");
  const one = made.appointment(AptNum)?.one;
  const before = placeNow(AptNum);
  await key("m", ...Array.from({ length: 30 }, () => "ArrowDown"), "ArrowRight", "ArrowRight", "Enter");
  const dialog = await screen.findByRole("dialog", { name: /^Move .+\?$/ });
  expect(within(dialog).getByRole("radio", { name: "Change to Dr. Sample" })).toHaveProperty("checked", true);
  expect(within(dialog).getByRole("radio", { name: /^Keep \D/ })).toBeTruthy();
  if (one?.CodeNums.includes(4))
    await within(dialog).findByText(/^With Dr\. Sample these procedures take \d+ minutes\.$/);
  await waitFor(() =>
    expect(within(dialog).getByRole("button", { name: "Move" }).getAttribute("aria-disabled")).not.toBe("true"),
  );
  fireEvent.click(within(dialog).getByRole("button", { name: "Move" }));
  const undo = await screen.findByRole("button", { name: "Undo" });
  expect(placeNow(AptNum)).toMatchObject({ Op: 3, ProvNum: 2 });
  fireEvent.click(undo);
  await screen.findByText(/: back at /);
  expect(placeNow(AptNum)).toEqual(before);
});

test("a question of the API is asked, and No moves nothing and says nothing", async () => {
  const AptNum = await takeOne("2027-01-15");
  const before = placeNow(AptNum);
  const toConsult = [
    "m",
    ...Array.from({ length: 30 }, () => "ArrowDown"),
    ...Array.from({ length: 5 }, () => "ArrowRight"),
  ];
  await key(...toConsult, "Enter");
  const move = async () => {
    const button = within(await screen.findByRole("dialog", { name: /^Move .+\?$/ })).getByRole("button", {
      name: "Move",
    });
    await waitFor(() => expect(button.getAttribute("aria-disabled")).not.toBe("true"));
    fireEvent.click(button);
    return screen.findByRole("dialog", { name: "One question" });
  };
  fireEvent.click(within(await move()).getByRole("button", { name: "No" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(moves()).toHaveLength(2));
  expect(placeNow(AptNum)).toEqual(before);
  expect(screen.queryByText(/stays as it was/)).toBeNull();

  act(() => box(AptNum)?.focus());
  await waitFor(() => expect(document.querySelector("[class*=pale]")).toBeNull());
  await key(...toConsult, "Enter");
  fireEvent.click(within(await move()).getByRole("button", { name: "Yes" }));
  await screen.findByText(/, Consult$/, { selector: "[role=status] *" });
  expect(moves().at(-1)?.body).toMatchObject({ Op: 6, Answers: { specialty: "Yes" } });
});

test("a place that is taken: it stays, with the reason, and Escape is no move at all", async () => {
  const AptNum = await takeOne("2027-01-18");
  const before = placeNow(AptNum);
  await key("m", "ArrowUp", "Escape");
  expect(document.querySelector("[class*=pale]")).toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();
  const start =
    Number(String(before.AptDateTime).slice(11, 13)) * 60 + Number(String(before.AptDateTime).slice(14, 16));
  await key("m", ...Array.from({ length: (start - 720) / 10 }, () => "ArrowUp"), "Enter");
  const dialog = await screen.findByRole("dialog", { name: /^Move .+\?$/ });
  fireEvent.click(within(dialog).getByRole("button", { name: "Move" }));
  await screen.findByText(/stays as it was: Appointment overlaps existing appointment or blockout\./);
  expect(placeNow(AptNum)).toEqual(before);
});

test("somebody else moved it while it was held: nothing is sent", async () => {
  const AptNum = await takeOne("2027-01-19");
  await key("m", "ArrowDown");
  const one = made.appointment(AptNum)?.one;
  made.confirm(AptNum, 502);
  made.confirm(AptNum, 504);
  eventNum += 1;
  Stream.last?.say("position", { Series: "a", EventNum: eventNum - 1 });
  Stream.last?.say("change", {
    EventNum: eventNum,
    Type: "appointment.updated",
    PatNum: one?.PatNum,
    Days: ["2027-01-19"],
  });
  await waitFor(() => expect(box(AptNum)?.getAttribute("aria-label")).toContain("; Seated; "));
  await key("Enter");
  await screen.findByText(/^This appointment was moved or changed on another computer/);
  expect(moves()).toHaveLength(0);
});

test("longer and shorter by key, without a question, and back", async () => {
  const AptNum = await takeOne("2027-01-20");
  const { Pattern } = placeNow(AptNum);
  await key("-", "Enter");
  const undo = await screen.findByRole("button", { name: "Undo" });
  expect(placeNow(AptNum).Pattern).toBe(String(Pattern).slice(0, -2));
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(undo);
  await screen.findByText(/ minutes again$/);
  expect(placeNow(AptNum).Pattern).toBe(Pattern);
});

test("without the right nothing can be taken, and it says which one is missing", async () => {
  has = ["AppointmentsModule"];
  await takeOne("2027-01-21");
  await key("m");
  await screen.findByText('You need the permission "Appointment Move".');
  expect(document.querySelector("[class*=pale]")).toBeNull();
  await key("+");
  await screen.findByText('You need the permission "Appointment Resize".');
});
