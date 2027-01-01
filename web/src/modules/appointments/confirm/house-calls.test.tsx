// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { Practice, Stream } from "../testing";
import { type Calls, callsFile, houseCalls } from "./house-calls";

type Person = NonNullable<ReturnType<Calls["people"]["get"]>>;
const person: Person = {
  PatNum: 4,
  Guarantor: 4,
  LName: 'Sam"ple',
  FName: "Anna",
  MiddleI: "",
  Preferred: "",
  ClinicNum: null,
  PriProv: 91,
  HmPhone: "(503)555-0142",
  WkPhone: "",
  WirelessPhone: "(503)555-0143",
  TxtMsgOk: "Yes",
  Email: "anna@example.com",
  PreferConfirmMethod: "None",
  Address: "1 Example St",
  Address2: "",
  City: "Sampletown",
  State: "OR",
  Zip: "97000",
};
const calls: Calls = {
  rows: [
    { AptNum: 10, PatNum: 4, AptDateTime: "2027-01-13T13:30:00-08:00", ProcDescript: "Exam, 2BW" },
    { AptNum: 11, PatNum: 5, AptDateTime: "2027-01-14T00:05:00-08:00", ProcDescript: "" },
  ],
  people: new Map([
    [4, person],
    [5, { ...person, PatNum: 5, LName: "Dummy", Preferred: "Fran", Email: "", PriProv: null }],
  ]),
  newOnes: new Set([11]),
  charts: null,
};

test("one line for each appointment, all in quotes", () => {
  const lines = callsFile(calls, [{ ProvNum: 91, LName: "Example" }]).split("\r\n");
  expect(lines[0]).toMatch(/^"LastName","FirstName","PatientNumber",.+"IsNewPatient","WirelessPhone"$/);
  expect(lines.slice(1)).toEqual([
    '"Sample","Anna","4","(503)555-0142","","anna@example.com","T","1 Example St","","Sampletown","OR","97000","01/13/2027","01:30 PM","Exam, 2BW","91","Example","F","(503)555-0143"',
    '"Dummy","Fran","5","(503)555-0142","","","F","1 Example St","","Sampletown","OR","97000","01/14/2027","12:05 AM","","0","","T","(503)555-0143"',
    "",
  ]);
  const charted = callsFile({ ...calls, charts: new Map([[4, "S12"]]) }, []);
  expect(charted).toContain('"Anna","S12",');
  expect(charted).toContain('"Fran","",');
});

test("the link has to be turned on, and says which number it wants", () => {
  const program = { ProgramNum: 3, ProgName: "HouseCalls", Enabled: true };
  const set = (PropertyDesc: string, PropertyValue: string) => ({ ProgramNum: 3, PropertyDesc, PropertyValue });
  const read = (programs: object[], ...all: object[]) => houseCalls(programs as never, all as never);
  expect(read([{ ...program, Enabled: false }])).toBeNull();
  expect(
    read(
      [program],
      set("Export Path", "C:\\HouseCalls\\"),
      set("Enter 0 to use PatientNum, or 1 to use ChartNum", "1"),
    ),
  ).toEqual({ folder: "C:\\HouseCalls\\", hasCharts: true });
  expect(read([program])).toEqual({ folder: "", hasCharts: false });
});

// ---- Through the page -------------------------------------------------------------------------------------------------------------------

giveSizes();
let practice: Practice;
beforeEach(() => {
  practice = new Practice(["AppointmentsModule"]);
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => {
  cleanup();
  practice.end();
  vi.restoreAllMocks();
});

test("the file is saved by the browser; without a first day nothing is read", async () => {
  practice.give("Programs", [{ ProgramNum: 3, ProgName: "HouseCalls", ProgDesc: "House Calls", Enabled: true }]);
  practice.give("ProgramProperties", []);
  const files: Blob[] = [];
  vi.spyOn(URL, "createObjectURL").mockImplementation((file) => {
    files.push(file as Blob);
    return "blob:made-up";
  });
  history.replaceState(null, "", "/appointments/confirmations?from=2027-05-03&to=2027-05-03&kind=all");
  render(<Frame />);
  await screen.findByRole("grid", { name: "Confirmations" });
  fireEvent.click(screen.getByRole("button", { name: "More for the confirmations" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /^House Calls/ }));
  const panel = await screen.findByRole("dialog", { name: "House Calls" });
  await expectNoAxeFaults();
  const field = (name: string) => within(panel).getByRole("textbox", { name });
  const press = (name: string) => fireEvent.click(within(panel).getByRole("button", { name }));
  fireEvent.change(field("From Date"), { target: { value: "" } });
  press("OK");
  await within(panel).findByText("From Date cannot be left blank.");
  expect(practice.asked.some(({ name }) => name === "GET /appointments")).toBe(false);
  fireEvent.change(field("From Date"), { target: { value: "05/03/2027" } });
  fireEvent.change(field("To Date"), { target: { value: "05/03/2027" } });
  press("OK");
  await screen.findByText(/^\d+ appointments are in the file Appt\.txt$/);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const [first, ...lines] = ((await files[0]?.text()) ?? "").split("\r\n");
  expect(first).toMatch(/^"LastName",/);
  expect(lines[0]).toContain('"05/03/2027"');
  const query = practice.asked.findLast(({ name }) => name === "GET /appointments/Confirmations")?.query;
  expect([query?.get("DateFrom"), query?.get("DateTo"), query?.get("Parts")]).toEqual([
    "2027-05-03",
    "2027-05-03",
    "Addresses",
  ]);
});
