// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { Practice, Stream, settle } from "../testing";
import { addressFor, countOf, filterOf, pinningOf, queryFor, type Row, releaseText, shownOf, type Who } from "./rows";

giveSizes();

const today = "2027-01-12";
const prefs = Object.entries({ UnschedDaysPast: "30", UnschedDaysFuture: "-1", PlannedApptDaysPast: "0" }).map(
  ([PrefName, ValueString]) => ({ PrefName, ValueString }),
) as unknown as Parameters<typeof filterOf>[2];
const row = (more: Partial<Row> = {}) =>
  ({
    AptNum: 1,
    PatNum: 912,
    AptStatus: "UnschedList",
    Pattern: "X".repeat(6),
    Note: "",
    IsHygiene: false,
    ...more,
  }) as Row;

test("each list begins with the practice's days, and the address says only what is different", () => {
  const usual = filterOf("unscheduled", {}, prefs, today);
  expect([usual.from, usual.to, usual.order]).toEqual(["2026-12-13", null, "Status"]);
  expect(filterOf("planned", {}, prefs, today).from).toBe(today);
  expect(queryFor("unscheduled", usual)).toEqual({
    List: "Unscheduled",
    DateFrom: "2026-12-13",
    Order: "Status",
    Limit: 1000,
  });
  const own = { ...usual, from: null, provider: 2, hasBroken: true, codeFrom: "EX001" };
  const address = addressFor("unscheduled", own, prefs, today);
  expect(Object.entries(address).filter(([, value]) => value)).toEqual([
    ["from", "none"],
    ["provider", "2"],
    ["codeFrom", "EX001"],
    ["broken", "1"],
  ]);
  expect(filterOf("unscheduled", address, prefs, today)).toEqual(own);
  expect(countOf("unscheduled", own, prefs, today)).toBe(4);
  expect(queryFor("unscheduled", own)).toMatchObject({ IncludeBroken: true, ProvNum: 2, CodeFrom: "EX001" });
  expect(queryFor("unscheduled", own)).not.toHaveProperty("DateFrom");
});

test("the ASAP list has no days; hygiene and the length are sorted out here", () => {
  const filter = filterOf(
    "asap",
    { from: today, statuses: "Broken,Planned", hygiene: "not", fits: "30" },
    prefs,
    today,
  );
  expect(queryFor("asap", filter)).toEqual({
    List: "Asap",
    AptStatuses: ["Planned", "Broken"],
    Order: "Date",
    Limit: 1000,
  });
  const rows = [row(), row({ AptNum: 2, IsHygiene: true }), row({ AptNum: 3, Pattern: "X".repeat(7) })];
  expect(shownOf(rows, filter, "asap").map((one) => one.AptNum)).toEqual([1]);
});

test("who goes to the pinboard, and what is said about the others", () => {
  const people: Record<number, Partial<Who>> = {
    1: { PatStatus: "Patient" },
    2: { PatStatus: "Archived" },
    3: { PatStatus: "Patient", IsScheduleRestricted: true },
  };
  const whoOf = (PatNum: number) => people[PatNum] as Who;
  const rows = [1, 2, 3].map((PatNum) => row({ AptNum: PatNum * 10, PatNum }));
  const { numbers, words } = pinningOf(rows, whoOf);
  expect(numbers).toEqual([10]);
  expect(words).toContain("archived or deceased: 1.");
  expect(words).toContain("Appointment Scheduling: 1.");
  expect(pinningOf([rows[1] as Row], whoOf).words).toContain("There are no appointments");
  const done = pinningOf([row({ AptStatus: "Planned", HasCompletedProcedures: true, PatNum: 1 })], whoOf);
  expect(done.numbers).toEqual([]);
  expect(done.words).toContain("completed procedures");
});

