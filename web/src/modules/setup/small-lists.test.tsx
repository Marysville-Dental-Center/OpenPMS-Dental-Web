// SPDX-License-Identifier: AGPL-3.0-or-later
// Contacts, employees, employers, pharmacies and places: what they can't be saved with, and the pages against the made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import type { ListRows } from "../../app/lists";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import {
  clinicsTo,
  countText,
  countyFault,
  deletedText,
  type Employee,
  everyone,
  has,
  inOrder,
  isPhone,
  showsEmployee,
  townsOf,
} from "./lists/rules";
import { openAt } from "./testing";

giveSizes();

test("finding by words and by the digits of a phone number", () => {
  const words = ["Trial Plumbing", "(555)555-0162"];
  expect([has(words, "plumb trial"), has(words, "5550162"), has(words, "555-0162"), has(words, "pipe")]).toEqual([
    true,
    true,
    true,
    false,
  ]);
  expect([countText(1, "pharmacy"), countText(2, "pharmacy"), countText(0, "employer")]).toEqual([
    "1 pharmacy",
    "2 pharmacies",
    "0 employers",
  ]);
  expect(inOrder(["b 10", "B 2", "a"], (one) => [one])).toEqual(["a", "B 2", "b 10"]);
  expect([isPhone("1 (555) 555-0101"), isPhone("555-0101")]).toEqual([true, false]);
});

test("which employees show, and what became of those that nothing uses", () => {
  const one = { EmployeeNum: 1, FName: "Sam", LName: "", IsHidden: false, IsFurloughed: false, IsWorkingHome: false };
  const shows = (more: object, sieve = {}) => showsEmployee({ ...one, ...more } as Employee, { ...everyone, ...sieve });
  expect([shows({}), shows({ IsHidden: true }), shows({ IsHidden: true }, { Hidden: true })]).toEqual([
    true,
    false,
    true,
  ]);
  expect(shows({ IsFurloughed: true }, { Furloughed: false })).toBe(false);
  expect(shows({}, { "Non-Furloughed": false })).toBe(false);
  expect(shows({ IsWorkingHome: true }, { "Working From Home": false })).toBe(false);
  const text = deletedText({ EmployeeNums: [2], Kept: [{ EmployeeNum: 1, Reason: "User" }] }, [one as Employee]);
  expect(text).toBe("1 employee deleted. Kept, as they are in use: Sam (a user).");
});

test("clinics that one may not see stay with the pharmacy", () => {
  const now = [
    { PharmClinicNum: 1, PharmacyNum: 9, ClinicNum: 1 },
    { PharmClinicNum: 2, PharmacyNum: 9, ClinicNum: 2 },
  ];
  expect(clinicsTo(now, new Set([3]), (clinic) => clinic !== 2)).toEqual([
    { PharmClinicNum: 2, ClinicNum: 2 },
    { ClinicNum: 3 },
  ]);
  expect(clinicsTo(now, new Set([1]), () => true)).toEqual([{ PharmClinicNum: 1, ClinicNum: 1 }]);
});

test("a county has a name of its own; a zip code brings its town only where none is", () => {
  const counties = [{ CountyNum: 1, CountyName: "Example" }] as ListRows["Counties"][];
  expect(countyFault(" ", 0, counties)).toMatch(/enter/);
  expect(countyFault("example", 0, counties)).toMatch(/already exists/);
  expect(countyFault("example", 1, counties)).toBeNull();
  const zips = [{ ZipCodeNum: 1, ZipCodeDigits: "00001" }] as ListRows["ZipCodes"][];
  expect(townsOf({ Zip: "00001", City: "", State: "" }, zips)).toHaveLength(1);
  expect(townsOf({ Zip: "00009", City: "", State: "" }, zips)).toEqual([]);
  expect(townsOf({ Zip: "00001", City: "Town", State: "" }, zips)).toBeNull();
  expect(townsOf({ Zip: "0000", City: "", State: "" }, zips)).toBeNull();
});

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

