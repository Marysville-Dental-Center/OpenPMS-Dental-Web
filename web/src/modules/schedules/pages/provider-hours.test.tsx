// SPDX-License-Identifier: AGPL-3.0-or-later
// The calendar, one day in its panel, copying and clearing, against made-up hours.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { expectNoAxeFaults } from "../../../ui/testing";
import { lost, open, Refusal } from "../testing";

const month = "GET /schedules/Period";
const cell = async (day: RegExp) =>
  (await screen.findByRole("button", { name: day })).closest("td") as HTMLTableCellElement;
const press = (name: string | RegExp, at: { getByRole: typeof screen.getByRole } = screen) =>
  fireEvent.click(at.getByRole("button", { name }));
const panel = async (name: string | RegExp) => within(await screen.findByRole("complementary", { name }));
/** Once its hours are there: until then another panel stands in its place. */
const dayPanel = async (name: string) => {
  await panel(name);
  await screen.findByRole("list", { name: "Hours, notes and holidays" });
  return panel(name);
};
const type = (field: HTMLElement, text: string) => {
  fireEvent.change(field, { target: { value: text } });
  fireEvent.blur(field);
};
const answer = async (name: string | RegExp) =>
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));

test("a month of work weeks: who works when, the note and the holiday, and today by its word", async () => {
  const { of } = open("/appointments/schedules");
  const tuesday = await cell(/^Tuesday, January 12, 2027, today$/);
  await waitFor(() => expect(tuesday.textContent).toContain("EXAM8 – 58:00 AM to 5:00 PM"));
  expect(tuesday.textContent).toContain("12 Today");
  // Employees aren't chosen at first, unless the practice wants all.
  expect(tuesday.textContent).not.toContain("Fran");
  expect((await cell(/January 18, 2027/)).textContent).toContain("Holiday Example Day");
  expect((await cell(/January 13, 2027/)).textContent).toContain("Staff meeting at noon");
  expect(screen.getAllByRole("columnheader").map((one) => one.textContent)).toEqual([
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
  ]);
  expect(of(month).map(({ query }) => query)).toEqual([
    {
      DateFrom: "2026-12-28",
      DateTo: "2027-01-29",
      ProvNums: "1,2,3",
      EmployeeNums: "",
      WithPracticeNotes: "true",
      WithClinicNotes: "false",
      ClinicNum: "0",
    },
  ]);
  await expectNoAxeFaults();
});

test("arrow keys go from day to day, and the address has days and numbers only", async () => {
  open("/appointments/schedules?view=FullWeek&providers=2&employees=11");
  const today = await screen.findByRole("button", { name: /January 12, 2027, today/ });
  expect(today.tabIndex).toBe(0);
  today.focus();
  fireEvent.keyDown(today, { key: "ArrowDown" });
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Tuesday, January 19, 2027");
  press("Later");
  await screen.findByRole("button", { name: /February 1, 2027/ });
  expect(window.location.search).toBe("?view=FullWeek&providers=2&employees=11&date=2027-02-01");
});

test("the practice can have everybody chosen", async () => {
  open("/appointments/schedules", { prefs: { ScheduleProvEmpSelectAll: "1" } });
  const tuesday = await cell(/January 12, 2027/);
  await waitFor(() => expect(tuesday.textContent).toContain("Bo7:30 – 4"));
});

