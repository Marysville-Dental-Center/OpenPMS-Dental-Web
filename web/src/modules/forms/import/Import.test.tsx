// SPDX-License-Identifier: AGPL-3.0-or-later
// The import in its frame, against made-up answers: what is sent, what happens when an answer is lost, and when a colleague was faster.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";

giveSizes();

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Fran Dummy" },
  EndsAt: "2027-01-12T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};
const input = (FieldName: string, FieldValue: string) => ({ FieldType: "InputField", FieldName, FieldValue });
const person = { PatNum: 912, LName: "Demo", FName: "Ines", MiddleI: "", Preferred: "", PatStatus: "Patient" };
const startOf = () => ({
  PatNum: 912,
  Patient: {
    ...person,
    Gender: "Female",
    Position: "Married",
    SSN: "xxx-xx-6789",
    WkPhone: "",
    WirelessPhone: "(503)555-0142",
    Email: "ines@example.com",
    PreferContactMethod: "None",
    PreferConfirmMethod: "None",
    PreferRecallMethod: "None",
    StudentStatus: "",
    Address: "",
    Address2: "",
    City: "",
    State: "",
    Zip: "",
    HmPhone: "",
  },
  SSNDiffers: false,
  Note: { ICEName: "", ICEPhone: "" },
  IsAddressSameForFamily: true,
  Members: [person],
  OtherPatients: [],
  Coverages: [],
  InsPendings: [],
  InsuranceCards: [] as Schemas["PatientFormImportWindow"]["InsuranceCards"],
  Allergies: [],
  Problems: [],
  Medications: [],
  ReferredFrom: null,
  PatFields: [],
  Vitalsign: null,
  Covers: { PatNums: [912] },
});

let fields: object[];
let sheetType: string;
let chart: ReturnType<typeof startOf>;
/** What becomes of the saves, one after the other. "lost": no answer. */
let fates: (number | "lost")[];
let code: string;
let asked: { method: string; path: string; body: Record<string, unknown> | undefined; key: string | null }[];
let stream: EventTarget | undefined;
/** A colleague has changed something, and the page hears of it. */
const colleague = (Type: string) => {
  const change = { EventNum: 7, Type, PatNum: 912, ServerDateTime: "2027-01-12T09:00:00-08:00" };
  act(() => void stream?.dispatchEvent(new MessageEvent("change", { data: JSON.stringify(change) })));
};
const saves = () => asked.filter(({ path }) => path === "/patients/912/ImportForm");

