// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit patient and Add family as a person meets them: typing, saving, what is asked on the way, and somebody new who is given up again.

import { QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { newMemory } from "../../../app/data";
import { Frame } from "../../../app/Frame";
import { NoticeProvider } from "../../../app/notice";
import { SidePanelProvider } from "../../../app/panel";
import { AskProvider } from "../../../ui/Dialog";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import "../pages/add-family";
import "../pages/family";
import "../pages/patient-edit";
import "../panels/patient-edit";
import { familyOf, person, rowsOf } from "../testing";
import { AddFamily } from "./AddFamily";
import { editLists, windowOf } from "./testing";

giveSizes();
vi.setConfig({ testTimeout: 20_000 });

const given = {
  prefs: { PriProvDefaultToSelectProv: "0", EasyNoClinics: "1", EasyHidePublicHealth: "1", EasyHideHospitals: "1" },
  Defs: [
    { DefNum: 40, Category: "BillingTypes", ItemName: "Standard", ItemOrder: 0 },
    { DefNum: 41, Category: "BillingTypes", ItemName: "Example", ItemOrder: 1 },
  ],
  Providers: [{ ProvNum: 3, Abbr: "EXAM", LName: "Example", FName: "", ItemOrder: 0 }],
  RequiredFields: [{ RequiredFieldNum: 1, FieldType: "PatientInfo", FieldName: "WirelessPhone" }],
  ZipCodes: [
    { ZipCodeNum: 1, ZipCodeDigits: "97000", City: "Sampletown", State: "OR", IsFrequent: true },
    { ZipCodeNum: 2, ZipCodeDigits: "97002", City: "Demo Falls", State: "OR" },
    { ZipCodeNum: 3, ZipCodeDigits: "97002", City: "Muster Creek", State: "OR" },
    { ZipCodeNum: 5, ZipCodeDigits: "97003", City: "", State: "OR" },
    { ZipCodeNum: 6, ZipCodeDigits: "97003", City: "Demo Falls", State: "" },
  ],
  Carriers: [{ CarrierNum: 7, CarrierName: "Sample Insurance", Phone: "(503)555-0119" }],
} as const;
let rows: ReturnType<typeof rowsOf>;
let granted: string[];
let own: Schemas["AuthMe"]["Clinics"];
let window912: Schemas["PatientEditWindow"];
let etag: string;
let asked: { name: string; body?: Record<string, unknown>; headers: Headers }[] = [];
type Say = (status: number, body?: unknown) => Response;
/** What a request answers, before all the usual. */
let others: Record<string, (say: Say) => Response>;

const members = [person(912, "Anna", { Birthdate: "1980-05-02" }), person(913, "Ben")];
const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Front Desk" },
  EndsAt: "2027-03-10T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};

async function serve(address: string, { method = "GET", body, headers: sent }: RequestInit & { body?: string }) {
  const url = new URL(address, "http://x");
  const name = `${method} ${url.pathname.replace("/api/v1", "")}`;
  asked.push({ name, headers: new Headers(sent), ...(body && { body: JSON.parse(body) }) });
  const say: Say = (status, answer) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ETag: etag },
    });
  const other = others[name];
  if (other) return other(say);
  if (name === "GET /app/session") return say(200, session);
  if (name === "GET /capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (name === "GET /auth/me")
    return say(200, { Permissions: granted.map((PermType) => ({ PermType })), Clinics: own, Device: null });
  if (name === "GET /referencedata")
    return say(200, {
      Items: (url.searchParams.get("Lists") ?? "")
        .split(",")
        .map((Name) => ({ Name, Version: "1", Rows: rows[Name as keyof typeof rows] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  if (name === "GET /patplans/Summary") return say(200, { PatNum: 912, Items: [] });
  if (name === "GET /payortypes" || name.startsWith("GET /popups")) return say(200, { Items: [] });
  if (name === "POST /patients/Search") return say(200, { Items: [], HasMore: false });
  const shown = /familymodules\/(\d+)$/.exec(name)?.[1];
  if (shown) return say(200, familyOf({ PatNum: Number(shown) }, [...members, person(1300, "Kim")]));
  if (/^GET \/patients\/\d+\/Edit$/.test(name)) return say(200, window912);
  if (/^POST \/patients\/\d+\/Save$/.test(name)) return say(200, window912);
  if (name === "POST /patients/Start") return say(200, { PatNum: 1300 });
  return say(204);
}

let stream: Stream;
class Stream extends EventTarget {
  constructor() {
    super();
    stream = this;
  }
  close() {}
  say(event: object) {
    this.dispatchEvent(new MessageEvent("change", { data: JSON.stringify(event) }));
  }
}

beforeEach(() => {
  asked = [];
  others = {};
  rows = rowsOf(given);
  own = { Enabled: false, IsRestricted: false, ClinicNums: [], DefaultClinicNum: null };
  granted = ["FamilyModule", "PatientEdit", "PatientBillingEdit", "PatPriProvEdit", "PatientSSNView", "PatientDOBView"];
  window912 = windowOf({}, { WirelessPhone: "(503)555-0101", SSN: "xxxxx0001" });
  etag = '"1"';
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
  setSession(null);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const sent = (name: string) => asked.filter((one) => one.name === name);
const open = (address: string) => {
  window.history.replaceState(null, "", address);
  render(<Frame />);
};
const field = (label: RegExp | string, at = 0) => screen.getAllByLabelText(label)[at] as HTMLInputElement;
const type = (label: RegExp | string, value: string, at = 0) =>
  fireEvent.change(field(label, at), { target: { value } });
const press = (name: RegExp | string) => fireEvent.click(screen.getByRole("button", { name }));
/** Right after a dialog has closed: the page behind it is hidden for assistive tools a moment longer. */
const pressBehind = async (name: string) => fireEvent.click(await screen.findByRole("button", { name }));
const pressIn = (dialog: HTMLElement, name: string) => fireEvent.click(within(dialog).getByRole("button", { name }));
const formIsThere = () => screen.findByRole("navigation", { name: "Sections" });
/** From the button on the page of the family. */
async function edit() {
  open("/patients/912/family");
  fireEvent.click(await screen.findByRole("button", { name: "Edit patient" }));
  await formIsThere();
}
const problem = (status: number, code: string, more = {}) => ({ title: "No", status, code, ...more });

test("one edits the patient beside the family: only what was changed is sent, with the version that was read", async () => {
  await edit();
  await expectNoAxeFaults();
  type(/^Preferred Name/, "annie");
  type(/^Work Phone/, "5035550161");
  fireEvent.keyDown(document.body, { key: "s", ctrlKey: true });
  await waitFor(() => expect(screen.queryByRole("navigation", { name: "Sections" })).toBeNull());
  const [save, ...more] = sent("POST /patients/912/Save");
  expect(more).toEqual([]);
  expect(save?.body).toEqual({
    Patient: { Preferred: "annie", WkPhone: "(503)555-0161" },
    SameForFamily: {},
  });
  expect(save?.headers.get("If-Match")).toBe('"1"');
  expect(save?.headers.get("Openpms-Screen")).toMatch(/^getFamilyModule\?PatNum=912&/);
  expect(window.location.pathname).toBe("/patients/912/family");
});

test("what is required and missing is asked about; who goes back sees which field it is, and is in it", async () => {
  await edit();
  expect(field(/^Wireless Phone/).getAttribute("aria-required")).toBe("true");
  type(/^Wireless Phone/, "");
  expect(screen.queryByText("Text box cannot be blank.")).toBeNull();
  press("Save");
  pressIn(await screen.findByRole("dialog"), "Cancel");
  expect(await screen.findByText("Text box cannot be blank.")).toBeTruthy();
  await waitFor(() => expect(document.activeElement).toBe(field(/^Wireless Phone/)));
  expect(sent("POST /patients/912/Save")).toEqual([]);
  await pressBehind("Save");
  pressIn(await screen.findByRole("dialog"), "OK");
  await waitFor(() => expect(sent("POST /patients/912/Save")).toHaveLength(1));
  expect(sent("POST /patients/912/Save")[0]?.body).toMatchObject({ SavedWithRequiredFieldsMissing: true });
});

test("number, age, what is required, and the states that begin as typed", async () => {
  rows = rowsOf({
    ...given,
    StateAbbrs: [
      { StateAbbrNum: 1, Abbr: "OH" },
      { StateAbbrNum: 2, Abbr: "OR" },
    ],
  } as never);
  await edit();
  expect(screen.getByText("Patient Number 912")).toBeTruthy();
  expect(field("Birthdate").getAttribute("aria-describedby")).toBeTruthy();
  expect(screen.getByText(/^Age \d+$/)).toBeTruthy();
  expect(screen.getByText("* Indicates Required Field")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Address and phone" }).textContent).toBe("Address and phone*");
  type(/^ST/, "o");
  press("OH");
  expect(field(/^ST/).value).toBe("OH");
});

test("the whole list of races is for who has no EHR, and says so when the codes aren't there", async () => {
  const prefs = { ...given.prefs, EasyHidePublicHealth: "0" };
  rows = rowsOf({ ...given, prefs });
  others["GET /cdcrecs"] = (say) => say(200, { Items: [], Next: null });
  await edit();
  expect(
    await screen.findByText("CDCREC race and ethnicity codes have not been loaded into the database."),
  ).toBeTruthy();
  cleanup();
  asked = [];
  rows = rowsOf({ ...given, prefs: { ...prefs, ShowFeatureEhr: "1" } });
  await edit();
  expect(sent("GET /cdcrecs")).toEqual([]);
});

test("a race stands with its code and its branch, and several e-mail addresses with what is left", async () => {
  rows = rowsOf({ ...given, prefs: { ...given.prefs, EasyHidePublicHealth: "0" } });
  const codes = [
    ["1002-5", "R1", "First Branch"],
    ["1004-1", "R1.01", "Second Branch"],
    ["1006-6", "R1.01.001", "Leaf"],
    ["2135-2", "E1", "Example Ethnicity"],
  ].map(([CdcrecCode, HeirarchicalCode, Description]) => ({ CdcrecCode, HeirarchicalCode, Description }));
  others["GET /cdcrecs"] = (say) => say(200, { Items: codes, Next: null });
  await edit();
  fireEvent.click(field("Race"));
  expect((await screen.findByRole("option", { name: /^Leaf/ })).textContent).toContain(
    "1006-6, Second Branch, First Branch",
  );
  type("E-mail Addresses", "a@example.com,b@example.com");
  expect(screen.getByText("Several with a comma between them. Characters remaining: 73")).toBeTruthy();
});

test("a fault is said at the top and at its field, and nobody leaves what isn't saved without being asked", async () => {
  await edit();
  type(/^Last Name/, "");
  press("Save");
  expect((await screen.findByRole("alert")).textContent).toContain("Last Name must be entered.");
  await waitFor(() => expect(document.activeElement).toBe(field(/^Last Name/)));
  press("Cancel");
  pressIn(await screen.findByRole("dialog"), "Stay");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(field(/^Last Name/).value).toBe("");
  await pressBehind("Cancel");
  pressIn(await screen.findByRole("dialog"), "Leave without saving");
  await waitFor(() => expect(screen.queryByRole("navigation", { name: "Sections" })).toBeNull());
});

test("a colleague has saved meanwhile: what was typed stays, and it says what both have changed", async () => {
  await edit();
  type(/^City/, "Exampleville");
  type(/^Preferred Name/, "Annie");
  others["POST /patients/912/Save"] = (say) => say(412, problem(412, "precondition_failed"));
  window912 = windowOf({}, { WirelessPhone: "(503)555-0101", SSN: "xxxxx0001", City: "Sampletown", Title: "Dr." });
  etag = '"2"';
  press("Save");
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("Both of you changed: City.");
  expect(field(/^City/).value).toBe("Exampleville");
  expect(field(/^Preferred Name/).value).toBe("Annie");
  expect(field(/^Title/).value).toBe("Dr.");
  others = {};
  press("Save");
  await waitFor(() => expect(sent("POST /patients/912/Save")).toHaveLength(2));
  const [, again] = sent("POST /patients/912/Save");
  expect(again?.headers.get("If-Match")).toBe('"2"');
  expect(again?.body).toMatchObject({ Patient: { City: "Exampleville", Preferred: "Annie" } });
});

test("View shows the number once somebody asks, and what was only looked at isn't sent", async () => {
  others["POST /patients/912/ShowField"] = (say) => say(200, { SSN: "900000001" });
  await edit();
  expect(field("SS#").readOnly).toBe(true);
  // The card of the family beside it has one of its own.
  fireEvent.click(screen.getByRole("button", { name: "View the number" }));
  await waitFor(() => expect(field("SS#").value).toBe("900-00-0001"));
  expect(sent("POST /patients/912/ShowField")[0]?.body).toEqual({ Field: "SSN", Place: "PatientEdit" });
  expect(field("SS#").readOnly).toBe(false);
  press("Save");
  await waitFor(() => expect(sent("POST /patients/912/Save")).toHaveLength(1));
  expect(sent("POST /patients/912/Save")[0]?.body).toEqual({ SameForFamily: {} });
});

test("a zip code brings its town; of several one chooses, and a new one can be added to the list", async () => {
  others["POST /zipcodes"] = (say) => say(201, { ZipCodeNum: 4 });
  await edit();
  type(/^City/, "");
  type(/^ST/, "");
  type("Zip", "97002");
  fireEvent.blur(field("Zip"));
  pressIn(await screen.findByRole("dialog"), "97002 Muster Creek, OR");
  await waitFor(() => expect(field(/^City/).value).toBe("Muster Creek"));
  type(/^City/, "");
  type(/^ST/, "");
  // Old rows without a city or a state say what they have.
  type(/^City/, "");
  type(/^ST/, "");
  type("Zip", "97003");
  fireEvent.blur(field("Zip"));
  pressIn(await screen.findByRole("dialog"), "97003 OR");
  await waitFor(() => expect(field(/^ST/).value).toBe("OR"));
  type(/^ST/, "");
  type("Zip", "97009");
  fireEvent.blur(field("Zip"));
  fireEvent.click(await screen.findByLabelText("Used Frequently"));
  press("Add to the list");
  expect(await screen.findByText("City,State, or Zip Cannot be left blank")).toBeTruthy();
  expect(sent("POST /zipcodes")).toEqual([]);
  type(/^City/, "Modelton");
  type(/^ST/, "or");
  press("Add to the list");
  await waitFor(() =>
    expect(sent("POST /zipcodes")[0]?.body).toEqual({
      ZipCodeDigits: "97009",
      City: "Modelton",
      State: "OR",
      IsFrequent: true,
    }),
  );
  await waitFor(() => expect(screen.queryByLabelText("Used Frequently")).toBeNull());
});

test("Edit Zip changes and deletes the towns of a code, each as it was read for it", async () => {
  const towns: Record<string, object> = {
    "2": { ZipCodeNum: 2, ZipCodeDigits: "97002", City: "Demo Falls", State: "OR", IsFrequent: false },
    // A colleague has changed it since the list was read: the question is about what is stored now.
    "3": { ZipCodeNum: 3, ZipCodeDigits: "97002", City: "Muster Brook", State: "OR", IsFrequent: false },
  };
  for (const key of ["2", "3"]) {
    others[`GET /zipcodes/${key}`] = (say) => {
      etag = `"z${key}"`;
      return say(200, towns[key]);
    };
  }
  others["PUT /zipcodes/2"] = (say) => say(200, {});
  others["DELETE /zipcodes/3"] = (say) => say(204);
  await edit();
  type(/^City/, "Typed Town");
  type("Zip", "");
  press("Choose Zip");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Edit Zip" }));
  expect((await screen.findAllByText("Please enter a zipcode first."))[0]).toBeTruthy();
  type("Zip", "97002");
  press("Choose Zip");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Edit Zip" }));
  const list = await screen.findByRole("region", { name: "Zip code 97002 in the list" });
  await expectNoAxeFaults();
  pressIn(list, "Edit Demo Falls, OR");
  const form = await within(list).findByRole("region", { name: "Edit Zip Code" });
  fireEvent.change(within(form).getByLabelText("City"), { target: { value: "" } });
  pressIn(form, "Save zip code");
  expect(within(form).getByText("City,State, or Zip Cannot be left blank")).toBeTruthy();
  fireEvent.change(within(form).getByLabelText("City"), { target: { value: "Demo Hills" } });
  pressIn(form, "Save zip code");
  await waitFor(() => expect(sent("PUT /zipcodes/2")[0]?.body).toEqual({ City: "Demo Hills" }));
  expect(sent("PUT /zipcodes/2")[0]?.headers.get("If-Match")).toBe('"z2"');
  await waitFor(() => expect(within(list).queryByRole("region", { name: "Edit Zip Code" })).toBeNull());

  pressIn(list, "Delete Muster Creek, OR");
  const question = await screen.findByRole("dialog");
  expect(question.textContent).toContain("97002 Muster Brook, OR goes from the list");
  expect(sent("DELETE /zipcodes/3")).toEqual([]);
  pressIn(question, "Delete");
  await waitFor(() => expect(sent("DELETE /zipcodes/3")).toHaveLength(1));
  expect(sent("DELETE /zipcodes/3")[0]?.headers.get("If-Match")).toBe('"z3"');

  // What was typed for the patient is still there, until one takes a town of the list.
  expect(field(/^City/).value).toBe("Typed Town");
  fireEvent.click(await within(list).findByRole("button", { name: "Use Demo Falls, OR" }));
  expect(field(/^City/).value).toBe("Demo Falls");
  expect(screen.queryByRole("region", { name: "Zip code 97002 in the list" })).toBeNull();
});

test("a site is added from the form by who may change the setup, and the patient has it then", async () => {
  const withSites = { ...given, prefs: { ...given.prefs, EasyHidePublicHealth: "0", ShowFeatureEhr: "1" } };
  const old = { SiteNum: 1, Description: "Sample School", PlaceService: "School" };
  const made = { SiteNum: 2, Description: "Demo School", PlaceService: "School" };
  rows = rowsOf({ ...withSites, Sites: [old] } as never);
  others["POST /sites"] = (say) => {
    rows = rowsOf({ ...withSites, Sites: [old, made] } as never);
    return say(201, made);
  };
  await edit();
  expect(screen.getByRole("button", { name: "Add a site" }).getAttribute("aria-disabled")).toBe("true");
  cleanup();
  granted = [...granted, "Setup"];
  await edit();
  press("Add a site");
  const form = screen.getByRole("region", { name: "Add a site" });
  const put = (label: string, value: string) =>
    fireEvent.change(within(form).getByLabelText(label), { target: { value } });
  pressIn(form, "Add site");
  expect(within(form).getByText("Description cannot be blank.")).toBeTruthy();
  put("Description", "sample school");
  pressIn(form, "Add site");
  expect(within(form).getByText("The list has a site of this name already.")).toBeTruthy();
  put("Description", "Demo School");
  put("Place of Service", (within(form).getByRole("option", { name: "School" }) as HTMLOptionElement).value);
  put("Zip", "97000");
  fireEvent.blur(within(form).getByLabelText("Zip"));
  await expectNoAxeFaults();
  pressIn(form, "Add site");
  await waitFor(() => expect(sent("POST /sites")).toHaveLength(1));
  expect(sent("POST /sites")[0]?.body).toMatchObject({
    Description: "Demo School",
    PlaceService: "School",
    ProvNum: null,
    Zip: "97000",
    City: "Sampletown",
    State: "OR",
  });
  await waitFor(() => expect(screen.queryByRole("region", { name: "Add a site" })).toBeNull());
  press("Save");
  await waitFor(() => expect(sent("POST /patients/912/Save")[0]?.body?.Patient).toEqual({ SiteNum: 2 }));
});

test("family relationships are changed in place, and one that isn't finished isn't saved", async () => {
  await edit();
  const own = screen.getByRole("region", { name: "Family relationships" });
  fireEvent.click(within(own).getByRole("button", { name: "Add" }));
  press("Save");
  expect((await screen.findAllByText("Please select a family member."))[0]).toBeTruthy();
  expect(sent("POST /patients/912/Save")).toEqual([]);
  fireEvent.click(within(own).getByLabelText("Family member"));
  fireEvent.click(await screen.findByRole("option", { name: /Ben/ }));
  const choice = within(own).getByRole("option", { name: "Child" }) as HTMLOptionElement;
  fireEvent.change(within(own).getByLabelText("Relationship"), { target: { value: choice.value } });
  press("Save");
  await waitFor(() => expect(sent("POST /patients/912/Save")).toHaveLength(1));
  expect(sent("POST /patients/912/Save")[0]?.body?.Guardians).toEqual([
    { PatNumChild: 912, PatNumGuardian: 913, Relationship: "Child", IsGuardian: false },
  ]);
});

test("Family relationships in a member's menu opens Edit patient at that section", async () => {
  open("/patients/912/family");
  fireEvent.click(await screen.findByRole("button", { name: "More for Anna Sample" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /Family relationships/ }));
  const to = await screen.findByRole("button", { name: "Relationships" });
  await waitFor(() => expect(to.getAttribute("aria-current")).toBe("true"));
});

test("a new member is started once, saved as new, and is the selected patient then", async () => {
  window912 = windowOf({}, { PatNum: 1300, PatStatus: "Deleted", FName: "", WirelessPhone: "(503)555-0101" });
  open("/patients/912/family");
  const family = await screen.findByRole("region", { name: "Family members" });
  fireEvent.click(within(family).getByRole("button", { name: "Add" }));
  await formIsThere();
  expect(sent("POST /patients/Start").map((one) => one.body)).toEqual([{ From: "FamilyModule", JoinPatNum: 912 }]);
  type(/^First Name/, "kim");
  press("Save");
  await waitFor(() => expect(window.location.pathname).toBe("/patients/1300/family"));
  expect(sent("POST /patients/1300/Save")[0]?.body).toMatchObject({
    IsNew: true,
    Patient: { FName: "kim" },
  });
  expect(await screen.findByText("The new patient was saved.")).toBeTruthy();
  await act(() => new Promise((done) => setTimeout(done, 50)));
  expect(sent("POST /patients/1300/CancelNew")).toEqual([]);
  expect(window.location.href + document.title).not.toMatch(/kim|sample/i);
});

test("a new member whom nobody saves is given up, once", async () => {
  window912 = windowOf({}, { PatNum: 1300, PatStatus: "Deleted", FName: "" });
  open("/patients/912/family");
  const family = await screen.findByRole("region", { name: "Family members" });
  fireEvent.click(within(family).getByRole("button", { name: "Add" }));
  await formIsThere();
  press("Cancel");
  await waitFor(() => expect(sent("POST /patients/1300/CancelNew")).toHaveLength(1));
  await act(() => new Promise((done) => setTimeout(done, 50)));
  expect(sent("POST /patients/1300/CancelNew")).toHaveLength(1);
  expect(window.location.pathname).toBe("/patients/912/family");
});

test("as a page it does the same, and Cancel leads to the family", async () => {
  open("/patients/912/edit");
  await formIsThere();
  expect(screen.getByRole("heading", { level: 1, name: "Edit patient" })).toBeTruthy();
  await expectNoAxeFaults();
  type(/^City/, "Exampleville");
  press("Cancel");
  // Asked once, not once more by the frame.
  pressIn(await screen.findByRole("dialog"), "Leave without saving");
  await waitFor(() => expect(window.location.pathname).toBe("/patients/912/family"));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(sent("POST /patients/912/Save")).toEqual([]);
});

test("after a save the page leads to the family without a question", async () => {
  open("/patients/912/edit");
  await formIsThere();
  type(/^City/, "Exampleville");
  press("Save");
  await waitFor(() => expect(window.location.pathname).toBe("/patients/912/family"));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(sent("POST /patients/912/Save")).toHaveLength(1);
});

test("without a billing type that isn't hidden nobody is edited or started", async () => {
  rows = rowsOf({ ...given, Defs: [] });
  open("/patients/912/family");
  const family = await screen.findByRole("region", { name: "Family members" });
  fireEvent.click(within(family).getByRole("button", { name: "Add" }));
  expect(await screen.findByText(/All billing types have been hidden/)).toBeTruthy();
  expect(sent("POST /patients/Start")).toEqual([]);
});

// ---- Add family: by its component, as the frame has its address later ----

const saved = vi.fn();
function openAddFamily() {
  const lists = editLists({ ...given, prefs: given.prefs } as never);
  const root = createRootRoute({
    component: () => (
      <SidePanelProvider>
        <NoticeProvider>
          <main>
            <AddFamily
              lists={lists}
              worksIn={0}
              carriers={given.Carriers as never}
              onCancel={() => {}}
              onSaved={saved}
            />
          </main>
        </NoticeProvider>
      </SidePanelProvider>
    ),
  });
  render(
    <QueryClientProvider client={newMemory()}>
      <AskProvider>
        <RouterProvider router={createRouter({ routeTree: root })} />
      </AskProvider>
    </QueryClientProvider>,
  );
  return screen.findByRole("group", { name: "Guarantor" });
}

test("a family of two with its insurance is added in one save each, and its guarantor is told", async () => {
  granted.push("InsPlanEdit");
  saved.mockClear();
  others["POST /patients/AddFamily"] = (say) =>
    say(200, { Guarantor: 1301, Members: [{ PatNum: 1301 }, { PatNum: 1302 }] });
  others["POST /patplans/Cover"] = (say) => say(200, {});
  await openAddFamily();
  await expectNoAxeFaults();
  type(/^Last Name/, "test");
  type(/^First Name/, "Kim");
  type(/^First Name/, "Lou", 1);
  // The name of the first line goes along, and so does the telephone number.
  expect(field(/^Last Name/, 1).value).toBe("test");
  type(/^Wireless Phone/, "5035550171");
  expect(field(/^Wireless Phone/, 1).value).toBe("(503)555-0171");
  type("Subscriber ID", "SI-006120");
  type("Carrier", "sam");
  press(/^Sample Insurance, /);
  expect(field("Phone").value).toBe("(503)555-0119");
  press("Save");
  expect((await screen.findByRole("alert")).textContent).toContain("Subscriber, Subscriber ID, and Carrier are all");
  expect(sent("POST /patients/AddFamily")).toEqual([]);
  fireEvent.click(screen.getByLabelText("Subscriber"));
  fireEvent.click(await screen.findByRole("option", { name: "Kim test" }));
  fireEvent.click(screen.getByLabelText("For"));
  fireEvent.click(await screen.findByRole("button", { name: "All 2" }));
  await expectNoAxeFaults();
  press("Save");
  await waitFor(() => expect(saved).toHaveBeenCalledWith(1301, false));
  expect(await screen.findByText("The family was added.")).toBeTruthy();
  expect(sent("POST /patients/AddFamily")[0]?.body).toMatchObject({
    Members: [
      { LName: "test", FName: "Kim", Position: "Married" },
      { LName: "test", FName: "Lou" },
    ],
  });
  expect(sent("POST /patplans/Cover")[0]?.body).toMatchObject({
    Subscriber: 1301,
    SubscriberID: "SI-006120",
    NewPlan: { CarrierNum: 7 },
    Patients: [
      { PatNum: 1301, Relationship: "Self" },
      { PatNum: 1302, Relationship: "Spouse" },
    ],
  });
});

test("the age stands below the birth date, and the guarantor's insurance is everybody's who has a name", async () => {
  await typeTwo();
  type(/^Birthdate/, "01/02/2000");
  fireEvent.blur(field(/^Birthdate/));
  await screen.findByText(/^Age \d+$/);
  fireEvent.click(screen.getByLabelText("For"));
  fireEvent.click(await screen.findByRole("option", { name: "Kim test" }));
  await waitFor(() => expect(field("For").textContent).toMatch(/Kim test.*Lou test|2/));
});

test("without the permission for plans an insurance is picked and not typed, and a source isn't chosen without its own", async () => {
  granted = ["PatientEdit"];
  await openAddFamily();
  await screen.findByText(/To type one here you need the permission/);
  for (const name of ["Carrier", "Phone", "Employer", "Group Name", "Group Num"])
    expect([name, field(name).readOnly]).toEqual([name, true]);
  expect(field("Subscriber ID").readOnly).toBe(false);
  await expectNoAxeFaults();
  expect(screen.getByRole("button", { name: /^Select Referral/ }).getAttribute("aria-disabled")).toBe("true");
});

test("the other fields of a member open below the line, and a provider of the first line is everybody's", async () => {
  granted = [];
  await openAddFamily();
  press("More fields for member 2");
  const second = screen.getByRole("group", { name: "2" });
  expect(within(second).getByLabelText("Billing Type").textContent).toContain("Standard");
  fireEvent.click(screen.getAllByLabelText("Billing Type").at(-1) as HTMLElement);
  fireEvent.click(await screen.findByRole("option", { name: /Example/ }));
  expect(within(second).getByLabelText("Billing Type").textContent).toContain("Example");
  press("Child");
  press("Child");
  expect(screen.getByRole("group", { name: "Child 3" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Child" })).toBeNull();
  // Without the permission Save says which one it needs.
  await waitFor(() => expect(screen.getByRole("button", { name: /^Save/ }).getAttribute("aria-disabled")).toBe("true"));
  await expectNoAxeFaults();
});

/** Two with their names and a telephone, which is enough to be saved. */
async function typeTwo() {
  await openAddFamily();
  type(/^Last Name/, "test");
  type(/^First Name/, "Kim");
  type(/^First Name/, "Lou", 1);
  type(/^Wireless Phone/, "5035550171");
}

test("somebody of this name may be there already: nothing is made until one says so", async () => {
  saved.mockClear();
  let isTwin = true;
  others["POST /patients/AddFamily"] = (say) =>
    isTwin ? say(409, problem(409, "duplicate_patient")) : say(200, { Guarantor: 1301, Members: [{ PatNum: 1301 }] });
  await typeTwo();
  press("Save");
  const asks = () => screen.findByRole("dialog", { name: "Potential Duplicate Patient" });
  await asks();
  await expectNoAxeFaults();
  pressIn(await asks(), "Cancel");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(saved).not.toHaveBeenCalled();
  // What was typed is still there, and the second time one is sure.
  expect(field(/^First Name/).value).toBe("Kim");
  await pressBehind("Save");
  const question = await asks();
  isTwin = false;
  pressIn(question, "OK");
  await waitFor(() => expect(saved).toHaveBeenCalledWith(1301, false));
  expect(sent("POST /patients/AddFamily").map((one) => one.body?.DuplicateOk ?? false)).toEqual([false, false, true]);
});

test("a second insurance has its own subscriber, and each is saved by itself", async () => {
  granted.push("InsPlanEdit");
  saved.mockClear();
  others["POST /patients/AddFamily"] = (say) =>
    say(200, { Guarantor: 1301, Members: [{ PatNum: 1301 }, { PatNum: 1302 }] });
  others["POST /patplans/Cover"] = (say) => say(200, {});
  await typeTwo();
  press("Insurance 2");
  const fill = async (at: number, name: string, id: string) => {
    fireEvent.click(screen.getAllByLabelText("Subscriber")[at] as HTMLElement);
    fireEvent.click(await screen.findByRole("option", { name }));
    type("Subscriber ID", id, at);
    type("Carrier", "sam", at);
    press(/^Sample Insurance, /);
    fireEvent.click(screen.getAllByLabelText("For")[at] as HTMLElement);
    fireEvent.click(await screen.findByRole("button", { name: "All 2" }));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  };
  await fill(0, "Kim test", "SI-006120");
  await fill(1, "Lou test", "SI-006121");
  await expectNoAxeFaults();
  press("Save");
  await waitFor(() => expect(saved).toHaveBeenCalledWith(1301, false));
  expect(sent("POST /patplans/Cover").map((one) => one.body)).toMatchObject([
    { Subscriber: 1301, SubscriberID: "SI-006120", Patients: [{ PatNum: 1301 }, { PatNum: 1302 }] },
    { Subscriber: 1302, SubscriberID: "SI-006121", Patients: [{ PatNum: 1301 }, { PatNum: 1302 }] },
  ]);
});

test("a plan picked from the list fills the insurance, and is saved as that plan", async () => {
  others["POST /patients/AddFamily"] = (say) =>
    say(200, { Guarantor: 1301, Members: [{ PatNum: 1301 }, { PatNum: 1302 }] });
  others["POST /patplans/Cover"] = (say) => say(200, {});
  const plan = { PlanNum: 5, CarrierNum: 7, CarrierName: "Sample Insurance", Phone: "(503)555-0119", EmpName: null };
  const more = { GroupName: "Sample PPO", GroupNum: "1001", ElectID: "", SubscriberCount: 3, Address: "", City: "" };
  others["GET /insplans/Shown"] = (say) => say(200, { Items: [{ ...plan, ...more, State: "", Zip: "" }], Count: 1 });
  await typeTwo();
  type("Subscriber ID", "SI-006120");
  press("Pick From List");
  fireEvent.doubleClick(await screen.findByText("Sample PPO"));
  await waitFor(() => expect(field("Group Name").value).toBe("Sample PPO"));
  expect([field("Carrier").value, field("Subscriber ID").value]).toEqual(["Sample Insurance", "SI-006120"]);
  fireEvent.click(screen.getByLabelText("Subscriber"));
  fireEvent.click(await screen.findByRole("option", { name: "Kim test" }));
  fireEvent.click(screen.getByLabelText("For"));
  fireEvent.click(await screen.findByRole("button", { name: "All 2" }));
  press("Save");
  await waitFor(() => expect(sent("POST /patplans/Cover")).toHaveLength(1));
  expect(sent("POST /patplans/Cover")[0]?.body).toMatchObject({ PlanNum: 5, SubscriberID: "SI-006120" });
});

test("a date of death goes with the offset of the practice's clocks, and the button Now writes the time there", async () => {
  rows = rowsOf({ ...given, prefs: { ...given.prefs, ShowFeatureEhr: "1" } });
  await edit();
  press("Now");
  // The tests run in a zone far from the practice's (vite.config.ts), where it is another day for most of each day.
  const shown = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", dateStyle: "short" }).format();
  const [month, day] = shown.split("/").map(Number);
  expect(
    field(/^Date-Time Deceased/)
      .value.split("/")
      .slice(0, 2)
      .map(Number),
  ).toEqual([month, day]);
  type(/^Date-Time Deceased/, "01/31/2027 11:30 PM");
  press("Save");
  await waitFor(() => expect(sent("POST /patients/912/Save")).toHaveLength(1));
  expect(sent("POST /patients/912/Save")[0]?.body).toMatchObject({
    Patient: { DateTimeDeceased: "2027-01-31T23:30:00-08:00" },
  });
});

test("who referred the patient is added at once, and what was typed stays", async () => {
  granted.push("RefAttachAdd");
  rows.Referrals = [
    { ReferralNum: 5, LName: "Pattern", FName: "Dan", IsDoctor: true, IsHidden: false, PatNum: null },
  ] as never;
  await edit();
  type(/^Preferred Name/, "Annie");
  others["POST /refattaches"] = (say) => {
    window912 = { ...window912, RefAttaches: [{ RefAttachNum: 9, ReferralNum: 5, RefType: "RefFrom", ItemOrder: 1 }] };
    etag = '"2"';
    return say(200, { RefAttachNum: 9 });
  };
  press("Add who referred");
  fireEvent.click(screen.getByLabelText("Add a source"));
  fireEvent.click(await screen.findByRole("option", { name: /Pattern, Dan/ }));
  await waitFor(() => expect(field("Referred From").value).toBe("Pattern, Dan (doctor)"));
  expect(sent("POST /refattaches").map((one) => one.body)).toEqual([
    {
      PatNum: 912,
      ReferralNum: 5,
      RefType: "RefFrom",
      RefDate: expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
      IsTransitionOfCare: true,
    },
  ]);
  expect(field(/^Preferred Name/).value).toBe("Annie");
  await expectNoAxeFaults();
  press("Save");
  await waitFor(() => expect(sent("POST /patients/912/Save")).toHaveLength(1));
  expect(sent("POST /patients/912/Save")[0]?.headers.get("If-Match")).toBe('"2"');
});

/** The names of the headings of the panel that shows. */
const panelIs = (name: string) => screen.findByRole("heading", { name });
const source = (ReferralNum: number, LName: string, more = {}) => ({
  ...{ ReferralNum, LName, FName: "", MName: "", Title: "", BusinessName: "", Note: "", Specialty: null, PatNum: null },
  ...{ IsDoctor: false, IsHidden: false, IsPreferred: false, ...more },
});

test("a source is found in its list, and one that is missing is added there: what was typed in the form stays", async () => {
  granted.push("RefAttachAdd", "ReferralAdd", "ReferralEdit");
  rows.Referrals = [source(5, "Pattern", { FName: "Dan", IsDoctor: true }), source(6, "Website")] as never;
  const attached = (ReferralNum: number) => (say: Say) => {
    window912 = { ...window912, RefAttaches: [{ RefAttachNum: 9, ReferralNum, RefType: "RefFrom", ItemOrder: 1 }] };
    etag = '"2"';
    return say(200, { RefAttachNum: 9 });
  };
  await edit();
  const name = field(/^Preferred Name/);
  type(/^Preferred Name/, "Annie");
  press("Add who referred");
  screen.getByRole("button", { name: "Select Referral" }).focus();
  press("Select Referral");
  await panelIs("Select Referral");
  // The form waits below with everything in it.
  expect(name.closest("aside")?.hidden).toBe(true);
  await screen.findByText("2 results found");
  const ok = screen.getByRole("button", { name: "OK" });
  fireEvent.click(ok);
  expect(ok.getAttribute("aria-disabled")).toBe("true");
  fireEvent.change(screen.getByLabelText("Search"), { target: { value: "web" } });
  await screen.findByText("1 results found");
  await expectNoAxeFaults();
  // The list is drawn anew with what was typed.
  fireEvent.pointerDown(await screen.findByRole("gridcell", { name: "Website" }), { pointerType: "mouse", button: 0 });
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "OK" }).getAttribute("aria-disabled")).not.toBe("true"),
  );
  others["POST /refattaches"] = attached(6);
  press("OK");
  await waitFor(() => expect(field("Referred From").value).toBe("Website"));
  expect(name.closest("aside")?.hidden).toBe(false);
  expect(field(/^Preferred Name/)).toBe(name);
  expect(name.value).toBe("Annie");
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Add who referred" }));

  // One that isn't there yet.
  press("Add who referred");
  press("Select Referral");
  await panelIs("Select Referral");
  pressIn(screen.getByRole("complementary"), "Add");
  fireEvent.click(await screen.findByRole("button", { name: "No, somebody else" }));
  fireEvent.change(await screen.findByLabelText(/^Last Name/, { selector: "[data-panel] *" }), {
    target: { value: "Muster" },
  });
  fireEvent.click(screen.getByRole("switch", { name: "Is Doctor" }));
  others["POST /referrals"] = (say) => {
    rows.Referrals = [...(rows.Referrals ?? []), source(7, "Muster", { IsDoctor: true })] as never;
    return say(200, { ReferralNum: 7 });
  };
  others["POST /refattaches"] = attached(7);
  press("Save");
  await waitFor(() => expect(sent("POST /refattaches")).toHaveLength(2));
  expect(sent("POST /refattaches").map((one) => [one.body?.ReferralNum, one.body?.IsTransitionOfCare])).toEqual([
    [6, false],
    [7, true],
  ]);
  await formIsThere();
  expect(name.value).toBe("Annie");
  press("Save");
  await waitFor(() => expect(sent("POST /patients/912/Save")).toHaveLength(1));
  expect(sent("POST /patients/912/Save")[0]?.headers.get("If-Match")).toBe('"2"');
});

test("a patient who referred becomes a source: the server takes the number along, which the page never has", async () => {
  granted.push("RefAttachAdd", "ReferralAdd", "ReferralEdit");
  const carla = person(440, "Carla", { LName: "Model", HmPhone: "(503)555-0144" });
  others["POST /patients/Search"] = (say) => say(200, { Items: [{ ...carla, MayOpen: true }], HasMore: false });
  others["GET /patients/440"] = (say) => say(200, carla);
  others["POST /referrals"] = (say) => say(200, { ReferralNum: 8 });
  others["POST /refattaches"] = (say) => say(200, { RefAttachNum: 10 });
  await edit();
  press("Add who referred");
  press("Select Referral");
  await panelIs("Select Referral");
  pressIn(screen.getByRole("complementary"), "Add");
  fireEvent.click(await screen.findByRole("combobox", { name: "Yes, this one" }));
  type("Search Yes, this one", "Model");
  fireEvent.click(await screen.findByRole("option", { name: /Model/ }));
  press("Take this patient");
  await screen.findByText("SSN: that of the patient is taken when this is saved.");
  await expectNoAxeFaults();
  press("Save");
  await waitFor(() => expect(sent("POST /refattaches")).toHaveLength(1));
  expect(sent("POST /referrals")[0]?.body).toEqual({
    ...{ LName: "Model", FName: "Carla", Telephone: "5035550144" },
    ...{ PatNum: 440, SSNFromPatient: true, DuplicateOk: false },
  });
  expect(sent("POST /refattaches")[0]?.body).toMatchObject({ ReferralNum: 8, IsTransitionOfCare: false });
});

test("an inactive patient becomes a source by the whole search, and what was typed for a family stays meanwhile", async () => {
  granted.push("RefAttachAdd", "ReferralAdd");
  const ruth = person(441, "Ruth", { LName: "Model", PatStatus: "Inactive" });
  others["POST /patients/Search"] = (say) => {
    const { IncludeInactive, PatNums } = asked.at(-1)?.body ?? {};
    const isFound = IncludeInactive === true && (!PatNums || (PatNums as number[]).includes(441));
    return say(200, { Items: isFound ? [{ ...ruth, MayOpen: true }] : [], HasMore: false });
  };
  others["GET /patients/441"] = (say) => say(200, ruth);
  open("/patients/add-family");
  await screen.findByRole("group", { name: "Guarantor" });
  type(/^First Name/, "Kim");
  press("Select Referral");
  await panelIs("Select Referral");
  pressIn(screen.getByRole("complementary"), "Add");
  fireEvent.click(await screen.findByRole("button", { name: "Select Patient" }));
  await panelIs("Select Patient");
  const panel = () => within(screen.getByRole("complementary"));
  fireEvent.change(await screen.findByLabelText("Name, birth date, phone, or number"), { target: { value: "Model" } });
  await panel().findByText("0 found");
  pressIn(screen.getByRole("complementary"), "More fields");
  fireEvent.click(await panel().findByRole("checkbox", { name: "Show Inactive Patients" }));
  fireEvent.doubleClick(await panel().findByRole("gridcell", { name: "Ruth" }));
  await panelIs("Add Referral");
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Yes, this one" }).textContent).toMatch(/Ruth/));
  await expectNoAxeFaults();
  press("Take this patient");
  await screen.findByText("SSN: that of the patient is taken when this is saved.");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(window.location.pathname).toBe("/patients/add-family");
  expect(screen.getAllByLabelText<HTMLInputElement>(/^First Name/)[0]?.value).toBe("Kim");
});

test("a source is deleted from its list only after a yes, and a patient who is one already is taken by Save", async () => {
  granted.push("RefAttachAdd", "ReferralAdd", "ReferralEdit");
  const all = [source(6, "Website"), source(8, "Model", { FName: "Carla", PatNum: 440 })];
  rows.Referrals = all as never;
  for (const one of all) {
    others[`GET /referrals/${one.ReferralNum}`] = (say) => say(200, one);
    others[`GET /referrals/${one.ReferralNum}/Whole`] = (say) =>
      say(200, { Referral: { ...one, ETag: '"r"' }, ClinicNums: [], Commlogs: [], Covers: {} });
  }
  others["GET /patients/RecordUses"] = (say) => say(200, { Uses: [] });
  others["POST /patients/Search"] = (say) =>
    say(200, { Items: [{ ...person(440, "Carla", { LName: "Model" }), MayOpen: true }], HasMore: false });
  others["DELETE /referrals/6"] = (say) => {
    rows.Referrals = all.slice(1) as never;
    return say(204);
  };
  others["POST /refattaches"] = (say) => say(200, { RefAttachNum: 10 });
  await edit();
  type(/^Preferred Name/, "Annie");
  press("Add who referred");
  press("Select Referral");
  await screen.findByText("2 results found");
  fireEvent.doubleClick(await screen.findByRole("gridcell", { name: "Website" }));
  await panelIs("Edit Referral");
  await pressBehind("Delete");
  const question = await screen.findByRole("dialog", { name: "Delete this referral?" });
  pressIn(question, "Cancel");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(sent("DELETE /referrals/6")).toHaveLength(0);
  await pressBehind("Delete");
  pressIn(await screen.findByRole("dialog", { name: "Delete this referral?" }), "Delete");
  await screen.findByText("1 results found");
  expect(sent("DELETE /referrals/6")).toHaveLength(1);

  pressIn(screen.getByRole("complementary"), "Add");
  fireEvent.click(await screen.findByRole("combobox", { name: "Yes, this one" }));
  type("Search Yes, this one", "Model");
  fireEvent.click(await screen.findByRole("option", { name: /Model/ }));
  press("Take this patient");
  await panelIs("Edit Referral");
  await screen.findByRole("button", { name: "Delete" });
  pressIn(screen.getByRole("complementary"), "Save");
  await waitFor(() => expect(sent("POST /refattaches")).toHaveLength(1));
  expect(sent("POST /refattaches")[0]?.body).toMatchObject({ ReferralNum: 8 });
  expect(sent("PUT /referrals/8")).toHaveLength(0);
  await formIsThere();
  expect(field(/^Preferred Name/).value).toBe("Annie");
});

test("each phone number has its call: what stands in the field is dialed, and what was typed stays", async () => {
  await edit();
  type(/^Home Phone/, "");
  type(/^Wireless Phone/, "5035550144");
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Call Home Phone" }).getAttribute("aria-disabled")).toBe("true"),
  );
  await expectNoAxeFaults();
  press("Call Wireless Phone");
  await panelIs("Call");
  await screen.findByText("(503)555-0144");
  pressIn(screen.getByRole("complementary"), "Close");
  await formIsThere();
  expect(field(/^Wireless Phone/).value).toBe("(503)555-0144");
});

test("all referrals of the patient open from the field; what changed there is known to the form, and what was typed stays", async () => {
  rows.Referrals = [source(5, "Pattern", { FName: "Dan", IsDoctor: true }), source(6, "Website")] as never;
  const attach = { RefAttachNum: 9, ReferralNum: 5, RefType: "RefFrom" as const, ItemOrder: 1 };
  window912 = { ...window912, RefAttaches: [attach] };
  let all = [{ ...attach, PatNum: 912, RefDate: "2027-01-05", ETag: '"a"' }];
  others["GET /patients/912/Referrals"] = (say) =>
    say(200, { PatNum: 912, RefAttaches: all, Procedures: [], Slips: [], LastVisitProvNum: null, PriProv: null });
  await edit();
  expect(field("Referred From").value).toBe("Pattern, Dan (doctor)");
  type(/^Preferred Name/, "Annie");
  const before = sent("GET /patients/912/Edit").length;
  press("All referrals");
  await waitFor(() => expect(sent("GET /patients/912/Referrals")).toHaveLength(1));
  await waitFor(() => expect(screen.queryByRole("navigation", { name: "Sections" })).toBeNull());
  window912 = { ...window912, RefAttaches: [{ ...attach, ReferralNum: 6 }] };
  all = all.map((one) => ({ ...one, ReferralNum: 6, ETag: '"b"' }));
  etag = '"2"';
  act(() =>
    stream.say({ EventNum: 9, Type: "refattache.updated", PatNum: 912, ServerDateTime: "2027-03-10T18:00:00Z" }),
  );
  await waitFor(() => expect(sent("GET /patients/912/Edit").length).toBeGreaterThan(before));
  press("Close");
  await formIsThere();
  await waitFor(() => expect(field("Referred From").value).toBe("Website"));
  expect(field(/^Preferred Name/).value).toBe("Annie");
  press("Save");
  await waitFor(() => expect(sent("POST /patients/912/Save")).toHaveLength(1));
  expect(sent("POST /patients/912/Save")[0]?.headers.get("If-Match")).toBe('"2"');
});

test("as a page: the family shows after the save, and with Comm a new commlog of its guarantor beside it", async () => {
  others["POST /patients/AddFamily"] = (say) => say(200, { Guarantor: 912, Members: [{ PatNum: 912 }] });
  window.history.replaceState(null, "", "/patients/add-family");
  render(<Frame />);
  await screen.findByRole("group", { name: "Guarantor" });
  press("More for this page");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Comm" }));
  expect(await screen.findByText(/a new commlog of the guarantor opens/)).toBeTruthy();
  type(/^Last Name/, "test");
  type(/^First Name/, "Kim");
  type(/^Wireless Phone/, "5035550171");
  await expectNoAxeFaults();
  press("Save");
  await waitFor(() => expect(window.location.pathname).toBe("/patients/912/family"));
  expect(await screen.findByRole("complementary", { name: /Commlog|Communication/ })).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("who may not edit patients gets no form, and nothing is asked that the API would refuse", async () => {
  granted = ["FamilyModule"];
  open("/patients/912/edit");
  expect(await screen.findByText('You need the permission "Patient Edit".')).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  expect(sent("GET /patients/912/Edit")).toEqual([]);
  await expectNoAxeFaults();
});

test("a patient who is deleted, or whom nobody knows, can't be edited", async () => {
  window912 = windowOf({}, { PatStatus: "Deleted" });
  open("/patients/912/edit");
  expect(await screen.findByText("Selected patient has been deleted by another workstation.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  await expectNoAxeFaults();
  cleanup();

  others["GET /patients/912/Edit"] = (say) => say(404, problem(404, "not_found"));
  open("/patients/912/edit");
  expect(await screen.findByText("Selected patient has been deleted by another workstation.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
});

test("a changed address goes to the postal service before the save, and one takes its address or keeps one's own", async () => {
  rows = rowsOf({
    ...given,
    prefs: { ...given.prefs, AddressVerifyWithUSPS: "1" },
    Programs: [{ ProgramNum: 9, ProgName: "USPSAddresses", Enabled: true }],
  } as never);
  window912 = windowOf({}, { WirelessPhone: "(503)555-0101", Address: "1 Old Lane", City: "Sampletown", State: "OR" });
  const Address = { Address: "12 EXAMPLE ST", Address2: "", City: "SAMPLETOWN", State: "OR", Zip: "97000-0001" };
  others["POST /programs/AddressCheck"] = (say) =>
    say(200, { Result: "Found", Address, Confirmation: "UnitMissing", Message: null });
  await edit();
  type(/^Address$/, "12 example street");
  press("Save");
  const question = await screen.findByRole("dialog", { name: "Address Compare" });
  expect(question.textContent).toContain("the apartment/suite number is missing");
  expect(sent("POST /programs/AddressCheck")[0]?.body).toMatchObject({ Address: "12 example street", State: "OR" });
  expect(sent("POST /patients/912/Save")).toEqual([]);
  pressIn(question, "Yes");
  await waitFor(() => expect(sent("POST /patients/912/Save")).toHaveLength(1));
  expect(sent("POST /patients/912/Save")[0]?.body).toMatchObject({ Patient: { Address: "12 EXAMPLE ST" } });
});

test("the consent to the history of medications goes to the prescribing service first, and is stored once it has it", async () => {
  granted.push("RxCreate");
  rows = rowsOf({
    ...given,
    Programs: [{ ProgramNum: 8, ProgName: "eRx", Enabled: true }],
    ProgramProperties: [{ ProgramNum: 8, PropertyDesc: "eRx Option", PropertyValue: "DoseSpot" }],
  } as never);
  others["POST /rxpats/ErxConsent"] = (say) => say(204);
  await edit();
  fireEvent.click(screen.getByRole("checkbox", { name: /Medication History Consent/ }));
  press("Save");
  await waitFor(() => expect(sent("POST /patients/912/Save")).toHaveLength(2));
  expect(sent("POST /rxpats/ErxConsent")[0]?.body).toEqual({ PatNum: 912, ClinicNum: 0 });
  const names = asked.map((one) => one.name);
  expect(names.indexOf("POST /rxpats/ErxConsent")).toBeLessThan(names.lastIndexOf("POST /patients/912/Save"));
  expect(sent("POST /patients/912/Save")[1]?.body).toMatchObject({ Note: { Consent: ["ShareMedicationHistoryErx"] } });
});

test("who is kept to clinics chooses only among those, and somebody new begins in one of them", async () => {
  rows = rowsOf({
    ...given,
    prefs: { ...given.prefs, EasyNoClinics: "0" },
    Clinics: [
      { ClinicNum: 1, Abbr: "NORTH", ItemOrder: 0, IsHidden: false },
      { ClinicNum: 2, Abbr: "SOUTH", ItemOrder: 1, IsHidden: false },
      { ClinicNum: 3, Abbr: "EAST", ItemOrder: 2, IsHidden: false },
    ],
  });
  own = { Enabled: true, IsRestricted: true, ClinicNums: [2], DefaultClinicNum: 2 };
  const offered = async () => {
    fireEvent.click(await screen.findByLabelText("Clinic"));
    return (await screen.findAllByRole("option")).map((one) => one.textContent);
  };
  open("/patients/add-family");
  expect((await screen.findByLabelText("Clinic")).textContent).toContain("SOUTH");
  expect(await offered()).not.toContain("NORTH");
  cleanup();

  // The patient's clinic stays, though it isn't one's own.
  window912 = windowOf({}, { ClinicNum: 3 });
  open("/patients/912/edit");
  await formIsThere();
  const all = await offered();
  expect(all).toContain("EAST");
  expect(all).not.toContain("NORTH");
  cleanup();

  window912 = windowOf({}, { PatNum: 1300, PatStatus: "Deleted", FName: "", ClinicNum: 2 });
  open("/patients/912/family");
  await screen.findByRole("region", { name: "Family members" });
  press("New");
  fireEvent.click(await screen.findByRole("menuitem", { name: "New patient" }));
  await formIsThere();
  expect(sent("POST /patients/Start")[0]?.body).toEqual({ From: "SelectPatient", ClinicNum: 2 });
});

test("Add Many hands over what was typed in the search, once, and not in the address", async () => {
  others["POST /patients/Search"] = (say) => say(200, { Items: [], HasMore: false });
  open("/patients/912/family");
  await screen.findByRole("region", { name: "Family members" });
  const begin = async () => {
    fireEvent.keyDown(document.body, { key: "p", ctrlKey: true });
    fireEvent.change(await screen.findByLabelText("Name, birth date, phone, or number"), {
      target: { value: "trial, mona" },
    });
    press("More fields");
    const born = screen.getByLabelText("Birthdate");
    fireEvent.change(born, { target: { value: "04/05/1990" } });
    fireEvent.blur(born);
    press("Add Many");
    await screen.findByRole("group", { name: "Guarantor" });
  };
  await begin();
  const line = within(screen.getByRole("group", { name: "Guarantor" }));
  const shown = (name: RegExp) => line.getByLabelText<HTMLInputElement>(name).value;
  expect([shown(/^Last Name/), shown(/^First Name/)]).toEqual(["Trial", "Mona"]);
  expect(shown(/^Birthdate/)).toMatch(/0?4\/0?5\/1990/);
  // The others have only what is given to them.
  expect(field(/^Last Name/, 1).value).toBe("");
  expect(JSON.stringify([window.location.href, window.history.state, document.title])).not.toMatch(/mona|trial/i);
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Select Patient" })).toBeNull());

  // Nothing of it is there when one comes by another way.
  press("Cancel");
  await waitFor(() => expect(window.location.pathname).not.toBe("/patients/add-family"));
  window.history.back();
  await screen.findByRole("group", { name: "Guarantor" });
  expect(field(/^Last Name/).value).toBe("");
});

test("who may not edit patients can't fill in a family in vain", async () => {
  granted = ["FamilyModule"];
  open("/patients/add-family");
  expect(await screen.findByText('You need the permission "Patient Edit".')).toBeTruthy();
  expect(screen.queryByLabelText(/^Last Name/)).toBeNull();
});

test("where the patients come from another program no family is added, in tight mode of eClinicalWorks either", async () => {
  const Programs = [{ ProgramNum: 4, ProgName: "eClinicalWorks", Enabled: true }];
  const inMode = (PropertyValue: string) =>
    rowsOf({
      ...given,
      Programs,
      ProgramProperties: [{ ProgramNum: 4, PropertyDesc: "eClinicalWorksMode", PropertyValue }],
    } as never);
  rows = inMode("0");
  open("/patients/add-family");
  expect(await screen.findByText("Patients come from the other program.")).toBeTruthy();
  expect(screen.queryByLabelText(/^Last Name/)).toBeNull();
  await expectNoAxeFaults();
  rows = inMode("1");
  open("/patients/add-family");
  await screen.findByRole("group", { name: "Guarantor" });
});

test("a box that opened ticked isn't copied with another change, and is no longer ticked once a colleague has changed a member", async () => {
  window912 = { ...window912, SameForFamily: { Address: true } };
  await edit();
  type("Preferred Name", "Annie");
  others["POST /patients/912/Save"] = (say) => say(412, { title: "Changed", status: 412, code: "precondition_failed" });
  window912 = { ...window912, SameForFamily: { Address: false } };
  press("Save");
  expect(await screen.findByText(/"Same for entire family" is no longer checked at Address\./)).toBeTruthy();
  expect(sent("POST /patients/912/Save")[0]?.body).toMatchObject({ SameForFamily: { Address: false } });
  expect(field("Preferred Name").value).toBe("Annie");
});

test("before a box that somebody ticks replaces what a member has, the member is named", async () => {
  const Members = [window912.Patient, person(913, "Ben", { Address: "12 Own Street" })];
  window912 = { ...window912, SameForFamily: { Address: false }, Family: { ...window912.Family, Members } };
  await edit();
  fireEvent.click(screen.getAllByRole("checkbox", { name: /^Same for entire family/ })[0] as HTMLElement);
  press("Save");
  const question = await screen.findByRole("dialog");
  expect(question.textContent).toContain("Ben Sample: Address 12 Own Street");
  expect(sent("POST /patients/912/Save")).toEqual([]);
  pressIn(question, "Replace");
  await waitFor(() => expect(sent("POST /patients/912/Save")).toHaveLength(1));
  expect(sent("POST /patients/912/Save")[0]?.body).toMatchObject({ SameForFamily: { Address: true } });
});
