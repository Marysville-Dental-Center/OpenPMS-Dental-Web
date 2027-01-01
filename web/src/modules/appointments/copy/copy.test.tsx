// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { type CopiedRow, setSession } from "../../../api/client";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { agoOf, copyOf, isAlert, leftOut, medicalOf, phonesOf, statusOf, todayBy } from "./words";

giveSizes();

const row = (more: Partial<CopiedRow> = {}): CopiedRow => ({
  Time: "08:55",
  Minutes: 75,
  Operatory: "Op 1",
  OperatoryOrder: 1,
  Provider: "HYG (DOC)",
  Status: "Scheduled",
  Confirmation: "Confirmed",
  PatNum: 912,
  LName: "Sample",
  FName: "Ada",
  MiddleI: "",
  Preferred: "",
  Birthdate: "1980-02-03",
  WirelessPhone: "(555)555-0101",
  HmPhone: "",
  WkPhone: "(555)555-0102",
  Procedures: "RecExam",
  Note: "",
  MedUrgNote: "",
  Premed: false,
  HasMedicalAlert: false,
  Medical: { IsShown: true, AllergiesState: "None", Allergies: [], ProblemsState: "NotEntered", Problems: [] },
  ...more,
});
const medical = (more: Partial<NonNullable<CopiedRow["Medical"]>>) => {
  const Medical = {
    IsShown: true,
    AllergiesState: "None",
    Allergies: [],
    ProblemsState: "None",
    Problems: [],
    ...more,
  };
  return row({ Medical });
};

test("nothing is read as no allergies that doesn't mean it", () => {
  expect(medicalOf(row())).toBe("Allergies: None\nProblems: Not entered");
  expect(medicalOf(medical({ AllergiesState: "NoneActive" }))).toBe("Allergies: None active\nProblems: None");
  // Listed, and nothing came; a word of a later server; an entry beside "None".
  expect(medicalOf(medical({ AllergiesState: "Listed", ProblemsState: "Asked" }))).toBe(
    "Allergies: see the chart\nProblems: see the chart",
  );
  const Allergies = [
    { Description: "Latex", Reaction: "Rash", IsUnknown: false },
    { Description: "", Reaction: "", IsUnknown: true },
  ];
  expect(medicalOf(medical({ Allergies }))).toBe(
    "Allergies: Latex (Rash), unknown entry, see the chart\nProblems: None",
  );
  expect(medicalOf(medical({ IsShown: false }))).toBe("Allergies and problems: not shown to you");
  expect(medicalOf(row({ Medical: null }))).toBe("");
  expect(medicalOf(row({ Medical: null, HasMedicalAlert: true }))).toBe("Problem or allergy on file");
  expect(medicalOf(row({ Medical: null, HasMedicalAlert: true, Premed: true, MedUrgNote: " Call MD " }))).toBe(
    "Premedicate\nCall MD",
  );
  expect(
    [row(), row({ Premed: true }), medical({ Allergies }), row({ Medical: null, HasMedicalAlert: true })].map(isAlert),
  ).toEqual([false, true, true, true]);
  const day = { ReadAt: "", Date: "", NotShown: ["Room 3"] };
  expect(leftOut({ ...day, Rows: [row()] })).toEqual(["Not shown to you: Room 3"]);
  expect(leftOut({ ...day, NotShown: [], Rows: [row({ Medical: null })] })[0]).toMatch(
    /does not mean that there are none/,
  );
});

test("it says when it was made by the practice's clock, and how long ago", () => {
  const ReadAt = "2027-01-11T10:42:03-08:00";
  expect(copyOf(ReadAt)).toBe("Copy of Monday, January 11, 2027, 10:42 AM");
  const after = (minutes: number) => agoOf(ReadAt, Date.parse(ReadAt) + minutes * 60_000);
  expect([after(0), after(1), after(35), after(150), after(-5)]).toEqual([
    "just now",
    "a minute ago",
    "35 minutes ago",
    "2 hours ago",
    "just now",
  ]);
  // Ten in the evening there is the next day by UTC, and the day after comes at midnight there.
  const at = (time: string) => todayBy(ReadAt, Date.parse(time));
  expect([at("2027-01-12T06:00:00Z"), at("2027-01-12T08:00:00Z")]).toEqual(["2027-01-11", "2027-01-12"]);
  expect(phonesOf(row())).toBe("Cell: (555)555-0101\nWk: (555)555-0102");
  expect(statusOf(row({ Status: "PtNote", Confirmation: "" }))).toBe("Patient note");
});

