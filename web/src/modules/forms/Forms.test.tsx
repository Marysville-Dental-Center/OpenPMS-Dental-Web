// SPDX-License-Identifier: AGPL-3.0-or-later
// The list in its frame, against made-up answers: what it shows, and how forms are added.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import { Frame } from "../../app/Frame";
import { phone, upright } from "../../app/useMedia";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";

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
const at = "2027-01-11T09:00:00-08:00";
const forms = [
  { SheetNum: 5, SheetType: "MedicalHistory", Description: "Medical History", ShowInTerminal: 1 },
  { EFormNum: 5, Status: "Filled", Description: "Registration", DateTimeSubmitted: at },
  { DocNum: 5, Description: "Old chart", DocCategory: 41 },
].map((row) => ({ DateTime: at, DateTEdited: at, ...row }));
const field = (SheetDefNum: number, FieldType: string, more: object) => ({
  SheetDefNum,
  FieldType,
  FieldName: "",
  FieldValue: "",
  ...more,
});
const lists: Record<string, unknown[]> = {
  Defs: [{ DefNum: 41, Category: "ImageCats", ItemOrder: 0, ItemName: "Forms", ItemValue: "", IsHidden: false }],
  Prefs: [{ PrefNum: 1, PrefName: "PatientFormsShowConsent", ValueString: "1" }],
  SheetDefs: [
    { SheetDefNum: 71, Description: "Sample consent", SheetType: "Consent" },
    { SheetDefNum: 72, Description: "Registration", SheetType: "PatientForm" },
  ],
  SheetFieldDefs: [
    field(71, "Grid", { FieldName: "ProcsWithFee" }),
    field(71, "StaticText", { FieldValue: "On [apptDateMonthSpelled]" }),
  ],
  EFormDefs: [{ EFormDefNum: 81, Description: "Privacy notice" }],
};
const procedure = (ProcNum: number, ProcDate: string) => ({
  ProcNum,
  ProcDate,
  ProcStatus: "TP",
  ProcCode: "EX001",
  Description: "Sample filling",
  ToothNum: "19",
  Surf: "B",
  ProcFee: 180,
});
const appointment = (AptNum: number, AptDateTime: string) => ({
  AptNum,
  AptDateTime,
  AptStatus: "Scheduled",
  ProcDescript: "Crown",
});

let granted: string[];
let records: { Procedures: unknown[]; Appointments: unknown[] };
let openingIs: number;
/** What the next forms for the kiosk get in place of an answer. */
let troubles: ("lost" | [number, string])[];
let asked: { method: string; path: string; body: Record<string, unknown> | undefined; key: string | null }[];
const made = () => asked.filter(({ path }) => path === "/sheets/SaveNew");
const filled = () => asked.filter(({ path }) => path === "/sheets/Fill").map(({ body }) => body);
const wasAsked = (path: string) => asked.some((one) => one.path.startsWith(path));

