// SPDX-License-Identifier: AGPL-3.0-or-later
// Clinics: what they can't be saved with, what is sent, their order, and moving their patients.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults } from "../../ui/testing";
import { clinicFault, type Draft, draftOf, inTurn, patientsOf, requestOf, zoneName } from "./clinics/clinic";
import { madeClinics } from "./made-up/clinics.mjs";
import { openAt } from "./testing";

const start = { isMedical: false, hasRxProc: false };
const draft = (more: Partial<Draft> = {}): Draft => ({
  ...draftOf(undefined, start),
  Abbr: "NEW",
  Description: "A new one",
  ...more,
});

test("what a clinic can't be saved with", () => {
  const wrong = (more: Partial<Draft>) => clinicFault(draft(more), madeClinics);
  expect(wrong({})).toBeNull();
  expect(wrong({ Description: " " })).toMatch(/Description/);
  expect(wrong({ Abbr: "" })).toMatch(/Abbreviation/);
  expect(wrong({ Abbr: "main " })).toBe("Abbreviation already exists.");
  expect(wrong({ Abbr: "old" })).toBeNull();
  expect(wrong({ Abbr: "main", IsHidden: true })).toBeNull();
  expect(wrong({ billing: "one" })).toMatch(/provider/);
  expect(wrong({ Phone: "(555) 555-0140", Fax: "555-0140" })).toMatch(/fax/);
  expect(wrong({ ExternalID: "12a" })).toMatch(/External ID/);
  expect(wrong({ EmailAliasOverride: "Front desk" })).toMatch(/Alias/);
});

test("only what was changed is sent, and a new clinic says its names", () => {
  const first = draft();
  expect(requestOf({ ...first, billing: "treating", City: "Town", billingType: 5 }, first, 2)).toEqual({
    ClinicNum: 2,
    Clinic: { InsBillingProv: -1, City: "Town" },
    DefaultBillingType: 5,
  });
  expect(requestOf({ ...first, autoReceive: "off" }, first, 2)).toEqual({ ClinicNum: 2, AutoReceiveNoAssign: false });
  const none = draftOf(undefined, start);
  expect(requestOf({ ...none, Abbr: "NEW", Description: "A new one" }, none, undefined)).toEqual({
    Clinic: { Abbr: "NEW", Description: "A new one", HasProcOnRx: false },
  });
});

test("a clinic without a time zone gets the practice's with its next save, as in the window", () => {
  const first = draftOf(undefined, { ...start, zone: zoneName("America/Denver") ?? "" });
  expect(first.TimeZone).toBe("Mountain Standard Time");
  expect(requestOf({ ...first, City: "Town" }, first, 2, "")).toEqual({
    ClinicNum: 2,
    Clinic: { City: "Town", TimeZone: "Mountain Standard Time" },
  });
  expect(requestOf({ ...first, City: "Town" }, first, 2)).toEqual({ ClinicNum: 2, Clinic: { City: "Town" } });
  expect(zoneName("Europe/Paris")).toBeUndefined();
});

test("the order, and who is counted", () => {
  const names = (is: boolean) => inTurn(madeClinics, is).map(({ ClinicNum }) => ClinicNum);
  expect(names(false)).toEqual([1, 2, 3]);
  expect(inTurn([...madeClinics].reverse(), true).map(({ Abbr }) => Abbr)).toEqual(["MAIN", "NORTH", "OLD"]);
  const count = (PatStatus: string, Count: number) => ({ By: "Clinic", Num: 1, PatStatus, Count });
  const items = [count("Patient", 5), count("Archived", 2), count("Deleted", 1)];
  expect([patientsOf(items, 1), patientsOf(items, 1, true), patientsOf(items, 2)]).toEqual([5, 8, 0]);
});

const own = {
  has: ["Setup", "ClinicEdit"],
  lists: { Clinics: madeClinics, Prefs: [{ PrefName: "EasyNoClinics", ValueString: "0" }] },
  clinics: { Enabled: true, IsRestricted: true, ClinicNums: [1, 2, 3] },
};
const press = (name: string | RegExp, area: HTMLElement = document.body) =>
  fireEvent.click(within(area).getByRole("button", { name }));