let kept: { MembersNotChanged?: number[] };
let granted: string[];
async function serve(
  address: string,
  { method = "GET", body, headers }: { method?: string; body?: string; headers?: HeadersInit } = {},
) {
  const say = (status: number, answer: unknown) =>
    new Response(JSON.stringify(answer), { status, headers: { "Content-Type": "application/json" } });
  const path = address.replace("/api/v1", "");
  asked.push({
    method,
    path,
    body: body ? JSON.parse(body) : undefined,
    key: new Headers(headers).get("Idempotency-Key"),
  });
  const [plain = ""] = path.split("?");
  if (plain === "/app/session") return say(200, session);
  if (plain === "/auth/me") return say(200, { Permissions: granted.map((PermType) => ({ PermType })) });
  if (plain === "/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (plain === "/patients/Search") return say(200, { Items: [person], HasMore: false });
  if (plain === "/referencedata") {
    const names = new URL(address, "http://x").searchParams.get("Lists")?.split(",") ?? [];
    return say(200, {
      Items: names.map((Name) => ({ Name, Version: "1", Rows: [] })),
      ServerDateTime: new Date().toISOString(),
    });
  }
  if (plain === "/accountmodules/912") return say(200, {});
  if (plain === "/patients/912/Forms") return say(200, { PatNum: 912, Forms: [], Covers: { PatNums: [912] } });
  if (plain === "/patients/912/FormImport") return say(200, chart);
  if (plain === "/patients/912/ShowField") return say(200, { SSN: "000126789" });
  if (plain === "/sheets/7/Whole") {
    const Sheet = { SheetNum: 7, PatNum: 912, SheetType: sheetType, Description: "Registration" };
    return say(200, {
      Sheet: { ...Sheet, DateTimeSheet: "2027-01-11T09:00:00-08:00" },
      Fields: fields.map((field, SheetFieldNum) => ({ SheetFieldNum, ...field })),
      Signatures: [],
    });
  }
  if (plain === "/patients/912/ImportForm") {
    const fate = fates.shift() ?? 200;
    if (fate === "lost") throw new TypeError("Failed to fetch");
    if (fate === 200)
      return say(200, {
        PatNum: 912,
        Changed: [],
        IsEmailLeftOut: false,
        IsReferralAttached: false,
        MembersChanged: [],
        ...kept,
      });
    return say(fate, { type: "about:blank", title: "It went wrong", status: fate, code });
  }
  if (plain === "/allergydefs") return say(200, { Items: [] });
  if (plain === "/inspendings") return say(201, { InsPendingNum: 7 });
  if (path === "/documents/31/File")
    return new Response(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { "Content-Type": "image/jpeg" } });
  return say(404, { type: "about:blank", title: "None", status: 404, code: "not_found" });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2027-01-12T17:05:30Z") });
  fields = [input("Email", "ines.demo@example.com"), input("WirelessPhone", "5035550142"), input("SSN", "")];
  sheetType = "PatientForm";
  chart = startOf();
  granted = ["AccountModule", "PatientSSNView"];
  fates = [];
  kept = {};
  code = "validation";
  asked = [];
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      constructor() {
        super();
        stream = this;
      }
      close() {}
    },
  );
  history.replaceState(null, "", "/patients/912/forms?Import=7");
});
afterEach(() => {
  act(() => setSession(null));
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const open = async () => {
  render(<Frame />);
  return await screen.findByRole("table");
};
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const lineOf = (name: string) => screen.getByRole("rowheader", { name }).closest("tr") as HTMLElement;
const atList = () => waitFor(() => expect(location.search).toBe(""));

test("the patient is opened first, what is new goes to the chart, and the list comes back", async () => {
  await open();
  const order = asked
    .map(({ path }) => path.split("?")[0])
    .filter((path) => /accountmodules|FormImport|Whole/.test(path ?? ""));
  expect(order[0]).toBe("/accountmodules/912");
  expect(within(lineOf("E-mail")).getByRole<HTMLInputElement>("checkbox").checked).toBe(true);
  expect(within(lineOf("Wireless Phone")).getByRole<HTMLInputElement>("checkbox").checked).toBe(false);
  await expectNoAxeFaults();
  press("Import 1 answer");
  await atList();
  expect(saves().map(({ body }) => body)).toEqual([
    { Source: "Sheet", SheetNum: 7, Patient: { Email: "ines.demo@example.com" }, IsImported: true },
  ]);
});

test("a value is changed in its line, and Escape leaves it as it was", async () => {
  await open();
  const change = () => within(lineOf("Wireless Phone")).getByRole("button", { name: /^Change Wireless Phone/ });
  fireEvent.click(change());
  const typed = screen.getByRole("textbox", { name: "Wireless Phone" });
  await expectNoAxeFaults();
  fireEvent.change(typed, { target: { value: "5035550199" } });
  fireEvent.keyDown(typed, { key: "Escape" });
  expect(change().textContent).toContain("(503)555-0142");
  expect(document.activeElement).toBe(change());
  fireEvent.click(change());
  const again = screen.getByRole("textbox", { name: "Wireless Phone" });
  fireEvent.change(again, { target: { value: "5035550199" } });
  fireEvent.keyDown(again, { key: "Enter" });
  expect(change().textContent).toContain("(503)555-0199");
  press("Import 2 answers");
  await atList();
  expect(saves()[0]?.body).toMatchObject({ Patient: { WirelessPhone: "(503)555-0199" } });
});

test("the insurance cards stand above the lines, one of each side, and each opens whole", async () => {
  const card = (DocNum: number, ImageCaptureType: "PrimaryInsFront" | "PrimaryInsBack") => ({
    ...{ DocNum, ImageCaptureType, DateCreated: "2027-01-11T09:00:00-08:00", Read: null },
  });
  chart.InsuranceCards = [card(32, "PrimaryInsBack"), card(31, "PrimaryInsFront"), card(30, "PrimaryInsFront")];
  granted = ["AccountModule", "ImagingModule"];
  await open();
  const cards = within(screen.getByRole("region", { name: "Insurance cards" }));
  const front = await cards.findByRole("img", { name: "Insurance card: Primary, front" });
  expect(front.closest("a")?.getAttribute("href")).toBe("/images/31");
  expect(cards.getAllByRole("figure").map((one) => one.textContent)).toEqual([
    "Primary, front · 01/11/2027",
    "Can't be shown herePrimary, back · 01/11/2027",
  ]);
  await expectNoAxeFaults();
});

test("without the right to images the cards aren't asked for, and it says why", async () => {
  chart.InsuranceCards = [{ DocNum: 31, ImageCaptureType: "PrimaryInsFront", DateCreated: null, Read: null }];
  await open();
  expect(screen.getByRole("region", { name: "Insurance cards" }).textContent).toMatch(/permission/i);
  await expectNoAxeFaults();
  expect(asked.some(({ path }) => path.startsWith("/documents/"))).toBe(false);
});

test("a masked number shows when asked for, and isn't put into the field", async () => {
  await open();
  const line = lineOf("SSN");
  within(line).getAllByText("xxx-xx-6789");
  fireEvent.click(within(line).getByRole("button", { name: "View SSN" }));
  await within(line).findByText("000126789");
  expect(asked.find(({ path }) => path.endsWith("/ShowField"))?.body).toEqual({ Field: "SSN", Place: "FormImport" });
  fireEvent.click(within(line).getByRole("button", { name: /^Change SSN/ }));
  const typed = screen.getByRole<HTMLInputElement>("textbox", { name: "SSN" });
  expect(typed.value).toBe("");
  fireEvent.keyDown(typed, { key: "Enter" });
  expect(within(lineOf("SSN")).getByRole<HTMLInputElement>("checkbox").checked).toBe(false);
});

test("a lost answer is found out with the same save, and nothing else can be done before", async () => {
  fates = ["lost", "lost", 200];
  await open();
  press("Import 1 answer");
  await screen.findByText("The server hasn't answered. It may be imported already: Retry finds out.");
  expect(screen.getByRole("button", { name: "Import 1 answer" }).getAttribute("aria-disabled")).toBe("true");
  press("Retry");
  await waitFor(() => expect(saves()).toHaveLength(2));
  await waitFor(() => expect(screen.getByRole("button", { name: "Retry" }).getAttribute("aria-busy")).not.toBe("true"));
  press("Retry");
  await atList();
  expect(new Set(saves().map(({ key }) => key)).size).toBe(1);
  expect(saves()).toHaveLength(3);
});

test("when nobody can say it any more, the lines begin again with what the chart has", async () => {
  fates = [409];
  code = "save_in_doubt";
  await open();
  chart.Patient.Email = "ines@example.com";
  press("Import 1 answer");
  await waitFor(() => expect(saves()).toHaveLength(1));
  chart = { ...chart, Patient: { ...chart.Patient, Email: "ines.demo@example.com" } };
  await screen.findByText(/^It may have been imported\./);
  await waitFor(() => screen.getByRole("button", { name: /^(Mark as imported|Import 1 answer)$/ }));
});

test("a colleague who was faster isn't written over unseen", async () => {
  await open();
  chart = { ...chart, Patient: { ...chart.Patient, Email: "other@example.com" } };
  press("Import 1 answer");
  await screen.findByText(/Somebody else has changed this meanwhile: E-mail\./);
  expect(saves()).toHaveLength(0);
  await within(lineOf("E-mail")).findByText("other@example.com");
  press("Import 1 answer");
  await atList();
});

test("what a colleague has changed is said also when the page has read it by itself already", async () => {
  await open();
  await screen.findByRole("button", { name: "Import 1 answer" });
  chart = { ...chart, Patient: { ...chart.Patient, Email: "other@example.com" } };
  colleague("patient.updated");
  await within(lineOf("E-mail")).findByText("other@example.com");
  press("Import 1 answer");
  await screen.findByText(/Somebody else has changed this meanwhile: E-mail\./);
  expect(saves()).toHaveLength(0);
  press("Import 1 answer");
  await atList();
});

test("insurance that nobody can add yet keeps the form among those to import, unless somebody says that it is done", async () => {
  fields = [...fields, input("ins1CarrierName", "Made-up Dental")];
  await open();
  press("Import 1 answer");
  await atList();
  expect(saves()[0]?.body).not.toHaveProperty("IsImported");
  cleanup();
  history.replaceState(null, "", "/patients/912/forms?Import=7");
  await open();
  fireEvent.click(screen.getByRole("checkbox", { name: "The insurance is done" }));
  press("Import 1 answer");
  await atList();
  expect(saves()[1]?.body).toHaveProperty("IsImported", true);
});

/** A box of a medical history that no field of the chart belongs to. */
const ownBox = (UiLabelMobile: string, FieldValue: string) => ({ ...input("misc", FieldValue), UiLabelMobile });
const otherAllergies = "Other allergies not listed above:";

test("a medical history: what the patient wrote into a box of its own is shown, and asked about before the form is closed", async () => {
  sheetType = "MedicalHistory";
  fields = [
    ownBox("Name of Medical Doctor:", "Dr. Example"),
    ownBox(otherAllergies, "Kiwi"),
    ownBox("Other conditions not listed above:", "  "),
    ownBox("Are you in pain?", "No"),
    ownBox("", "Faints easily"),
  ];
  await open();
  const line = within(lineOf(otherAllergies));
  line.getByText("Kiwi");
  line.getByText(/doesn't go into the chart by itself/);
  // There is nothing to tick: a person enters it by hand.
  expect(line.queryByRole("checkbox")).toBeNull();
  within(lineOf("In a box without a name")).getByText("Faints easily");
  within(lineOf("Are you in pain?")).getByText("No");
  expect(screen.queryByRole("rowheader", { name: "Other conditions not listed above:" })).toBeNull();
  await expectNoAxeFaults();
  press("Mark as imported");
  const box = await screen.findByRole("dialog", { name: "The patient also wrote" });
  // Kiwi isn't lost among the rest: a doctor's name is no question of health, and a plain No is no news. Of a box without a name nobody can know.
  expect(
    within(box)
      .getAllByRole("listitem")
      .map((one) => one.textContent),
  ).toEqual(["Other allergies not listed above: “Kiwi”", "In a box without a name: “Faints easily”"]);
  await expectNoAxeFaults();
  const back = within(box).getByRole("button", { name: "Go back" });
  expect(document.activeElement).toBe(back);
  fireEvent.click(back);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(saves()).toEqual([]);
  press("Mark as imported");
  fireEvent.click(await screen.findByRole("button", { name: "I've read it: mark as imported" }));
  await atList();
  expect(saves()[0]?.body).toEqual({ Source: "Sheet", SheetNum: 7, IsImported: true });
});

test("only what may be about health is asked about, or the question would be clicked away unread", async () => {
  sheetType = "MedicalHistory";
  const plain = [
    ownBox("Name of Medical Doctor:", "Dr. Example"),
    ownBox("City/State:", "Salem"),
    ownBox("Reason for today's visit:", "Checkup"),
  ];
  fields = plain;
  await open();
  within(lineOf("City/State:")).getByText("Salem");
  press("Mark as imported");
  await atList();
  expect(saves()).toHaveLength(1);
  const ofHealth = [
    otherAllergies,
    "Unusual reaction to dental injections?",
    "Other conditions:",
    "Heart problems",
    "Past illness",
    "Diseases in the family",
    "Medications",
    "Last surgery",
    "In hospital for",
    "If pregnant, since when?",
  ];
  for (const label of ofHealth) {
    cleanup();
    history.replaceState(null, "", "/patients/912/forms?Import=7");
    fields = [...plain, ownBox(label, "Kiwi")];
    await open();
    press("Mark as imported");
    const box = await screen.findByRole("dialog", { name: "The patient also wrote" });
    expect(
      within(box)
        .getAllByRole("listitem")
        .map((one) => one.textContent?.endsWith("“Kiwi”")),
      label,
    ).toEqual([true]);
  }
});

test("a box without a label of its own has the words beside it on the paper", async () => {
  sheetType = "MedicalHistory";
  const at = (XPos: number) => ({ XPos, YPos: 100, Width: 200, Height: 16 });
  fields = [
    { FieldType: "StaticText", FieldName: "", FieldValue: "Any other allergy", ...at(50) },
    { ...input("misc", "Kiwi"), ...at(260) },
  ];
  await open();
  lineOf("Any other allergy");
  press("Mark as imported");
  await screen.findByRole("dialog", { name: "The patient also wrote" });
});

test("the same box on another sheet is none of the import's business, and one that says no asks nothing", async () => {
  fields = [input("Email", "ines@example.com"), ownBox(otherAllergies, "Kiwi")];
  await open();
  expect(screen.queryByText("Kiwi")).toBeNull();
  press("Mark as imported");
  await atList();
  cleanup();
  history.replaceState(null, "", "/patients/912/forms?Import=7");
  sheetType = "MedicalHistory";
  fields = [ownBox(otherAllergies, "none")];
  await open();
  press("Mark as imported");
  await atList();
  expect(saves()).toHaveLength(2);
});

test("a form with nothing new is marked as imported", async () => {
  fields = [input("Email", "ines@example.com")];
  await open();
  press("Mark as imported");
  await atList();
  expect(saves()[0]?.body).toEqual({ Source: "Sheet", SheetNum: 7, IsImported: true });
});

test("who of the family kept an address of their own is named, where the server says so", async () => {
  chart = { ...chart, Members: [...chart.Members, { ...person, PatNum: 913, FName: "Ben" }] };
  kept = { MembersNotChanged: [913, 999] };
  await open();
  press("Import 1 answer");
  await atList();
  expect(await screen.findByText(/^Imported\. Kept as it was: Ben \w+, #999, Address$/)).toBeTruthy();
});

test("typed insurance: the subscriber is chosen, and it goes to the pending insurance before the rest", async () => {
  const given = { SubscriberNameF: "Grandma", SubscriberID: "EX-4711", CarrierName: "Made-up Dental" };
  fields = [...fields, ...Object.entries(given).map(([name, value]) => input(`ins1${name}`, value))];
  await open();
  screen.getByText(/The form has insurance that the chart doesn't have/);
  fireEvent.click(within(lineOf("Subscriber in the chart")).getByRole("button"));
  const select = await within(lineOf("Subscriber in the chart")).findByRole<HTMLSelectElement>("combobox");
  const ines = [...select.options].find((one) => one.text === "Ines Demo")?.value;
  fireEvent.change(select, { target: { value: ines } });
  await screen.findByText(/It goes to the patient's pending insurance/);
  expect(screen.queryByText(/The form has insurance that the chart doesn't have/)).toBeNull();
  await expectNoAxeFaults();
  press("Import 2 answers");
  await atList();
  const posted = asked.filter(({ path }) => path.endsWith("/inspendings"));
  expect(posted.map(({ body }) => body)).toEqual([
    {
      ...{ PatNum: 912, PatNumSubscriber: 912, Ordinal: 1, Relationship: "Self" },
      ...{ CarrierName: "Made-up Dental", SubscriberID: "EX4711" },
    },
  ]);
  expect(saves()[0]?.body).toHaveProperty("IsImported", true);
});
