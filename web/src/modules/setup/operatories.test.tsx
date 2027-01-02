// SPDX-License-Identifier: AGPL-3.0-or-later
// Operatories against the made-up ones: the rules, the panel, the order, and combining.
import { fireEvent, renderHook, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { usePins } from "../../app/pins";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { namesApart } from "./Operatories";
import { inOrder, type Provider, placesOf, providersFor } from "./operatory";
import { openAt } from "./testing";

giveSizes();

const provider = (ProvNum: number, Abbr: string, more: object = {}) =>
  ({ ProvNum, Abbr, ItemOrder: ProvNum, IsHidden: false, ...more }) as Provider;
const lists = {
  Providers: [provider(1, "EXAM"), provider(2, "SAMP"), provider(4, "MUST"), provider(5, "OLD", { IsHidden: true })],
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const panel = () => within(screen.getByRole("complementary"));
const table = () => screen.findByRole("table", { name: "Operatories" });

test("who fits a clinic", () => {
  const links = [{ ProvNum: 1, ClinicNum: 5 }];
  const abbrs = (how: Parameters<typeof providersFor>[2]) =>
    providersFor(lists.Providers, links, how).map(({ Abbr }) => Abbr);
  expect(abbrs({ ClinicNum: null, own: null, hasClinics: false })).toEqual(["EXAM", "SAMP", "MUST"]);
  expect(abbrs({ ClinicNum: 5, own: null, hasClinics: true })).toEqual(["EXAM", "SAMP", "MUST"]);
  expect(abbrs({ ClinicNum: 6, own: null, hasClinics: true })).toEqual(["SAMP", "MUST"]);
  // Of no clinic: only who is bound to none. And whoever is entered stays.
  expect(abbrs({ ClinicNum: null, own: 5, hasClinics: true })).toEqual(["SAMP", "MUST", "OLD"]);
});

test("the order of some among all", () => {
  expect(placesOf([1, 2, 3, 4], [4, 2])).toEqual([1, 4, 3, 2]);
  const rows = [
    { OperatoryNum: 1, OpName: "One" },
    { OperatoryNum: 2, OpName: "Two" },
  ];
  expect(inOrder(rows, [2, 1, 9]).map(({ OpName }) => OpName)).toEqual(["Two", "One"]);
});

test("one is changed in the panel", async () => {
  const { last } = openAt("/setup/appointments/operatories");
  const found = await table();
  expect(within(found).getAllByRole("row")).toHaveLength(7);
  // What else is in this part of Setup stands at the left.
  expect(screen.getByRole("link", { name: "Recall Types" })).toBeTruthy();
  await expectNoAxeFaults();
  press("Op 3");
  await screen.findByRole("heading", { name: "Edit Operatory" });
  fireEvent.change(panel().getByLabelText(/^Op Name/), { target: { value: "" } });
  press("Save");
  await panel().findByText("Operatory name cannot be blank.");
  fireEvent.change(panel().getByLabelText(/^Op Name/), { target: { value: "Room 3" } });
  fireEvent.click(panel().getByRole("switch", { name: /^Is Hygiene/ }));
  await expectNoAxeFaults();
  press("Save");
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(last("PUT /api/v1/operatories/{}")).toMatchObject({
    body: { OpName: "Room 3", IsHygiene: true },
    ifMatch: expect.any(String),
  });
  await waitFor(() => expect(screen.getByRole("button", { name: "Room 3" })).toBeTruthy());
});

test("the order is saved with the whole list", async () => {
  const { last } = openAt("/setup/appointments/operatories");
  await table();
  fireEvent.keyDown(screen.getByRole("button", { name: /^Move Op 1/ }), { key: "ArrowDown", altKey: true });
  await waitFor(() => expect(last("PUT /api/v1/operatories")).toBeDefined());
  const Items = last("PUT /api/v1/operatories")?.body?.Items as { OpName: string }[];
  expect(Items.map(({ OpName }) => OpName).slice(0, 3)).toEqual(["Op 2", "Op 1", "Op 3"]);
  expect(last("PUT /api/v1/operatories")?.ifMatch).toMatch(/^"/);
});

test("appointments get their providers anew, and a new one begins empty and stands last", async () => {
  const { last } = openAt("/setup/appointments/operatories", { has: ["Setup", "AppointmentEdit"] });
  await table();
  press("Op 1");
  await screen.findByRole("heading", { name: "Edit Operatory" });
  press("Update provs on future appts");
  await screen.findByText("2 appointments were changed.");
  press("Add");
  await screen.findByRole("heading", { name: "New Operatory" });
  expect(panel().queryByRole("button", { name: /^Update provs/ })).toBeNull();
  fireEvent.change(panel().getByLabelText(/^Op Name/), { target: { value: "Op last" } });
  press("Save");
  await waitFor(() => expect(last("POST /api/v1/operatories")?.body?.ItemOrder).toBeGreaterThan(1));
});

test("operatories of one name are told apart by the abbreviation, and by the number where that is the same too", () => {
  const row = (OperatoryNum: number, OpName: string, Abbrev = "") => ({ OperatoryNum, OpName, Abbrev });
  const names = namesApart([row(1, "Op 1", "A"), row(2, "Op 1", "B"), row(3, "Op 2", "B"), row(4, ""), row(5, " ")]);
  expect([...names.values()]).toEqual(["Op 1, A", "Op 1, B", "Op 2", "No name (#4)", "No name (#5)"]);
});

test("combining", async () => {
  const { last } = openAt("/setup/appointments/operatories");
  await table();
  press("Combine");
  await screen.findByRole("heading", { name: "Combine Operatories" });
  const combine = () => fireEvent.click(panel().getByRole("button", { name: "Combine" }));
  combine();
  expect(panel().getByText("Choose two or more operatories.")).toBeTruthy();
  fireEvent.click(panel().getByLabelText("Op 1"));
  fireEvent.click(panel().getByLabelText("Op 2"));
  combine();
  expect(panel().getByText("Choose the one to keep.")).toBeTruthy();
  fireEvent.change(panel().getByLabelText("Keep this one"), { target: { value: "1" } });
  await expectNoAxeFaults();
  combine();
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Combine" }));
  await screen.findByText(/All appointments are in Op 2 now/);
  expect(last("POST /api/v1/operatories/Merge")?.body).toMatchObject({ OperatoryNumInto: 2, OperatoryNums: [1] });
});

test("what would overlap after combining is listed, goes to the pinboard, and is printed", async () => {
  const apt = (AptNum: number, more: object) => ({
    AptNum,
    PatNum: 440,
    AptStatus: "Scheduled",
    AptDateTime: "2027-01-05T09:20:00",
    Op: 1,
    ProvNum: 1,
    IsHygiene: false,
    ProcDescript: "EX1",
    Note: "",
    ...more,
  });
  const { last } = openAt("/setup/appointments/operatories", {
    answers: {
      "GET /api/v1/appointments": {
        Items: [apt(72, { Note: "Call first" }), apt(71, { AptDateTime: "2027-01-04T14:00:00", PatNum: 441 })],
        Next: null,
      },
      "POST /api/v1/records/Names": {
        References: [
          { Kind: "Patient", Num: 440, Text: "patient 440", Name: "Model, Carla" },
          { Kind: "Patient", Num: 441, Text: "patient 441", Name: "Mock, Hugo" },
        ],
      },
    },
  });
  await table();
  press("Combine");
  await screen.findByRole("heading", { name: "Combine Operatories" });
  fireEvent.click(panel().getByLabelText("Op 1"));
  fireEvent.click(panel().getByLabelText("Op 3"));
  fireEvent.change(panel().getByLabelText("Keep this one"), { target: { value: "1" } });
  fireEvent.click(panel().getByRole("button", { name: "Combine" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Combine" }));
  await screen.findByText(/^Cannot merge operatories due to appointment conflicts: 2 would overlap/);
  expect(screen.queryByRole("heading", { name: "Combine Operatories" })).toBeNull();
  await screen.findByText("Model, Carla");
  const print = vi.fn();
  vi.stubGlobal("print", print);
  await expectNoAxeFaults();
  press("Print");
  await waitFor(() => expect(print).toHaveBeenCalled());
  expect(last("POST /api/v1/audit/trail/Printing")?.body).toEqual({
    Kind: "AppointmentConflicts",
    Action: "Previewed",
  });
  const paper = document.querySelector("[data-paper]")?.textContent ?? "";
  expect(paper).toMatch(
    /^Operatory Merge - Conflict Appointment List.*Mock, Hugo01\/04\/2027 {2}2:00 PM.*Model, Carla.*Call first/,
  );
  fireEvent(window, new Event("afterprint"));
  fireEvent.contextMenu(screen.getByText("Mock, Hugo"));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Send to Pinboard" }));
  await waitFor(() => expect(screen.queryByText("Mock, Hugo")).toBeNull());
  expect(screen.getByText("Model, Carla")).toBeTruthy();
  const { result } = renderHook(usePins);
  expect(result.current).toEqual([71]);
  expect(screen.getByRole("button", { name: "Appointment book" })).toBeTruthy();
});

test("somebody who is limited to a clinic chooses only that one, and only where the practice has clinics", async () => {
  const Clinics = [
    { ClinicNum: 1, Abbr: "North", IsHidden: false },
    { ClinicNum: 2, Abbr: "South", IsHidden: false },
  ];
  const at = (ValueString: string) =>
    openAt("/setup/appointments/operatories", {
      lists: { Clinics, Prefs: [{ PrefName: "EasyNoClinics", ValueString }] },
      clinics: { Enabled: true, IsRestricted: true, ClinicNums: [2] },
    });
  at("0");
  await table();
  const choice = await screen.findByLabelText<HTMLSelectElement>("Clinic");
  expect([...choice.options].map((one) => one.textContent)).toEqual(["All clinics", "South"]);
  at("1");
  await screen.findByRole("button", { name: "Combine" });
  expect(screen.queryByLabelText("Clinic")).toBeNull();
});

test("of one clinic, an operatory in a view without a clinic keeps its place", async () => {
  const Clinics = [{ ClinicNum: 77, Abbr: "Harbor", IsHidden: false }];
  const at = openAt("/setup/appointments/operatories", {
    lists: {
      Clinics,
      Prefs: [{ PrefName: "EasyNoClinics", ValueString: "0" }],
      ApptViewItems: [{ ApptViewItemNum: 1, ApptViewNum: 951, OpNum: 2 }],
    },
    clinics: { Enabled: true, ClinicNums: [77] },
  });
  for (const one of at.lists.Operatories as { ClinicNum: number }[]) one.ClinicNum = 77;
  await table();
  const choice = await screen.findByLabelText<HTMLSelectElement>("Clinic");
  const Harbor = [...choice.options].find(({ textContent }) => textContent === "Harbor");
  fireEvent.change(choice, { target: { value: Harbor?.value } });
  const move = (name: RegExp) =>
    fireEvent.keyDown(screen.getByRole("button", { name }), { key: "ArrowDown", altKey: true });
  move(/^Move Op 1/);
  await screen.findByText(/also stands in an appointment view without a clinic/);
  expect(at.last("PUT /api/v1/operatories")).toBeUndefined();
  move(/^Move Op 3/);
  await waitFor(() => expect(at.last("PUT /api/v1/operatories")).toBeDefined());
});

test("one with future appointments can't be hidden, and those in other clinics are counted", async () => {
  const { routes } = openAt("/setup/appointments/operatories");
  routes["PUT /api/v1/operatories/{}"] = () => {
    throw Object.assign(new Error("In use"), { status: 409, code: "in_use" });
  };
  routes["GET /api/v1/patients/RecordUses"] = () => ({
    Uses: [{ Use: "FutureAppointments", Count: 5, CountElsewhere: 3, Items: [], HasMore: false }],
  });
  await table();
  press("Op 3");
  await screen.findByRole("heading", { name: "Edit Operatory" });
  fireEvent.click(panel().getByRole("switch", { name: /^Is Hidden/ }));
  press("Save");
  await panel().findByText(/Future appointments: 5\. Of these, in clinics that you cannot open: 3\./);
});