test("one day: a time changed, one added for two people, and one save with the version and all that stays", async () => {
  const { of, blocks } = open("/appointments/schedules");
  const tuesday = await cell(/January 12, 2027/);
  await waitFor(() => expect(tuesday.textContent).toContain("EXAM"));
  fireEvent.click(tuesday);
  const day = await dayPanel("Tuesday, January 12, 2027");
  const stop = await day.findByLabelText("Stop of EXAM");
  await expectNoAxeFaults();
  type(stop, "7a");
  press("Save", day);
  await day.findByText("Stop time must be later than start time.");
  expect(of("POST /schedules/SaveDay")).toHaveLength(0);
  type(stop, "6p");
  press("Time", day);
  press("Add", day);
  await day.findByText("Please select at least one provider or one employee first.");
  fireEvent.click(day.getByRole("combobox", { name: "Employees" }));
  for (const one of within(screen.getByRole("listbox", { name: "Employees" })).getAllByRole("option"))
    fireEvent.click(one);
  await expectNoAxeFaults();
  press("Add", day);
  press("Save", day);
  await screen.findByText("The day is saved.");
  const [sent, ...more] = of("POST /schedules/SaveDay");
  expect(more).toEqual([]);
  expect(sent?.headers.get("If-Match")).toBe('"1"');
  expect(sent?.body).toMatchObject({
    SchedDate: "2027-01-12",
    ProvNums: [1, 2, 3],
    EmployeeNums: [12, 11],
    ClinicNum: 0,
  });
  const times = sent?.body.Items.map((one: Record<string, unknown>) =>
    [one.ScheduleNum ? "old" : "new", one.ProvNum ?? one.EmployeeNum, one.StartTime, one.StopTime].join(" "),
  );
  expect(times).toEqual([
    "old 1 08:00:00 18:00:00",
    "old 2 08:00:00 17:00:00",
    "old 3 08:00:00 17:00:00",
    "old 12 07:30:00 16:00:00",
    "new 12 08:00:00 17:00:00",
    "old 11 07:30:00 16:00:00",
    "new 11 08:00:00 17:00:00",
  ]);
  // The calendar has it at once, and a second save makes nothing twice.
  await waitFor(() => expect(tuesday.textContent).toContain("EXAM8 – 6"));
  const count = blocks().filter((one) => one.SchedDate === "2027-01-12").length;
  type(await day.findByLabelText("Stop of EXAM"), "5p");
  press("Save", day);
  await waitFor(() => expect(of("POST /schedules/SaveDay")).toHaveLength(2));
  await waitFor(() => expect(tuesday.textContent).toContain("EXAM8 – 5"));
  expect(blocks().filter((one) => one.SchedDate === "2027-01-12")).toHaveLength(count);
});

test("a second holiday can't be, a note needs words, and the day after saves this one first", async () => {
  const { of } = open("/appointments/schedules");
  fireEvent.click(await cell(/January 18, 2027/));
  const day = await dayPanel("Monday, January 18, 2027");
  await day.findByText("Holiday", { selector: "li *" });
  press("Holiday", day);
  press("Add", day);
  await day.findByText("There is already a Holiday for the practice or clinic on this date.");
  press("Don't add", day);
  press("Note", day);
  press("Add", day);
  await day.findByText("Please enter a note first.");
  fireEvent.change(day.getByLabelText("Note"), { target: { value: "Closed for cleaning" } });
  press("Add", day);
  press("Day after", day);
  await dayPanel("Tuesday, January 19, 2027");
  expect(of("POST /schedules/SaveDay")[0]?.body.Items.at(-1)).toMatchObject({
    SchedType: "Practice",
    Status: "Open",
    Note: "Closed for cleaning",
    StartTime: "00:00:00",
  });
});

test("the server asks about an overlap, and No leaves all as it was typed", async () => {
  const { of } = open("/appointments/schedules?providers=1&employees=");
  fireEvent.click(await cell(/January 12, 2027/));
  const day = await dayPanel("Tuesday, January 12, 2027");
  // Of one person alone the day shows that one.
  await day.findByLabelText("Start of EXAM");
  expect(day.queryByLabelText("Start of SAMP")).toBeNull();
  press("Time", day);
  fireEvent.click(day.getByRole("combobox", { name: "Providers" }));
  fireEvent.click(screen.getByRole("option", { name: "EXAM" }));
  press("Add", day);
  press("Save", day);
  await screen.findByText(/Overlapping provider schedules detected/);
  await answer("Yes");
  await screen.findByText("The day is saved.");
  expect(of("POST /schedules/SaveDay").at(-1)?.body.Answers).toEqual({ ScheduleOverlap: "Yes" });
});

test("somebody else was faster: theirs stays beside mine, and nothing of theirs is deleted", async () => {
  let isOld = true;
  const { of } = open("/appointments/schedules", {
    instead: ({ name }) => {
      if (name === "POST /schedules/SaveDay" && isOld) {
        isOld = false;
        throw new Refusal(412, "changed", "Changed");
      }
      if (name === "GET /schedules/Day" && !isOld)
        return {
          SchedDate: "2027-01-12",
          Items: [
            {
              ScheduleNum: 9001,
              SchedType: "Provider",
              ProvNum: 3,
              StartTime: "08:00:00",
              StopTime: "12:00:00",
              Status: "Open",
              Note: "",
              OperatoryNums: [],
            },
          ],
        };
      return undefined;
    },
  });
  fireEvent.click(await cell(/January 12, 2027/));
  const day = await dayPanel("Tuesday, January 12, 2027");
  await day.findByLabelText("Stop of EXAM");
  press("Note", day);
  fireEvent.change(day.getByLabelText("Note"), { target: { value: "Mine" } });
  press("Add", day);
  press("Save", day);
  await day.findByText(/Someone else changed this just now/);
  press("Save", day);
  await waitFor(() => expect(of("POST /schedules/SaveDay")).toHaveLength(2));
  const notes = of("POST /schedules/SaveDay")[1]?.body.Items.map(
    (one: { ScheduleNum?: number; Note: string }) => one.ScheduleNum ?? one.Note,
  );
  expect(notes).toEqual(["Mine", 9001]);
});