test("a release in words", () => {
  const release = {
    ReleaseNum: 1,
    Mode: "StaffSchedule",
    State: "Open",
    WaitingFor: [],
    DateLatest: "2027-03-01",
    RuleName: null,
    NoteStaff: "Bring the scan",
    Preferences: { Urgency: "ByDate", PartsOfDay: ["Morning"], NeedsAssistant: true },
  } as NonNullable<Row["Release"]>;
  expect(releaseText(release)).toBe(
    "Staff - By date; mornings only, needs an assistant, by 03/01/2027; Bring the scan",
  );
  expect(
    releaseText({ ...release, State: "Waiting", WaitingFor: ["PriorVisit", "SavedPlan"], RuleName: "Crowns" }),
  ).toMatch(/^Auto: Crowns, waiting for a saved plan and prior visit;/);
});

test("the clinic: the one that one works in, all of them, or one after the other where the practice wants it so", () => {
  const big = [...prefs, { PrefName: "EnterpriseApptList", ValueString: "1" }] as typeof prefs;
  const of = (text: string | undefined, all = prefs) => filterOf("asap", { clinic: text }, all, today, 7).clinic;
  expect([of(undefined), of("all"), of("8"), of("0")]).toEqual([7, null, 8, 0]);
  expect([of(undefined, big), of("all", big), of("8", big)]).toEqual([7, 7, 8]);
  const filter = filterOf("asap", {}, prefs, today, 7);
  expect(queryFor("asap", filter)).toMatchObject({ ClinicNum: 7 });
  expect(countOf("asap", filter, prefs, today, 7)).toBe(0);
  const all = { ...filter, clinic: null };
  expect(addressFor("asap", all, prefs, today, 7)).toMatchObject({ clinic: "all" });
  expect(countOf("asap", all, prefs, today, 7)).toBe(1);
  expect(queryFor("asap", all)).not.toHaveProperty("ClinicNum");
});

// ---- Through the page -------------------------------------------------------------------------------------------------------------------

let practice: Practice;
beforeEach(() => {
  practice = new Practice(["AppointmentsModule", "AppointmentEdit", "AppointmentCreate", "AppointmentMove"]);
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => {
  cleanup();
  practice.end();
});
const start = async (address = "") => {
  history.replaceState(null, "", `/appointments/worklist${address}`);
  render(<Frame />);
  return screen.findByRole("grid");
};
const rowsOf = (list: HTMLElement) => within(list).getAllByRole("row").slice(1);
/** Of the rows. How many there are is asked with one. */
const reads = () =>
  practice.asked.filter(({ name, query }) => name === "GET /appointments/Worklist" && query.get("Limit") !== "1");

test("three lists on one page, each with how many it has, and a filter that counts with OK", async () => {
  const list = await start();
  expect(rowsOf(list).length).toBeGreaterThan(5);
  await screen.findByRole("radio", { name: /^ASAP \d+$/ });
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("button", { name: "All filters" }));
  fireEvent.click(await screen.findByRole("checkbox", { name: "Include broken appointments" }));
  await expectNoAxeFaults();
  const before = reads().length;
  fireEvent.click(screen.getByRole("button", { name: "OK" }));
  await waitFor(() => expect(reads().length).toBe(before + 1));
  expect(reads().at(-1)?.query.get("IncludeBroken")).toBe("true");
  expect(location.search).toBe("?broken=1");
  await screen.findByRole("button", { name: "Filters: 1" });
  fireEvent.click(screen.getByRole("radio", { name: /^ASAP/ }));
  await waitFor(() => expect(location.search).toBe("?list=asap"));
  await screen.findByRole("grid", { name: "Waiting for a time: ASAP" });
});