test("a contact is found, changed and deleted", async () => {
  const { last } = openAt("/lists/contacts");
  await screen.findByRole("button", { name: "Trial Plumbing" });
  expect(screen.getByRole("columnheader", { name: "Repairs" })).toBeTruthy();
  await expectNoAxeFaults();
  type("Find", "5550180");
  expect(screen.queryByText("Trial Plumbing")).toBeNull();
  press("Demo Supply");
  await screen.findByLabelText(/^Last Name/);
  type(/^Last Name/, "");
  press("Save");
  await screen.findByText("Last Name cannot be blank.");
  type(/^Last Name/, "d");
  expect(screen.getByLabelText<HTMLInputElement>(/^Last Name/).value).toBe("D");
  press("Save");
  await waitFor(() => expect(last("PUT /api/v1/contacts/{}")?.body).toEqual({ LName: "D" }));
  fireEvent.click(await screen.findByRole("button", { name: "D" }));
  fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(last("DELETE /api/v1/contacts/{}")?.ifMatch).toBeTruthy());
  await screen.findByText("Nothing was found.");
});

test("employees: a new one, and deleting what nothing uses", async () => {
  const { last } = openAt("/lists/employees");
  await screen.findByRole("button", { name: "Specimen" });
  expect(screen.queryByRole("button", { name: "Model" })).toBeNull();
  await expectNoAxeFaults();
  press("Add");
  await screen.findByLabelText("Last Name");
  press("Save");
  await screen.findByText("Must include either first name or last name");
  type("First Name", " Toni ");
  fireEvent.change(screen.getByLabelText("Reports to"), { target: { value: "1" } });
  press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/employees")?.body).toMatchObject({ FName: "Toni", ReportsTo: 4401, PhoneExt: 0 }),
  );
  await screen.findByText("Toni");
  press("More for employees");
  fireEvent.click(await screen.findByRole("menuitem", { name: /Delete all/ }));
  const question = within(await screen.findByRole("dialog"));
  question.getByText(/without clock events, time adjustments and a user are deleted.*their schedules are deleted too/);
  fireEvent.click(question.getByRole("button", { name: "Delete all" }));
  await screen.findByText(/Kept, as they are in use: Alex Specimen \(a user\)/);
});

test("employees need the permission Setup to be seen", async () => {
  openAt("/lists/employees", { has: [] });
  await screen.findByText(/Not shown to you/);
  expect(screen.queryByText("Specimen")).toBeNull();
});

test("employers are renamed in the list and combined into the one that is chosen", async () => {
  const { last } = openAt("/lists/employers");
  fireEvent.click(await screen.findByRole("button", { name: /Trial Hotel\. Change it/ }));
  const field = screen.getByLabelText("Name of Trial Hotel");
  fireEvent.change(field, { target: { value: "Trial Inn" } });
  fireEvent.keyDown(field, { key: "Enter" });
  await waitFor(() => expect(last("PUT /api/v1/employers/{}")?.body).toEqual({ EmpName: "Trial Inn" }));
  fireEvent.click(screen.getByLabelText("Select Mock Bros."));
  fireEvent.click(screen.getByLabelText("Select Mock Brothers"));
  await expectNoAxeFaults();
  press("Combine");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Mock Brothers" }));
  await waitFor(() => expect(last("POST /api/v1/employers/Combine")?.body).toEqual({ EmployerNums: [4502, 4503] }));
});