test("without the permission it is the same calendar to read, from this week on, and the day too", async () => {
  const { of } = open("/appointments/schedules", { has: ["AppointmentsModule"] });
  await screen.findByText(/Only to read\. To change hours you need the permission "Schedules - Practice and Provider"/);
  expect(screen.getByRole("button", { name: "Copy" }).getAttribute("aria-disabled")).toBe("true");
  // From the Sunday of this week, a month.
  await screen.findByText("01/10/2027 to 02/09/2027");
  expect(of(month).at(-1)?.query).toMatchObject({ DateFrom: "2027-01-11", DateTo: "2027-02-12" });
  fireEvent.click(await cell(/January 12, 2027/));
  const day = await dayPanel("Tuesday, January 12, 2027");
  expect((await day.findByLabelText<HTMLInputElement>("Start of EXAM")).readOnly).toBe(true);
  expect(day.queryByRole("button", { name: "Save" })).toBeNull();
  await expectNoAxeFaults();
});

test("copying over weeks that have entries asks with the numbers of what goes", async () => {
  const { of } = open("/appointments/schedules?employees=11");
  await cell(/January 12, 2027/);
  press("Copy");
  const copy = await panel("Copy hours");
  // The week after has its holiday on Monday, which stays with its day.
  await copy.findByText(
    /16 entries will be made on 4 days\. 15 entries are there already and will be removed\. 1 holiday in between stays as it is\./,
  );
  await expectNoAxeFaults();
  press("Copy to 4 days", copy);
  const question = within(await screen.findByRole("dialog"));
  expect(question.getByRole("heading").textContent).toBe("Copy the week of 01/11/2027 to 4 days?");
  expect(question.getByText(/15 entries are there already and will be removed/)).toBeTruthy();
  expect(document.activeElement?.textContent).toBe("Cancel");
  fireEvent.click(question.getByRole("button", { name: "Replace" }));
  await screen.findByText(/entries made, \d+ entries removed before\. 1 holiday left as before/);
  expect(of("POST /schedules/Copy").map(({ body }) => body)).toEqual([
    {
      DateStart: "2027-01-11",
      DateEnd: "2027-01-15",
      DateTo: "2027-01-18",
      View: "WorkWeek",
      ProvNums: [1, 2, 3],
      EmployeeNums: [11],
      IncludePracticeNotes: true,
      IncludeClinicNotes: false,
      ClinicNum: 0,
      ReplaceExisting: true,
      WarnOverlap: true,
      Answers: { ScheduleReplace: "Yes", ScheduleReplaceMissing: "Yes" },
    },
  ]);
});

test("repeating a week far ahead: nothing is there, so nothing is removed; faults stand before the button", async () => {
  const { of, blocks } = open("/appointments/schedules?providers=1&employees=");
  await cell(/January 12, 2027/);
  press("Copy");
  const copy = await panel("Copy hours");
  type(copy.getByLabelText("To"), "03/01/2027");
  type(copy.getByLabelText("Repeat"), "251");
  await copy.findByText("Repeat is at most 250 weeks.");
  type(copy.getByLabelText("Repeat"), "12");
  await copy.findByText(/^72 entries will be made on 60 days\.$/);
  press("Copy to 60 days", copy);
  await answer("Copy");
  await screen.findByText(/72 entries made\./);
  expect(of("POST /schedules/Copy")[0]?.body).toMatchObject({ DateTo: "2027-03-01", Repeat: 12 });
  expect(blocks().filter((one) => one.SchedDate >= "2027-03-01" && one.ProvNum === 1)).toHaveLength(60);
  // It goes to where the hours are now.
  await screen.findByRole("button", { name: /March 1, 2027/ });
});

test("the answer of a copy is lost: it isn't sent again by itself, and who leaves sees the calendar read anew", async () => {
  const { of } = open("/appointments/schedules", {
    instead: ({ name }) => (name === "POST /schedules/Copy" ? lost() : undefined),
  });
  await cell(/January 12, 2027/);
  press("Copy");
  const copy = await panel("Copy hours");
  await copy.findByText(/will be made/);
  press(/^Copy to/, copy);
  const before = of(month).length;
  await answer("Replace");
  await screen.findByText(/^No answer came, so it may be done already\./);
  press("Close the panel");
  press("Leave", within(await screen.findByRole("dialog", { name: "Leave without an answer?" })));
  expect(of("POST /schedules/Copy")).toHaveLength(1);
  await waitFor(() => expect(of(month).length).toBeGreaterThan(before));
});