// ---- The page while the API is away ----

const session = {
  SessionId: "s1",
  CsrfToken: "c1",
  User: { UserNum: 1, UserName: "Fran Dummy" },
  EndsAt: "",
  IdleMinutes: null,
  Workstation: { Name: "A", IsShared: false, HasHelper: false },
  Version: "1",
};
const ReadAt = "2027-01-11T10:42:03-08:00";
let asked: string[] = [];
let hasCopy = true;
const print = vi.fn();

beforeEach(() => {
  asked = [];
  hasCopy = true;
  print.mockClear();
  vi.stubGlobal("print", print);
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse(ReadAt) + 35 * 60_000 });
  vi.stubGlobal(
    "EventSource",
    class {
      addEventListener() {}
      close() {}
    },
  );
  const days: Record<string, CopiedRow[]> = {
    "2027-01-11": [
      row(),
      row({
        Time: "08:00",
        Operatory: "Op 2",
        OperatoryOrder: 2,
        PatNum: 913,
        LName: "Example",
        FName: "Ben",
        Premed: true,
      }),
    ],
    "2027-01-12": [],
  };
  vi.stubGlobal("fetch", async (address: string, { method = "GET" } = {}) => {
    asked.push(`${method} ${address}`);
    const say = (status: number, body?: object) => new Response(body ? JSON.stringify(body) : null, { status });
    if (address === "/app/session") return say(200, session);
    if (address.startsWith("/app/schedule-copy") && !hasCopy)
      return say(404, { code: "no_copy", title: "", status: 404 });
    if (address === "/app/schedule-copy") return say(200, { ReadAt, Days: Object.keys(days) });
    if (address.endsWith("/printed")) return say(204);
    const day = address.split("/").at(-1) ?? "";
    if (days[day]) return say(200, { ReadAt, Date: day, Rows: days[day], NotShown: [] });
    return say(502, { code: "api_unreachable", title: "", status: 502 });
  });
  window.history.replaceState(null, "", "/offline");
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const names = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((one) => within(one).getAllByRole("gridcell")[3]?.textContent?.split("\n")[0]);

test("it is there while the API answers nothing at all, in the order one chooses", async () => {
  render(<Frame />);
  expect(await screen.findByText(/Copy of Monday, January 11, 2027, 10:42 AM/)).toBeTruthy();
  await screen.findByRole("grid", { name: "Copy of the schedule" });
  await waitFor(() => expect(names()).toEqual(["Sample, Ada", "Example, Ben"]));
  fireEvent.click(screen.getByRole("radio", { name: "By time" }));
  await waitFor(() => expect(names()).toEqual(["Example, Ben", "Sample, Ada"]));
  fireEvent.change(screen.getByRole("textbox", { name: "Find a name" }), { target: { value: "ada" } });
  await waitFor(() => expect(names()).toEqual(["Sample, Ada"]));
  expect(asked.filter((one) => one.endsWith("2027-01-11"))).toHaveLength(1);
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("radio", { name: /Jan 12|Tomorrow/ }));
  expect(await screen.findByText("Nobody in this copy has this in their name.")).toBeTruthy();
});

test("a printing is written down before the print window opens", async () => {
  render(<Frame />);
  await screen.findByRole("grid", { name: "Copy of the schedule" });
  fireEvent.click(await screen.findByRole("button", { name: "Print" }));
  await waitFor(() => expect(print).toHaveBeenCalledOnce());
  expect(asked.at(-1)).toBe("POST /app/schedule-copy/2027-01-11/printed");
  const paper = document.querySelector("[data-paper]")?.textContent ?? "";
  expect(paper).toContain("Copy of the schedule: Monday, January 11, 2027");
  expect(paper).toContain("For reading only.");
});

test("without a copy it says so, and why", async () => {
  hasCopy = false;
  render(<Frame />);
  expect(await screen.findByText("There is no copy of your schedule")).toBeTruthy();
});