test("a pharmacy with its clinics", async () => {
  const Clinics = [
    { ClinicNum: 1, Abbr: "Main", IsHidden: false },
    { ClinicNum: 2, Abbr: "North", IsHidden: false },
  ];
  const { last } = openAt("/lists/pharmacies", {
    lists: { Clinics, Prefs: [{ PrefName: "EasyNoClinics", ValueString: "0" }] },
    clinics: { Enabled: true, IsRestricted: true, ClinicNums: [2] },
  });
  fireEvent.click(await screen.findByRole("button", { name: "Example Pharmacy" }));
  await expectNoAxeFaults();
  type(/^Fax/, "555-0102");
  press("Save");
  await screen.findByText("Fax number must be in a 10-digit format.");
  type(/^Fax/, "");
  press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/pharmacies/Save")?.body).toEqual({
      PharmacyNum: 4601,
      Fax: "",
      Clinics: [{ PharmClinicNum: 4651, ClinicNum: 1 }],
    }),
  );
});

test("a zip code that the list doesn't have is added from the site, and one of it is changed there", async () => {
  const { last } = openAt("/lists/places?view=sites");
  fireEvent.click(await screen.findByRole("button", { name: "Bus 1" }));
  await screen.findByLabelText("Zip");
  type("Zip", "00777");
  press("Add Zip Code");
  const added = await screen.findByRole("complementary", { name: "Add Zip Code" });
  expect(within(added).getByLabelText<HTMLInputElement>(/^Zip Code/).value).toBe("00777");
  fireEvent.click(within(added).getByRole("button", { name: "Save" }));
  await within(added).findByText("City, State, or Zip cannot be left blank.");
  fireEvent.change(within(added).getByLabelText(/^City/), { target: { value: "Newtown" } });
  fireEvent.change(within(added).getByLabelText(/^ST/), { target: { value: "EX" } });
  fireEvent.click(within(added).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(last("POST /api/v1/zipcodes")?.body).toMatchObject({ ZipCodeDigits: "00777" }));
  const site = await screen.findByRole("complementary", { name: /Edit Site/i });
  expect(within(site).getByLabelText<HTMLInputElement>("City").value).toBe("Newtown");
  const edit = async () => {
    fireEvent.click(within(site).getByRole("button", { name: "Choose Zip" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Edit Zip" }));
  };
  type("Zip", "");
  await edit();
  await screen.findByText("Please enter a zipcode first.");
  type("Zip", "00001");
  await edit();
  const changed = await screen.findByRole("complementary", { name: "Edit Zip Code" });
  expect(within(changed).getByLabelText<HTMLInputElement>(/^City/).value).toBe("Exampletown");
});

test("in Canada they are postal codes of provinces", async () => {
  openAt("/lists/places?view=zip-codes", {
    lists: { Prefs: [{ PrefName: "LanguageAndRegion", ValueString: "en-CA" }] },
  });
  fireEvent.click(await screen.findByRole("button", { name: /^00001/ }));
  const code = within(await screen.findByRole("complementary"));
  expect(code.getByRole("textbox", { name: /^Postal Code/ })).toBeTruthy();
  expect(code.getByRole("textbox", { name: /^Province/ })).toBeTruthy();
  expect(screen.getByRole("columnheader", { name: "Prov" })).toBeTruthy();
});

test("places: all four, one alone, and the town of a zip code", async () => {
  const { last } = openAt("/lists/places");
  await screen.findByRole("button", { name: "Example County" });
  await screen.findByRole("button", { name: "Example State" });
  await expectNoAxeFaults();
  fireEvent.click(await screen.findByRole("button", { name: "Bus 1" }));
  await screen.findByLabelText("Zip");
  type("Zip", "00001");
  fireEvent.blur(screen.getByLabelText("Zip"));
  await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>("City").value).toBe("Exampletown"));
  press("Save");
  await waitFor(() =>
    expect(last("PUT /api/v1/sites/{}")?.body).toEqual({ City: "Exampletown", State: "EX", Zip: "00001" }),
  );
  openAt("/lists/places?view=states", {
    lists: { Prefs: [{ PrefName: "EnforceMedicaidIDLength", ValueString: "1" }] },
  });
  await screen.findByRole("columnheader", { name: "Medicaid ID Length" });
  expect(screen.queryByText("Example County")).toBeNull();
});