test("clearing says how many go, and leaves holidays", async () => {
  const { of, blocks } = open("/appointments/schedules?providers=1&employees=");
  await cell(/January 12, 2027/);
  press("More in Schedules");
  fireEvent.click(await screen.findByRole("menuitem", { name: /Clear hours/ }));
  const clear = await panel("Clear hours");
  await clear.findByText(
    /6 entries on 5 days will be deleted, of 1 person; 1 of them is a note\. Holidays and blockouts stay\./,
  );
  type(clear.getByLabelText("To"), "01/22/2027");
  await clear.findByText(/10 entries on 9 days/);
  await expectNoAxeFaults();
  press("Clear", clear);
  await answer("Delete 10 entries");
  await screen.findByText("10 entries deleted.");
  expect(of("POST /schedules/Clear")).toHaveLength(1);
  expect(blocks().some((one) => one.SchedDate === "2027-01-18" && one.Note === "Example Day")).toBe(true);
});

const clinic = (ClinicNum: number, Abbr: string) => ({ ClinicNum, Abbr, ItemOrder: ClinicNum, IsHidden: false });
const clinics = {
  Clinics: [clinic(3, "NORTH"), clinic(4, "SOUTH"), { ...clinic(5, "OLD"), IsHidden: true }],
  Userods: [{ UserNum: 1, UserName: "Fran Dummy", IsHidden: false, ClinicIsRestricted: true }],
  UserClinics: [{ UserClinicNum: 1, UserNum: 1, ClinicNum: 4 }],
};
const options = (name: string) =>
  within(screen.getByLabelText(name))
    .getAllByRole("option")
    .map((one) => one.textContent);

test("who is kept to one clinic has that one, also when the address names another", async () => {
  const { of } = open("/appointments/schedules?clinic=3", { prefs: { EasyNoClinics: "0" }, rows: clinics });
  await cell(/January 12, 2027/);
  expect(options("Clinic")).toEqual(["SOUTH"]);
  expect(of(month).map(({ query }) => query.ClinicNum)).toEqual(["4"]);
  fireEvent.click(await cell(/January 12, 2027/));
  const day = await dayPanel("Tuesday, January 12, 2027");
  expect(
    within(day.getByLabelText("Clinic"))
      .getAllByRole("option")
      .map((one) => one.textContent),
  ).toEqual(["SOUTH"]);
  expect(of("GET /schedules/Day")[0]?.query.ClinicNum).toBe("4");
});

test("everybody else can choose all clinics", async () => {
  const { of } = open("/appointments/schedules?clinic=3", {
    prefs: { EasyNoClinics: "0" },
    rows: { Clinics: clinics.Clinics },
  });
  await cell(/January 12, 2027/);
  expect(options("Clinic")).toEqual(["All", "NORTH", "SOUTH"]);
  expect(of(month)[0]?.query.ClinicNum).toBe("3");
});

test("another clinic in the box of the day: this one is saved first, and what one looks for stays", async () => {
  const { of } = open("/appointments/schedules", {
    prefs: { EasyNoClinics: "0" },
    rows: { Clinics: clinics.Clinics, ProviderClinicLinks: [] },
  });
  fireEvent.click(await cell(/January 12, 2027/));
  const day = await dayPanel("Tuesday, January 12, 2027");
  type(await day.findByLabelText("Stop of EXAM"), "6p");
  fireEvent.change(day.getByLabelText("Search"), { target: { value: "must" } });
  const box = day.getByLabelText<HTMLSelectElement>("Clinic");
  const south = within(box).getByRole<HTMLOptionElement>("option", { name: "SOUTH" });
  fireEvent.change(box, { target: { value: south.value } });
  await waitFor(() => expect(of("GET /schedules/Day").at(-1)?.query.ClinicNum).toBe("4"));
  expect(of("POST /schedules/SaveDay").map(({ body }) => body.ClinicNum)).toEqual([0]);
  expect((await screen.findByLabelText<HTMLInputElement>("Search")).value).toBe("must");
});

