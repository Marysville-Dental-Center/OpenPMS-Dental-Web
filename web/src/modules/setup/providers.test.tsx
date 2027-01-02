// SPDX-License-Identifier: AGPL-3.0-or-later
// Providers: what is refused and what is sent, their order, and the page against the made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import type { ListRows } from "../../app/lists";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import {
  countOf,
  draftOf,
  faultOf,
  noNumbers,
  orderOf,
  providersShown,
  requestOf,
  rightFor,
  type Whole,
} from "./providers/provider";
import { openAt } from "./testing";

giveSizes();

const listed = (ProvNum: number, Abbr: string, more: object = {}) =>
  ({
    ProvNum,
    Abbr,
    LName: "",
    FName: "",
    ItemOrder: ProvNum,
    IsHidden: false,
    ProvStatus: "Active",
    ...more,
  }) as ListRows["Providers"];
const all = [
  listed(1, "GRAY", { LName: "Gray", FName: "Dana" }),
  listed(2, "OLD", { IsHidden: true }),
  listed(3, "GONE", { ProvStatus: "Deleted", IsHidden: true }),
  listed(4, "OFFICE", { IsNotPerson: true }),
];
const whole: Whole = {
  Provider: { ProvNum: 1, Abbr: "GRAY", LName: "Gray", FName: "Dana", FeeSched: 51, Birthdate: "0001-01-01" },
  Defaults: { ...noNumbers, DEANum: "EX1" },
  ProviderClinics: [{ ClinicNum: 7, ...noNumbers, StateLicense: "EX-2" }],
  IsAllClinics: false,
  IsNoClinic: false,
  ClinicNums: [7],
  Idents: [],
  User: null,
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const answer = async (yes: string) => {
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: yes }));
};

test("who shows, and the order of all when some are moved", () => {
  const start = { typed: "", withHidden: false, withDeleted: false };
  const names = (sieve: object) => providersShown(all, { ...start, ...sieve }).map(({ Abbr }) => Abbr);
  expect(names({})).toEqual(["GRAY", "OFFICE"]);
  expect(names({ withHidden: true })).toEqual(["GRAY", "OLD", "OFFICE"]);
  expect(names({ withHidden: true, withDeleted: true })).toHaveLength(4);
  expect(names({ typed: "dan gr" })).toEqual(["GRAY"]);
  // Those that aren't shown keep their places.
  expect(orderOf(all, [4, 1])).toEqual([4, 2, 3, 1]);
});

test("what a provider can't be saved with", () => {
  const draft = draftOf(whole);
  const how = { providers: all, own: 1 };
  expect(draft.Birthdate).toBeNull();
  expect(faultOf(draft, how)).toBeNull();
  expect(faultOf({ ...draft, Abbr: " " }, how)).toMatch(/blank/);
  expect(faultOf({ ...draft, SSN: "000-00-0000" }, how)).toMatch(/dash/);
  expect(faultOf({ ...draft, IsNotPerson: true }, how)).toMatch(/Not a Person/);
  expect(faultOf({ ...draft, ProvNumBillingOverride: 1 }, how)).toMatch(/same provider/);
  expect(faultOf({ ...draft, ProvNumBillingOverride: 2 }, how)).toMatch(/cannot be a person/);
  expect(faultOf({ ...draft, ProvNumBillingOverride: 4 }, how)).toBeNull();
  const merchant = (CareCreditMerchantId: string) =>
    faultOf({ ...draft, overrides: { 7: { ...noNumbers, CareCreditMerchantId } } }, how);
  expect([merchant("1234"), merchant("x1234567890123456"), merchant("1234567890123456")]).toEqual([
    "Invalid Merchant Id. Merchant Ids must be a 16-digit number.",
    null,
    null,
  ]);
});

test("only what was changed of a provider is sent", () => {
  const first = draftOf(whole);
  const how = { number: 1, hasClinics: true, before: null };
  expect(requestOf(first, first, how)).toEqual({ ProvNum: 1 });
  expect(requestOf({ ...first, clinics: [], overrides: { 7: noNumbers } }, first, how)).toEqual({
    ProvNum: 1,
    IsNoClinic: true,
    ProviderClinics: [],
  });
  expect(requestOf({ ...first, isAllClinics: true, clinics: [], SchedNote: "x" }, first, how)).toEqual({
    ProvNum: 1,
    Provider: { SchedNote: "x" },
    IsAllClinics: true,
  });
  const fresh = draftOf(undefined);
  const made = requestOf({ ...fresh, Abbr: "NEW" }, fresh, { number: null, hasClinics: false, before: 4 });
  expect(made).toMatchObject({
    Provider: { Abbr: "NEW", FeeSched: null },
    Defaults: noNumbers,
    InsertBeforeProvNum: 4,
  });
  expect(made).not.toHaveProperty("IsAllClinics");
});

test("deleted and deceased patients don't count", () => {
  const items = [
    { By: "PriProv", Num: 1, PatStatus: "Patient", Count: 8 },
    { By: "PriProv", Num: 1, PatStatus: "Archived", Count: 2 },
    { By: "PriProv", Num: 1, PatStatus: "Deceased", Count: 4 },
    { By: "SecProv", Num: 1, PatStatus: "Patient", Count: 1 },
  ];
  expect([countOf(items, "PriProv", 1), countOf(items, "SecProv", 1), countOf(items, "PriProv", 2)]).toEqual([
    10, 1, 0,
  ]);
});

const has = ["ProviderEdit", "ProviderAdd", "ProviderAlphabetize", "SecurityAdmin", "PatPriProvEdit"];