test("a clinic is changed, and one with patients can't be hidden", async () => {
  const { last } = openAt("/lists/clinics", own);
  fireEvent.click(await screen.findByRole("button", { name: "MAIN" }));
  await screen.findByLabelText(/^Is Hidden/);
  const panel = screen.getByRole("complementary", { name: "Edit Clinic" });
  expect(screen.queryByText("OLD")).toBeNull();
  expect(await screen.findByText("1,204")).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.click(within(panel).getByLabelText(/^Is Hidden/));
  press("Save", panel);
  expect(await within(panel).findByText(/has 1,204 patients/)).toBeTruthy();
  fireEvent.click(within(panel).getByLabelText(/^Is Hidden/));
  fireEvent.change(within(panel).getByLabelText("Billing: City"), { target: { value: "Mocktown" } });
  press("Save", panel);
  await waitFor(() =>
    expect(last("POST /api/v1/clinics/Save")?.body).toEqual({ ClinicNum: 1, Clinic: { BillingCity: "Mocktown" } }),
  );
  expect(last("POST /api/v1/clinics/Save")?.ifMatch).toBeTruthy();
});

test("whether a clinic is medical isn't asked where eClinicalWorks is linked, and stays as it is", async () => {
  const inMode = (PropertyValue: string) => ({
    ...own,
    lists: {
      ...own.lists,
      Programs: [{ ProgramNum: 9904, ProgName: "eClinicalWorks", Enabled: true }],
      ProgramProperties: [{ ProgramNum: 9904, PropertyDesc: "eClinicalWorksMode", PropertyValue }],
    },
  });
  for (const [mode, isThere] of [
    ["0", false],
    ["1", true],
    ["2", false],
  ] as const) {
    const { last } = openAt("/lists/clinics", inMode(mode));
    fireEvent.click(await screen.findByRole("button", { name: "MAIN" }));
    await screen.findByLabelText(/^Is Hidden/);
    const panel = screen.getByRole("complementary", { name: "Edit Clinic" });
    fireEvent.change(within(panel).getByLabelText("Billing: City"), { target: { value: "Mocktown" } });
    expect(within(panel).queryByLabelText("Is Medical") !== null, mode).toBe(isThere);
    press("Save", panel);
    await waitFor(() =>
      expect(last("POST /api/v1/clinics/Save")?.body).toEqual({ ClinicNum: 1, Clinic: { BillingCity: "Mocktown" } }),
    );
  }
});

test("all patients of a clinic are moved after a question that counts each of them", async () => {
  const { last } = openAt("/lists/clinics", own);
  fireEvent.click(await screen.findByLabelText("Select NORTH"));
  fireEvent.click(screen.getByLabelText("To Clinic"));
  fireEvent.click(await screen.findByRole("option", { name: /MAIN/ }));
  press("Move Patients");
  const question = await screen.findByRole("dialog");
  expect(question.textContent).toMatch(/all 312 patients to MAIN from: NORTH/);
  press("Move them", question);
  await waitFor(() => expect(last("POST /api/v1/patients/MoveToClinic")?.body).toEqual({ From: [2], To: 1 }));
  expect(await screen.findByText("3 patients are in MAIN now.")).toBeTruthy();
});

test("patients without a clinic stand as Headquarters, and can be given one", async () => {
  const { last } = openAt("/lists/clinics", own);
  fireEvent.click(await screen.findByLabelText("Select HQ"));
  expect(await screen.findByText("25")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /HQ/ })).toBeNull();
  expect(screen.getByText("2 clinics")).toBeTruthy();
  fireEvent.click(screen.getByLabelText("To Clinic"));
  fireEvent.click(await screen.findByRole("option", { name: /MAIN/ }));
  press("Move Patients");
  press("Move them", await screen.findByRole("dialog"));
  await waitFor(() => expect(last("POST /api/v1/patients/MoveToClinic")?.body).toEqual({ From: [0], To: 1 }));
});

test("the order is sent with the hidden ones in their places", async () => {
  const { last } = openAt("/lists/clinics", own);
  const grip = await screen.findByRole("button", { name: /^Move NORTH/ });
  fireEvent.keyDown(grip, { key: "ArrowUp", altKey: true });
  await waitFor(() => expect(last("POST /api/v1/clinics/Reorder")?.body).toEqual({ ClinicNums: [2, 1, 3] }));
});

test("without the right to change them the clinics can be looked at", async () => {
  const { asked } = openAt("/lists/clinics", { ...own, has: ["Setup"] });
  expect(await screen.findByText("NORTH")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "NORTH" })).toBeNull();
  expect(asked.some(({ name }) => name.endsWith("/patients/Counts"))).toBe(false);
});