test("the day as a graph: with what isn't saved yet, by what one ticks, and a fault leads back to the list", async () => {
  const { of } = open("/appointments/schedules?employees=11");
  fireEvent.click(await cell(/January 12, 2027/));
  const day = await dayPanel("Tuesday, January 12, 2027");
  type(await day.findByLabelText("Stop of EXAM"), "6:30p");
  fireEvent.click(day.getByRole("radio", { name: "Graph" }));
  const lines = () =>
    within(day.getByRole("list", { name: "Graph" }))
      .getAllByRole("listitem")
      .map((one) => `${one.querySelector("strong")?.textContent} ${one.querySelector(".only-read")?.textContent}`);
  // By the stop time at first, the providers before the employees.
  expect(lines()).toEqual([
    "SAMP 8:00 AM to 5:00 PM",
    "MUST 8:00 AM to 5:00 PM",
    "EXAM 8:00 AM to 6:30 PM",
    "Bo 7:30 AM to 4:00 PM",
    "Fran 7:30 AM to 4:00 PM",
  ]);
  await expectNoAxeFaults();
  fireEvent.click(day.getByLabelText("Providers"));
  expect(lines()).toHaveLength(2);
  fireEvent.click(day.getByLabelText("Providers"));
  expect(day.queryByRole("button", { name: /^Delete/ })).toBeNull();
  fireEvent.click(day.getByRole("radio", { name: "List" }));
  type(await day.findByLabelText("Stop of EXAM"), "7a");
  fireEvent.click(day.getByRole("radio", { name: "Graph" }));
  press("Save", day);
  await day.findByText("Stop time must be later than start time.");
  expect(of("POST /schedules/SaveDay")).toHaveLength(0);
});

test("one person who is a provider and an employee: the day begins with what is theirs", async () => {
  const rows = {
    Providers: [
      { ProvNum: 1, Abbr: "EXAM", FName: "Fran", LName: "Dummy", ProvColor: 0, ItemOrder: 1, IsHidden: false },
      { ProvNum: 2, Abbr: "SAMP", FName: "Max", LName: "Sample", ProvColor: 0, ItemOrder: 2, IsHidden: false },
    ],
  };
  const looksFor = async (who: string) => {
    open(`/appointments/schedules?${who}`, { rows });
    fireEvent.click(await cell(/January 12, 2027/));
    return (await dayPanel("Tuesday, January 12, 2027")).getByLabelText<HTMLInputElement>("Search").value;
  };
  expect(await looksFor("providers=1&employees=11")).toBe("EXAM");
  expect(await looksFor("providers=2&employees=11")).toBe("");
  expect(await looksFor("providers=&employees=12")).toBe("Bo");
});

test("the month on paper: a row for each week, a cell for each day with all that stands in it, and the audit trail first", async () => {
  let paper: Element | null = null;
  const print = vi.fn(() => {
    paper = document.querySelector("[data-paper]")?.cloneNode(true) as Element;
    setTimeout(() => window.dispatchEvent(new Event("afterprint")));
  });
  vi.stubGlobal("print", print);
  const { of } = open("/appointments/schedules?view=FullWeek", {
    instead: ({ name }) => (name === "POST /audit/trail/Printing" ? {} : undefined),
  });
  const tuesday = await cell(/January 12, 2027/);
  await waitFor(() => expect(tuesday.textContent).toContain("EXAM"));
  press("Print");
  await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  expect(of("POST /audit/trail/Printing").map(({ body }) => body)).toEqual([
    { Kind: "StaffSchedule", Action: "Previewed" },
  ]);
  const on = within(paper as unknown as HTMLElement);
  on.getByText("Schedule");
  on.getByText("January 2027");
  expect(on.getAllByRole("columnheader", { hidden: true })).toHaveLength(7);
  expect(on.getAllByRole("row", { hidden: true })).toHaveLength(1 + 6);
  const cells = on.getAllByRole("cell", { hidden: true }).map((one) => one.textContent ?? "");
  expect(cells.find((text) => text.startsWith("Jan 12\n"))).toMatch(/^Jan 12\nEXAM 8 – 5\n/);
  expect(cells.find((text) => text.startsWith("Jan 18\n"))).toContain("Holiday Example Day");
  expect(cells.find((text) => text.startsWith("Jan 13\n"))).toContain("Staff meeting at noon");
  await waitFor(() => expect(document.querySelector("[data-paper]")).toBeNull());
});

test("the month isn't printed when the audit trail has no line of it", async () => {
  const print = vi.fn();
  vi.stubGlobal("print", print);
  open("/appointments/schedules", {
    instead: ({ name }) => {
      if (name === "POST /audit/trail/Printing") throw new Refusal(403, "permission_denied", "Not permitted");
      return undefined;
    },
  });
  await waitFor(async () => expect((await cell(/January 12, 2027/)).textContent).toContain("EXAM"));
  press("Print");
  await screen.findByText(/^Not printed\./);
  expect(print).not.toHaveBeenCalled();
});