test("who changes a provider, and an instructor of a dental school", () => {
  const doctor = { IsInstructor: false, SchoolClassNum: null };
  expect(rightFor(doctor, true)).toBe("ProviderEdit");
  expect(rightFor({ ...doctor, IsInstructor: true }, true)).toBe("AdminDentalInstructors");
  expect(rightFor({ ...doctor, SchoolClassNum: 4 }, true)).toBe("AdminDentalStudents");
  expect(rightFor({ ...doctor, IsInstructor: true }, false)).toBe("ProviderEdit");
});

test("a provider is changed, and a second abbreviation is asked about", async () => {
  const { last } = openAt("/lists/providers", { has });
  await screen.findByRole("table", { name: "Providers" });
  await expectNoAxeFaults();
  press("EXAM");
  await screen.findByLabelText(/^Abbreviation/);
  type(/^Abbreviation/, "GRAY");
  fireEvent.click(await screen.findByRole("radio", { name: "Supplemental IDs" }));
  type("ID Number 1", "EX-9");
  await expectNoAxeFaults();
  press("Save");
  await answer("Continue");
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(last("POST /api/v1/providers/Save")?.body).toEqual({
    ProvNum: 2,
    Provider: { Abbr: "GRAY" },
    Idents: [{ ProviderIdentNum: 1, PayorID: "X0001", SuppIDType: "SiteNumber", IDNumber: "EX-9" }],
    Confirm: ["abbr_in_use"],
  });
});

test("one whose last day is over: the open claims are shown", async () => {
  openAt("/lists/providers", { has });
  await screen.findByRole("table", { name: "Providers" });
  press("EXAM");
  await screen.findByRole("heading", { name: "Edit Provider" });
  fireEvent.change(await screen.findByLabelText("Term Date"), { target: { value: "12/31/2026" } });
  press("Save");
  await screen.findByText(/Demo, Ines, 01\/04\/2027, Waiting in Queue, 120.00, Example Carrier/);
});

test("the order, and patients who get another provider", async () => {
  const { last } = openAt("/lists/providers", { has });
  await screen.findByRole("table", { name: "Providers" });
  fireEvent.keyDown(screen.getByRole("button", { name: /^Move EXAM/ }), { key: "ArrowUp", altKey: true });
  await waitFor(() => expect(last("POST /api/v1/providers/Reorder")?.body).toEqual({ ProvNums: [2, 1, 3, 4, 5, 6] }));
  fireEvent.click(screen.getByLabelText("Show Patient Count"));
  await screen.findByText("852");
  fireEvent.click(screen.getByLabelText("Select GRAY"));
  fireEvent.click(screen.getByLabelText("To Provider"));
  fireEvent.click(await screen.findByRole("option", { name: /HYG1/ }));
  await expectNoAxeFaults();
  press("Move Pri");
  const ask = within(await screen.findByRole("dialog"));
  // Those who are deleted are moved too, so they count.
  ask.getByText(
    "Move all primary patients to HYG1 from the following providers: GRAY? These are 861, deleted and archived ones too.",
  );
  fireEvent.click(ask.getByRole("button", { name: "Move them" }));
  await screen.findByText("2 patients are changed.");
  expect(last("POST /api/v1/patients/MoveToProvider")?.body).toEqual({ From: [1], To: 3, Kind: "Primary" });
  press("Reassign");
  await answer("Look");
  await answer("Reassign them");
  await screen.findByText("1 patients have another primary provider.");
});

test("many patients are reassigned in parts of a thousand, and if one fails it says how many are done", async () => {
  const { routes, asked } = openAt("/lists/providers", { has });
  const all = Array.from({ length: 2300 }, (_, at) => ({ PatNum: at + 1, PriProv: 1, SeenMost: 2 }));
  const way = "POST /api/v1/patients/ReassignPrimaryProviders";
  type Given = { Run?: boolean; Patients?: readonly object[] };
  let stopsAt = 2;
  let count = 0;
  const answers = routes as Record<string, (user: number, given: Given) => object>;
  answers[way] = (_user, { Run = false, Patients = all }) => {
    if (Run) count += 1;
    if (Run && count === stopsAt) throw Object.assign(new Error("Not now"), { status: 409, code: "conflict" });
    return { Run, Patients };
  };
  const sent = () =>
    asked.flatMap(({ name, body }) => {
      const { Run, Patients } = (body ?? {}) as Given;
      return name === way && Run ? [Patients?.length] : [];
    });
  await screen.findByRole("table", { name: "Providers" });
  fireEvent.click(screen.getByLabelText("Select GRAY"));
  const reassigns = async () => {
    press("Reassign");
    await answer("Look");
    await answer("Reassign them");
  };
  await reassigns();
  await screen.findByText(
    /^1,000 of 2,300 patients have another primary provider, and then it stopped\. Press Reassign again/,
  );
  expect(sent()).toEqual([1000, 1000]);
  stopsAt = 0;
  await reassigns();
  await screen.findByText("2,300 patients have another primary provider.");
  expect(sent().slice(2)).toEqual([1000, 1000, 300]);
});

test("a new one takes the place of the first that is marked", async () => {
  const { last } = openAt("/lists/providers", { has });
  await screen.findByRole("table", { name: "Providers" });
  fireEvent.click(screen.getByLabelText("Select HYG1"));
  press("Add");
  await screen.findByRole("heading", { name: "Add Provider" });
  press("Save");
  await screen.findByText("Abbreviation not allowed to be blank.");
  type(/^Abbreviation/, "NEW");
  press("Save");
  await waitFor(() => expect(last("POST /api/v1/providers/Save")?.body).toMatchObject({ InsertBeforeProvNum: 3 }));
  press("More for providers");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Create Users" }));
  fireEvent.click(await screen.findByLabelText("Front Desk"));
  press("Save");
  await screen.findByText(/^New users: MusterR\./);
});