test("several are deleted together, with their notes kept", async () => {
  const list = await start();
  const [first, second] = rowsOf(list);
  for (const one of [first, second])
    fireEvent.pointerDown(within(one as HTMLElement).getAllByRole("gridcell")[1] as HTMLElement, {
      pointerType: "mouse",
      button: 0,
      ctrlKey: true,
    });
  fireEvent.click(await screen.findByRole("button", { name: "More for the selected rows" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
  const question = await screen.findByRole("dialog");
  expect(within(question).getByRole("heading").textContent).toBe("Delete all selected appointments permanently?");
  fireEvent.click(within(question).getByRole("button", { name: "Delete" }));
  await screen.findByText("2 appointments deleted");
  expect(practice.saves("/Remove")[0]?.body).toMatchObject({ Source: "UnscheduledList" });
  expect(practice.saves("/Remove")[0]?.body.AptNums).toHaveLength(2);
});

test("what a colleague changes while the question stands isn't deleted with the others", async () => {
  const list = await start();
  const [first, second] = rowsOf(list);
  for (const one of [first, second])
    fireEvent.pointerDown(within(one as HTMLElement).getAllByRole("gridcell")[1] as HTMLElement, {
      pointerType: "mouse",
      button: 0,
      ctrlKey: true,
    });
  const before = practice.saves("/Remove").length;
  fireEvent.click(await screen.findByRole("button", { name: "More for the selected rows" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
  const question = await screen.findByRole("dialog");
  const usual = practice.fetch;
  let changed = 0;
  vi.stubGlobal("fetch", async (...asked: Parameters<typeof usual>) => {
    const answer = await usual(...asked);
    if (!asked[0].includes("/Worklist")) return answer;
    const body = (await answer.json()) as {
      Items: { AptNum: number; PatNum: number; ETag: string }[];
      Patients: { PatNum: number; LName: string }[];
    };
    const who = body.Patients.find(({ LName }) => first?.textContent?.includes(`${LName},`));
    changed = body.Items.find((one) => one.PatNum === who?.PatNum)?.AptNum ?? changed;
    return Response.json({
      ...body,
      Items: body.Items.map((one) => (one.AptNum === changed ? { ...one, ETag: '"other"' } : one)),
    });
  });
  fireEvent.click(within(question).getByRole("button", { name: "Delete" }));
  await screen.findByText(/Changed or taken away by someone else just now, so not deleted here: /);
  await waitFor(() => expect(practice.saves("/Remove")).toHaveLength(before + 1));
  expect(practice.saves("/Remove").at(-1)?.body.AptNums).toHaveLength(1);
  expect(practice.saves("/Remove").at(-1)?.body.AptNums).not.toContain(changed);
});

test("off the ASAP list, and on it again; a free time shows who would fit", async () => {
  const list = await start("?list=asap&fits=60");
  await screen.findByText(/^A time of 60 minutes is free\./);
  const one = rowsOf(list).find((each) => !each.textContent?.includes("Planned"));
  fireEvent.contextMenu(one as HTMLElement);
  fireEvent.click(await screen.findByRole("menuitem", { name: "Take off the ASAP list" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Take off" }));
  await screen.findByText("Off the ASAP list");
  expect(practice.saves("/SetPriority")[0]?.body).toMatchObject({ Priority: "Normal", Source: "AsapList" });
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  await screen.findByText("On the ASAP list again");
  await settle();
});

test("Find a time goes to the book, and the panel that looks for one stays open there", async () => {
  const list = await start();
  const one = rowsOf(list).find((each) => !each.textContent?.includes("Planned"));
  fireEvent.contextMenu(one as HTMLElement);
  fireEvent.click(await screen.findByRole("menuitem", { name: "Find a time" }));
  await waitFor(() => expect(location.pathname).toBe("/appointments/book"));
  await screen.findByRole("button", { name: /, pinboard: 1$/ });
  await settle();
  expect(await screen.findByRole("complementary", { name: "Find a time" })).toBeTruthy();
});

test("who comes into a free time goes to the book of that day, from the other lists too", async () => {
  await start("?list=asap&fits=60&on=2027-05-04");
  await screen.findByText(/^A time of 60 minutes is free on .*May 4, 2027\./);
  fireEvent.click(screen.getByRole("radio", { name: /^Unscheduled/ }));
  await waitFor(() => expect(location.search).not.toContain("asap"));
  const list = await screen.findByRole("grid", { name: /Unscheduled/ });
  await screen.findByText(/^A time of 60 minutes is free on /);
  const one = rowsOf(list).find((each) => !each.textContent?.includes("Planned"));
  fireEvent.contextMenu(one as HTMLElement);
  fireEvent.click(await screen.findByRole("menuitem", { name: "Send to Pinboard" }));
  await waitFor(() => expect(location.pathname).toBe("/appointments/book"));
  expect(location.search).toBe("?date=2027-05-04");
  await settle();
});

test("the recalls marked ASAP are a part of their own, and come off the list", async () => {
  await start();
  const part = await screen.findByRole("radio", { name: /^Recalls ASAP \d+$/ });
  fireEvent.click(part);
  await waitFor(() => expect(location.search).toBe("?list=recalls"));
  const list = await screen.findByRole("grid", { name: "Recalls marked ASAP" });
  await expectNoAxeFaults();
  const asked = () => practice.asked.filter(({ name }) => name === "GET /recalls/List");
  expect(asked().at(-1)?.query.get("Priority")).toBe("ASAP");
  const before = rowsOf(list).length;
  expect(before).toBeGreaterThan(1);
  for (const name of [/^Unscheduled \d+$/, /^Planned \d+$/, /^ASAP \d+$/])
    expect(await screen.findByRole("radio", { name })).toBeTruthy();
  fireEvent.contextMenu(within(rowsOf(list)[0] as HTMLElement).getAllByRole("gridcell")[1] as HTMLElement);
  fireEvent.click(await screen.findByRole("menuitem", { name: "Take off the ASAP list" }));
  fireEvent.click(await screen.findByRole("button", { name: "Take off" }));
  await screen.findByText("Off the ASAP list");
  const [saved, ...more] = practice.asked.filter(({ name }) => name.startsWith("PUT /recalls/"));
  expect(more).toEqual([]);
  expect(saved?.body).toEqual({ Priority: "Normal" });
  expect(saved?.headers.get("If-Match")).toBeTruthy();
  await waitFor(() => expect(rowsOf(list)).toHaveLength(before - 1));
  await settle();
});

test("a patient is called from the row: of several numbers one is chosen", async () => {
  const list = await start();
  const usual = practice.fetch;
  let WkPhone = "(503)555-0144 x12";
  vi.stubGlobal("fetch", async (...asked: Parameters<typeof usual>) => {
    const answer = await usual(...asked);
    if (!asked[0].includes("/patients/Search")) return answer;
    const body = (await answer.json()) as { Items: object[] };
    return Response.json({ ...body, Items: body.Items.map((one) => ({ ...one, WkPhone })) });
  });
  const call = async () => {
    fireEvent.contextMenu(rowsOf(list)[0] as HTMLElement);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Call" }));
  };
  await call();
  const which = await screen.findByRole("dialog", { name: /^Call Sample/ });
  within(which).getByRole("button", { name: "Call Home Phone: (503)555-0101" });
  fireEvent.click(within(which).getByRole("button", { name: /^Call Work Phone: / }));
  const shown = () => screen.getByRole("complementary", { name: "Call" }).textContent;
  await waitFor(() => expect(shown()).toContain("(503)555-0144"));
  // With one number nobody is asked.
  WkPhone = "";
  await call();
  await waitFor(() => expect(shown()).toContain("(503)555-0101"));
  expect(screen.queryByRole("dialog")).toBeNull();
  await settle();
});

test("the days that a list begins with are set in Setup, where its menu leads who may", async () => {
  practice.end();
  practice = new Practice(["AppointmentsModule", "Setup"]);
  vi.stubGlobal("fetch", practice.fetch);
  await start("?list=planned");
  fireEvent.click(await screen.findByRole("button", { name: "More for this list" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Setup/ }));
  await waitFor(() => expect(location.pathname).toBe("/setup/preferences/appointment"));
  await settle();
});

test("several recalls marked ASAP get their appointments at once; where one can't be made the others wait", async () => {
  const list = await start("?list=recalls");
  const marked = rowsOf(list).slice(0, 3);
  for (const one of marked)
    fireEvent.pointerDown(within(one).getAllByRole("gridcell")[1] as HTMLElement, {
      pointerType: "mouse",
      button: 0,
      ctrlKey: true,
    });
  practice.instead.set("/appointments/Recall", () =>
    practice.saves("/appointments/Recall").length === 1
      ? undefined
      : {
          status: 409,
          body: { type: "about:blank", title: "No", status: 409, code: "recall_scheduled", detail: "It has a date." },
        },
  );
  fireEvent.contextMenu(within(marked[1] as HTMLElement).getAllByRole("gridcell")[1] as HTMLElement);
  fireEvent.click(await screen.findByRole("menuitem", { name: "Schedule 3 patients" }));
  await screen.findByText(/^1 of 3 are on the pinboard\. Sample\d+, .*It has a date\./);
  expect(practice.saves("/appointments/Recall")).toHaveLength(2);
  await waitFor(() => expect(location.pathname).toBe("/appointments/book"));
  await settle();
});

test("a double click opens the recall itself, beside the list", async () => {
  const list = await start("?list=recalls");
  fireEvent.doubleClick(within(rowsOf(list)[0] as HTMLElement).getAllByRole("gridcell")[1] as HTMLElement);
  await screen.findByRole("complementary", { name: "Recall" });
  expect(location.pathname).toBe("/appointments/worklist");
  await settle();
});

test("one that never had a time is in no days: the list says so, and shows it", async () => {
  const list = await start();
  const before = rowsOf(list).length;
  const bar = await screen.findByText(/never had a time, so (it is|they are) in none of these days/);
  expect(bar.textContent).toContain("somebody's pinboard");
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("button", { name: /^Show (it|them)$/ }));
  await waitFor(() => expect(location.search).toBe("?undated=1"));
  await waitFor(() => expect(reads().at(-1)?.query.get("DateTo")).toBe("1879-12-31"));
  expect(reads().at(-1)?.query.has("DateFrom")).toBe(false);
  await waitFor(() => expect(screen.getByRole("button", { name: "Filters: 1" })).toBeTruthy());
  fireEvent.click(screen.getByRole("button", { name: "Show those with a day" }));
  await waitFor(() => expect(location.search).toBe(""));
  await waitFor(() => expect(rowsOf(screen.getByRole("grid"))).toHaveLength(before));
  await settle();
});

test("the lists begin with the clinic one works in; at the headquarters with what has none", async () => {
  practice.set({ EasyNoClinics: "0", ClinicTrackLast: "None" });
  practice.give("Clinics", [{ ClinicNum: 7, Abbr: "Harbor", Description: "Harbor", ItemOrder: 1 }]);
  practice.give("UserOdPrefs", []);
  const works = (DefaultClinicNum: number | null) =>
    practice.instead.set("/auth/me", () => ({
      status: 200,
      body: {
        User: { UserNum: 1, UserName: "Fran Dummy" },
        Permissions: [{ PermType: "AppointmentsModule" }],
        Clinics: { Enabled: true, ClinicNums: [], DefaultClinicNum },
      },
    }));
  works(7);
  await start();
  expect(new Set(reads().map(({ query }) => query.get("ClinicNum")))).toEqual(new Set(["7"]));
  fireEvent.click(screen.getByRole("button", { name: "All filters" }));
  expect((await screen.findByRole("combobox", { name: "Clinic" })).textContent).toContain("Harbor");
  cleanup();
  practice.asked.length = 0;
  works(null);
  await start();
  expect(new Set(reads().map(({ query }) => query.get("ClinicNum")))).toEqual(new Set(["0"]));
  await settle();
});