async function serve(
  address: string,
  { method = "GET", body, headers }: { method?: string; body?: string; headers?: HeadersInit } = {},
) {
  const say = (status: number, answer: unknown) =>
    new Response(JSON.stringify(answer), { status, headers: { "Content-Type": "application/json" } });
  const no = (status: number, code: string) =>
    say(status, { type: "about:blank", title: "It went wrong", status, code });
  const path = address.replace("/api/v1", "");
  const given = body ? JSON.parse(body) : undefined;
  asked.push({ method, path, body: given, key: new Headers(headers).get("Idempotency-Key") });
  const [plain = ""] = path.split("?");
  if (plain === "/app/session") return say(200, session);
  if (plain === "/auth/me") return say(200, { Permissions: granted.map((PermType) => ({ PermType })) });
  if (plain === "/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (plain === "/patients/Search")
    return say(200, { Items: [{ PatNum: 912, LName: "Demo", FName: "Ines", PatStatus: "Patient" }], HasMore: false });
  if (plain === "/referencedata") {
    const names = new URL(address, "http://x").searchParams.get("Lists")?.split(",") ?? [];
    return say(200, {
      Items: names.map((Name) => ({ Name, Version: "1", Rows: lists[Name] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  }
  if (plain === "/accountmodules/912") return openingIs === 200 ? say(200, {}) : no(openingIs, "patient_archived");
  if (plain === "/patients/912/Forms") return say(200, { PatNum: 912, Forms: forms, Covers: { PatNums: [912] } });
  if (plain === "/patients/912/RecordsForSheet") return say(200, { PatNum: 912, ...records });
  if (plain === "/sheets/Fill")
    return say(200, { Sheet: { PatNum: 912, SheetDefNum: given.SheetDefNum }, Fields: [], Grids: [] });
  if (plain === "/sheets/SaveNew") {
    const trouble = troubles.shift();
    if (trouble === "lost") throw new TypeError("Failed to fetch");
    if (trouble) return no(...trouble);
    return say(200, { SheetNums: given.Sheets.map((_: unknown, index: number) => 90 + index) });
  }
  return no(404, "not_found");
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2027-01-12T17:05:30Z") });
  granted = ["AccountModule"];
  records = {
    Procedures: [procedure(3, "2026-06-18"), procedure(4, "2026-12-17")],
    Appointments: [appointment(8, "2027-01-12T10:00:00-08:00"), appointment(9, "2027-02-01T10:00:00-08:00")],
  };
  openingIs = 200;
  troubles = [];
  asked = [];
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal(
    "EventSource",
    class {
      addEventListener() {}
      close() {}
    },
  );
  history.replaceState(null, "", "/patients/912/forms");
});
afterEach(() => {
  act(() => setSession(null));
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function open() {
  render(<Frame />);
  await screen.findByRole("heading", { level: 1, name: "Forms" });
}
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const panelOf = (name: string) => screen.findByRole("complementary", { name });
/** The panel Add Sheet with these chosen. */
async function choose(...names: string[]) {
  await open();
  await screen.findByText("Old chart");
  press("Add Sheet");
  const panel = await panelOf("Add Sheet");
  for (const name of names) fireEvent.click(await within(panel).findByRole("checkbox", { name }));
  return panel;
}

test("the list after the opening, the filter, and what one chose is kept", async () => {
  await open();
  await screen.findByText("Medical History");
  const order = asked.map(({ path }) => path).filter((path) => /accountmodules|912\/Forms/.test(path));
  expect(order).toEqual(["/accountmodules/912?Entries=false", "/patients/912/Forms"]);
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("radio", { name: "eForms" }));
  expect(screen.queryByText("Medical History")).toBeNull();
  screen.getByText("Registration");
  await waitFor(() =>
    expect(asked.find(({ path }) => path === "/userodprefs/Set")?.body).toEqual({
      Items: [{ FkeyType: "PatientFormsView", ValueString: "Show=2;Sort=0" }],
    }),
  );
});

test("Import leads to the answers of a sheet, and to those of an eForm", async () => {
  forms.push({ ...forms[0], SheetNum: 6, Description: "Sent in", ShowInTerminal: 0, DateTimeSubmitted: at } as never);
  try {
    await open();
    const importOf = async (text: string) =>
      within((await screen.findByText(text)).closest("[role=row]") as HTMLElement).getByRole("button", {
        name: "Import",
      });
    expect((await importOf("Registration")).getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(await importOf("Sent in"));
    await waitFor(() => expect(location.search).toBe("?Import=6"));
    await screen.findByRole("heading", { level: 1, name: "Import" });
  } finally {
    forms.pop();
  }
});

test("a form that was just made comes selected", async () => {
  history.replaceState(null, "", "/patients/912/forms?Selected=5");
  await open();
  const row = async (text: string) => (await screen.findByText(text)).closest("[role=row]");
  expect((await row("Medical History"))?.getAttribute("aria-selected")).toBe("true");
  // The eForm and the scanned one have the same number.
  for (const other of ["Registration", "Old chart"])
    expect((await row(other))?.getAttribute("aria-selected")).toBe("false");
  fireEvent.pointerDown((await row("Old chart")) as Element, { pointerType: "mouse", button: 0 });
  expect((await row("Medical History"))?.getAttribute("aria-selected")).toBe("false");
});

test("when the patient can't be opened nothing is read of the forms", async () => {
  openingIs = 403;
  await open();
  await screen.findByText("This patient is archived");
  cleanup();
  granted = ["AppointmentsModule"];
  await open();
  await screen.findByText("You may not do this");
  expect(wasAsked("/patients/912/Forms")).toBe(false);
});

test("several go to the kiosk in one save, each filled with what it asks for", async () => {
  const panel = await choose("Registration", "Sample consent");
  within(panel).getByText("One at a time is filled here. Several go to the kiosk.");
  await expectNoAxeFaults(panel);
  press("To Kiosk");
  const procedures = await panelOf("Procedures for the sheet");
  await expectNoAxeFaults(procedures);
  // The test shows no rows of a list that begins at its end: all at once.
  fireEvent.click(await within(procedures).findByRole("checkbox"));
  press("OK");
  const visits = await panelOf("Appointment for the sheet");
  fireEvent.click(within(visits).getByRole("button", { name: "02/01/2027 10:00 AM, Scheduled, Crown" }));
  await screen.findByText("2 forms are in the kiosk");
  expect(filled()).toEqual([
    { SheetDefNum: 72, PatNum: 912 },
    { SheetDefNum: 71, PatNum: 912, ProcNums: [3, 4], AptNum: 9 },
  ]);
  expect(made().map(({ body }) => body)).toEqual([
    {
      Sheets: [72, 71].map((SheetDefNum) => ({
        Sheet: { PatNum: 912, SheetDefNum, InternalNote: "" },
        Fields: [],
        ToKiosk: true,
      })),
    },
  ]);
});

test("one is filled here: its page opens, with the only appointment taken by itself, and nothing is saved", async () => {
  records.Appointments.pop();
  await choose("Sample consent");
  press("Fill here");
  await panelOf("Procedures for the sheet");
  press("Without procedures");
  await waitFor(() =>
    expect(location.pathname + location.search).toBe("/forms/0?SheetDefNum=71&PatNum=912&AptNum=8&ProcNums="),
  );
  expect(made()).toEqual([]);
});

test("a double click fills that one here, but not while another one is ticked", async () => {
  /** As the browser does it: both clicks reach the box too. */
  const twice = (name: string) => {
    const box = screen.getByRole("checkbox", { name });
    fireEvent.click(box);
    fireEvent.click(box);
    fireEvent.doubleClick(box);
  };
  await choose("Registration");
  twice("Sample consent");
  expect(wasAsked("/patients/912/RecordsForSheet")).toBe(false);
  expect((screen.getByRole("checkbox", { name: "Registration" }) as HTMLInputElement).checked).toBe(true);
  fireEvent.click(screen.getByRole("checkbox", { name: "Registration" }));
  twice("Sample consent");
  await panelOf("Procedures for the sheet");
  press("Without procedures");
  const visits = await panelOf("Appointment for the sheet");
  fireEvent.click(within(visits).getByRole("button", { name: "02/01/2027 10:00 AM, Scheduled, Crown" }));
  await waitFor(() =>
    expect(location.pathname + location.search).toBe("/forms/0?SheetDefNum=71&PatNum=912&AptNum=9&ProcNums="),
  );
  expect(made()).toEqual([]);
});

test("no answer: the page is closed until one is there, also when the next try is refused for itself", async () => {
  const panel = await choose("Registration");
  troubles = ["lost", [500, "internal"], [429, "too_many_requests"]];
  press("To Kiosk");
  const dialog = await screen.findByRole("dialog", { name: "Send again?" });
  within(dialog).getByText(/the forms may be in the kiosk already/);
  for (const count of [2, 3, 4]) {
    fireEvent.click(await within(dialog).findByRole("button", { name: "Send again" }));
    await waitFor(() => expect(made()).toHaveLength(count));
    if (count < 4)
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Send again" }).getAttribute("aria-busy")).not.toBe("true"),
      );
  }
  await screen.findByText("1 form is in the kiosk");
  const [first, ...others] = made();
  expect(first?.key).toBeTruthy();
  expect(others).toEqual([first, first, first]);
  expect(filled()).toHaveLength(1);
  expect(panel.isConnected).toBe(false);
});

test("an eForm opens on its page", async () => {
  await open();
  await screen.findByText("Old chart");
  press("Add eForm");
  const panel = await panelOf("Add eForm");
  fireEvent.click(await within(panel).findByRole("button", { name: "Privacy notice" }));
  await waitFor(() => expect(location.search).toBe("?Is=eForm&PatNum=912&EFormDefNum=81"));
});

test.each([phone, upright])(
  "where the screen is narrow the name of a form, Import and its status come first: %s",
  async (wanted) => {
    const wide = window.matchMedia.bind(window);
    const heads = async () =>
      (await screen.findAllByRole("columnheader")).map(({ textContent }) => textContent?.trim());
    await open();
    expect((await heads()).slice(0, 5)).toEqual(["Type", "Date/Time", "Description", "Status", "Import"]);
    cleanup();
    const media = vi.spyOn(window, "matchMedia").mockImplementation((query) => {
      const list = wide(query);
      if (query === wanted) Object.defineProperty(list, "matches", { value: true });
      return list;
    });
    await open();
    expect((await heads()).slice(0, 4)).toEqual(["Description", "Import", "Status", "Type"]);
    media.mockRestore();
  },
);
