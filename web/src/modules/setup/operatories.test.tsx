// SPDX-License-Identifier: AGPL-3.0-or-later
// Operatories against the made-up ones: the rules, the panel, the order, and combining.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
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

test("appointments get their providers anew, and a new one begins empty", async () => {
  openAt("/setup/appointments/operatories", { has: ["Setup", "AppointmentEdit"] });
  await table();
  press("Op 1");
  await screen.findByRole("heading", { name: "Edit Operatory" });
  press("Update provs on future appts");
  await screen.findByText("2 appointments were changed.");
  press("Add");
  await screen.findByRole("heading", { name: "New Operatory" });
  expect(panel().queryByRole("button", { name: /^Update provs/ })).toBeNull();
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
