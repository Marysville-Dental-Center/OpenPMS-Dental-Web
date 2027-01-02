// SPDX-License-Identifier: AGPL-3.0-or-later
// The page as a person meets it, within the whole frame. It is asked by names and contents and not by places, so that it holds however the
// sections stand.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import type { Schemas } from "../../api/types";
import { Frame } from "../../app/Frame";
import { NoteTools } from "../../app/NoteTools";
import type * as Places from "../../app/places";
import { upright } from "../../app/useMedia";
import { shortDate } from "../../ui/dates";
import { NoteHelp } from "../../ui/noteHelp";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
// The frame loads it when it is needed; here it is there from the beginning, so that no test waits for it.
import "./pages/account";
import { dataOf } from "./claims/testing";
import { accountOf, claim, day, entry, payment, person, procedure, rowsOf } from "./testing";

giveSizes();
vi.setConfig({ testTimeout: 20_000 });

const members = [person(912, "Anna"), person(913, "Ben")];
const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Front Desk" },
  EndsAt: "2027-03-10T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};

/** As if the page of the Service Date View Window were there. */
const isThere = vi.hoisted(() => ({ window: false }));
vi.mock("../../app/places", async (original) => {
  const places = await original<typeof Places>();
  return {
    ...places,
    isBuilt: (id: string) => (id === "service-dates" ? isThere.window : places.isBuilt(id)),
  };
});

type Say = (status: number, body?: unknown) => Response;
/** What the module's own request answers. */
let module: (PatNum: number, say: Say, query: URLSearchParams) => Response;
let asked: { name: string; query: URLSearchParams; isBackground: boolean }[] = [];
/** What was kept for the person who is signed in. */
let settings: unknown[] = [];
let granted: string[];
/** The family's two notes as they are stored, and what was sent for them. */
let notes: { urgent: string; financial: string };
let isAnswerLost = false;
let noted: { name: string; body: unknown; etag: string | null }[] = [];
let planVersion: string;
/** What a save answers instead, by its name. */
let refusals: Record<string, { status: number; title: string }>;
/** What was sent for new claims. */
let made: unknown[] = [];
let rows: ReturnType<typeof rowsOf>;

const Entries = [
  procedure(1, { ToothNum: "3" }, { PatNum: 912, Balance: 100 }),
  payment(2, { PatNum: 912 }, { PatNum: 912, Balance: 60, ProcNums: [1] }),
  claim(3, {}, { PatNum: 912, Balance: 60, ProcNums: [1] }),
  entry("PayPlanCredit", { PatNum: 912, Credit: 5, Balance: 55, PayPlan: { PayPlanNum: 7, PayPlanChargeNum: 8 } }),
];
const account = (PatNum: number, query: URLSearchParams, more: Partial<Schemas["AccountModule"]> = {}) =>
  accountOf({
    PatNum,
    IsFamily: query.get("IsFamily") === "true",
    Family: { Guarantor: 912, SuperFamily: null, Members: members },
    MemberFacts: [],
    Balances: [
      { PatNum: 912, Balance: 55 },
      { PatNum: 913, Balance: 20 },
    ],
    Entries: PatNum === 912 ? Entries : [],
    Covers: { PatNums: [912, 913] },
    ...more,
  });

async function serve(
  address: string,
  { method = "GET", headers, body }: { method?: string; headers?: Record<string, string>; body?: BodyInit } = {},
) {
  const url = new URL(address, "http://x");
  const name = `${method} ${url.pathname}`;
  asked.push({ name, query: url.searchParams, isBackground: new Headers(headers).has("Openpms-Background") });
  const say: Say = (status, answer) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  if (name === "GET /app/session") return say(200, session);
  if (name === "GET /api/v1/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (name === "GET /api/v1/auth/me") return say(200, { Permissions: granted.map((PermType) => ({ PermType })) });
  if (name === "GET /api/v1/referencedata")
    return say(200, {
      Items: (url.searchParams.get("Lists") ?? "")
        .split(",")
        .map((Name) => ({ Name, Version: "1", Rows: rows[Name as keyof typeof rows] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  if (name === "POST /api/v1/userodprefs/Set") {
    settings.push(JSON.parse(String(body)));
    return say(204);
  }
  if (name === "POST /api/v1/patients/Search")
    return say(200, {
      Items: members.map((one) => ({ ...one, Guarantor: 912, Age: 40 })),
      HasMore: false,
      ServerDateTime: new Date().toISOString(),
    });
  const ofClaim = name === "GET /api/v1/claims/3/Edit";
  if (ofClaim) return say(200, { ...dataOf(), ClaimNum: 3 });
  const versioned = (answer: unknown) =>
    new Response(JSON.stringify(answer), { headers: { "Content-Type": "application/json", ETag: '"n1"' } });
  if (name === "GET /api/v1/patients/912") return versioned({ PatNum: 912, FamFinUrgNote: notes.urgent });
  if (name === "GET /api/v1/patientnotes/912") return versioned({ PatNum: 912, FamFinancial: notes.financial });
  if (name === "PUT /api/v1/patients/912" || name === "POST /api/v1/patientnotes/912/FamilyFinancial") {
    const sent = JSON.parse(String(body));
    noted.push({ name, body: sent, etag: new Headers(headers).get("If-Match") });
    notes = { urgent: sent.FamFinUrgNote ?? notes.urgent, financial: sent.FamFinancial ?? notes.financial };
    if (isAnswerLost) throw new TypeError("no answer");
    return say(200, { PatNum: 912 });
  }
  if (name === "GET /api/v1/popups/ByFamily") return say(200, { Items: [] });
  if (name === "GET /api/v1/claimprocs") {
    // Two answers, although more were asked for.
    const isFirst = url.searchParams.get("Offset") === "0";
    const Items = [{ ProcNum: 1, InsSubNum: isFirst ? 71 : 72, Status: "Estimate" }];
    return say(200, { Items, Next: isFirst ? "/claimprocs?Offset=1" : null });
  }
  if (name === "GET /api/v1/patients/912/InsPlansToChoose")
    return say(200, {
      PatNum: 912,
      PatPlans: [{ PatPlanNum: 1, Ordinal: 1, InsSubNum: 71, Relationship: "Spouse" }],
      InsSubs: [
        {
          InsSubNum: 71,
          PlanNum: 61,
          SubscriberName: { LName: "Demo", FName: "Jon" },
          CarrierName: "Example Dental",
          DateEffective: "2024-01-01",
          DateTerm: null,
          IsOfPatient: true,
          IsPlanGone: false,
        },
      ],
    });
  if (name === "POST /api/v1/claims/FromProcedures") {
    made.push(JSON.parse(String(body)));
    return say(200, { Claims: [{ ClaimNum: 3 }], Messages: [] });
  }
  if (name === "GET /api/v1/payplans/7/Edit") return say(200, { WholeETag: planVersion });
  if (name === "POST /api/v1/payplancharges/Delete") {
    made.push(JSON.parse(String(body)));
    return say(200, { Deleted: [], NotDeleted: [{ PayPlanChargeNum: 8, Reason: "HasPayments" }] });
  }
  const refused = refusals[name];
  if (name.startsWith("POST /api/v1/orthocases")) {
    made.push(name);
    return refused ? say(refused.status, problem(refused.status, "refused", refused)) : say(200, { Warnings: [] });
  }
  if (name.startsWith("POST /api/v1/statements")) {
    made.push([name.replace("POST /api/v1/statements", ""), JSON.parse(String(body))]);
    if (refused) return say(refused.status, problem(refused.status, "refused", refused));
    return say(200, { StatementNum: 5 });
  }
  if (name === "GET /api/v1/adjustments/NewEdit") {
    const Patients = [{ PatNum: 912, Guarantor: 912, PriProv: null, ClinicNum: null }];
    return say(200, {
      PatNum: 912,
      Adjustment: null,
      RowETag: null,
      Procedure: null,
      Splits: [],
      PayPlanNums: [],
      Patients,
    });
  }
  const PatNum = /accountmodules\/(\d+)$/.exec(name)?.[1];
  return PatNum ? module(Number(PatNum), say, url.searchParams) : say(204);
}

class Stream extends EventTarget {
  static last: Stream | undefined;
  constructor() {
    super();
    Stream.last = this;
  }
  close() {}
  say(name: string, data: unknown) {
    act(() => void this.dispatchEvent(new MessageEvent(name, { data: JSON.stringify(data) })));
  }
}

beforeEach(() => {
  notes = { urgent: "Call first", financial: "Pays on Fridays" };
  noted = [];
  planVersion = '"p1"';
  isAnswerLost = false;
  asked = [];
  settings = [];
  made = [];
  refusals = {};
  granted = ["AccountModule"];
  rows = rowsOf();
  module = (PatNum, say, query) => say(200, account(PatNum, query));
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
  setSession(null);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const open = (address: string) => {
  window.history.replaceState(null, "", address);
  render(<Frame />);
};
const list = (name: string) => screen.findByRole("grid", { name });
const ledger = () => screen.findByRole("treegrid", { name: "Patient Account" });
const show = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
/** The dates stand below their button, which says which days show. */
const dates = () => fireEvent.click(screen.getByRole("button", { name: /^(From|Until|All Dates|\d)/ }));
const row = (grid: HTMLElement, text: string | RegExp) =>
  within(grid).getByText(text).closest<HTMLElement>('[role="row"]') as HTMLElement;
const selected = (grid: HTMLElement) =>
  within(grid)
    .queryAllByRole("row", { selected: true })
    .map((one) => one.textContent ?? "");
const problem = (status: number, code: string, more = {}) => ({
  type: "about:blank",
  title: "No",
  status,
  code,
  ...more,
});
const reads = () => asked.filter(({ name }) => name.includes("accountmodules"));
/** As a mouse does it. */
const press = (element: HTMLElement, how = {}) => {
  fireEvent.pointerDown(element, { pointerType: "mouse", button: 0, ...how });
  fireEvent.pointerUp(window);
  fireEvent.click(element, how);
};

test("axe finds nothing in the whole page", async () => {
  rows = rowsOf({ prefs: { OrthoEnabled: "1", OrthoBandingCodes: "T1", ShowFeatureSuperfamilies: "1" } });
  const Family = { Guarantor: 912, SuperFamily: 912, Members: members };
  const ProblemProcs = [
    { ClaimNum: 3, ProcNum: 9, ProcDate: day, CodeNum: 1, ToothNum: "4", Surf: "", ProcStatus: "TP" as const },
  ];
  module = (PatNum, say, query) => say(200, account(PatNum, query, { Family, ProblemProcs }));
  open("/patients/912/account");
  await ledger();
  await expectNoAxeFaults();
});

test("one reads, chooses the whole family, goes to a member and back", async () => {
  open("/patients/912/account");
  const grid = await ledger();
  expect(within(grid).getByText("Made-up filling")).toBeTruthy();
  expect(screen.getByText("$1,164.30")).toBeTruthy();

  fireEvent.click(await screen.findByRole("link", { name: /^Entire Family/ }));
  await waitFor(() => expect(reads().at(-1)?.query.get("IsFamily")).toBe("true"));
  // Two people have entries, so each says whose it is.
  await waitFor(() =>
    expect(screen.getByRole("link", { name: /^Entire Family/ }).getAttribute("aria-current")).toBe("true"),
  );
  expect(window.location.search).toBe("?family=1");

  fireEvent.click(await screen.findByRole("link", { name: /^Sample, Ben/ }));
  expect(await screen.findByText("No entries yet")).toBeTruthy();
  expect(window.location.pathname + window.location.search).toBe("/patients/913/account");

  fireEvent.click(await screen.findByRole("link", { name: /^Sample, Anna/ }));
  expect(await screen.findByText("Made-up filling")).toBeTruthy();
});

test("on an upright tablet the name stands with the description instead of in a column", async () => {
  const wide = window.matchMedia.bind(window);
  const media = vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    const list = wide(query);
    if (query === upright) Object.defineProperty(list, "matches", { value: true });
    return list;
  });
  const both = [...Entries, payment(9, { PatNum: 913 }, { PatNum: 913, Balance: 35 })];
  module = (PatNum, say, query) => say(200, account(PatNum, query, { Entries: both }));
  open("/patients/912/account?family=1");
  const grid = await ledger();
  await waitFor(() => expect(within(grid).getAllByText(/Ben$/).length).toBe(1));
  const heads = within(grid)
    .getAllByRole("columnheader")
    .map((one) => one.textContent);
  expect(heads).toContain("Balance");
  expect(heads).not.toContain("Patient");
  media.mockRestore();
});

test("there the account by date of service keeps what is still open in view, with the name below the words", async () => {
  const wide = window.matchMedia.bind(window);
  const media = vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    const list = wide(query);
    if (query === upright) Object.defineProperty(list, "matches", { value: true });
    return list;
  });
  // As the server gives a day that is still open: what was paid stands below its procedure.
  const day = "2027-03-09";
  const row = { ServiceDate: day, PatNum: 913, ProvNum: 91, ProcNum: 1, CodeNum: 1 };
  const ServiceDateView = {
    Items: [
      {
        ...row,
        RowType: "Procedure" as const,
        TransDate: day,
        Description: "EX001-Filling",
        Charge: 1310,
        Credit: 0,
        InsBal: 0,
        AcctBal: 210,
      },
      {
        ...row,
        RowType: "Attached" as const,
        Type: "InsPayment" as const,
        TransDate: day,
        Description: "InsPay- Insurance Check",
        Charge: 0,
        Credit: 1100,
      },
      { RowType: "DayTotal" as const, ServiceDate: day, Charge: 1310, Credit: 1100, InsBal: 0, AcctBal: 210 },
      { RowType: "OverallTotal" as const, Charge: 1310, Credit: 1100, InsBal: 0, AcctBal: 210 },
    ],
  };
  module = (PatNum, say, query) =>
    say(200, account(PatNum, query, query.get("Parts")?.includes("ServiceDateView") ? { ServiceDateView } : {}));
  open("/patients/912/account?family=1");
  await ledger();
  fireEvent.click(screen.getByRole("button", { name: "Service Date View" }));
  const grid = await list("Service Date View");
  expect((await within(grid).findByText("InsPay- Insurance Check")).textContent).toBe("InsPay- Insurance CheckBen");
  const heads = within(grid)
    .getAllByRole("columnheader")
    .map((one) => one.textContent);
  expect(heads).toEqual(expect.arrayContaining(["InsBal", "AcctBal"]));
  expect(heads).not.toContain("Prov");
  expect(heads).not.toContain("Patient");
  media.mockRestore();
});

test("Service Date View Window leads to its page once that is there, with the patient or the family as chosen here", async () => {
  const opened = vi.spyOn(window, "open").mockReturnValue(null);
  const entry = async () => {
    await ledger();
    fireEvent.click(screen.getByRole("button", { name: "More for Statement" }));
    return screen.findByRole("menuitem", { name: /Service Date View Window/ });
  };
  open("/patients/912/account?family=1");
  expect((await entry()).getAttribute("aria-disabled")).toBe("true");
  cleanup();
  isThere.window = true;
  open("/patients/912/account?family=1");
  fireEvent.click(await entry());
  expect(opened.mock.calls[0]?.[0]).toBe("/patients/912/service-dates?family=1");
  cleanup();
  open("/patients/912/account");
  fireEvent.click(await entry());
  expect(opened.mock.calls[1]?.[0]).toBe("/patients/912/service-dates");
  opened.mockRestore();
  isThere.window = false;
});

test("Delete Charge of a payment plan asks, and says what stayed; a plan that changed meanwhile keeps its charges", async () => {
  granted = [...granted, "PayPlanEdit"];
  open("/patients/912/account");
  const grid = await ledger();
  const remove = async () => {
    press(row(grid, /Payment Plan|PayPln/));
    fireEvent.contextMenu(row(grid, /Payment Plan|PayPln/));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete Charge" }));
    return screen.findByRole("dialog", { name: "Delete this charge?" });
  };
  let dialog = await remove();
  planVersion = '"p2"';
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
  await screen.findByText(/^Someone else changed the plan while the question stood here/);
  expect(made).toEqual([]);
  dialog = await remove();
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
  await screen.findByText("Cannot delete charges with payments attached.");
  expect(made).toEqual([{ PayPlanChargeNums: [8] }]);
});

test("notes keep their lines, whichever way these end", async () => {
  module = (PatNum, say, query) => {
    const answer = account(PatNum, query);
    return say(200, { ...answer, PatientNote: { ...answer.PatientNote, FamFinancial: "Mixed\r\nline\rends" } });
  };
  open("/patients/912/account");
  expect((await screen.findByRole("region", { name: "Family Financial Notes" })).textContent).toBe("Mixed\nline\nends");
});

const withNotes = () => {
  module = (PatNum, say, query) => {
    const Members = [{ ...person(912, "Anna"), FamFinUrgNote: notes.urgent }, person(913, "Ben")];
    const Family = { Guarantor: 912, SuperFamily: null, Members };
    const answer = account(PatNum, query, { Family });
    return say(200, { ...answer, PatientNote: { ...answer.PatientNote, FamFinancial: notes.financial } });
  };
};
const writing = async (name: string) => {
  fireEvent.click(await screen.findByRole("button", { name: `Edit ${name}` }));
  return screen.getByLabelText(name) as HTMLTextAreaElement;
};

test("a quick note goes into a financial note, and looking for it doesn't count as leaving the field", async () => {
  withNotes();
  Object.assign(rows, {
    QuickPasteCats: [
      { QuickPasteCatNum: 1, Description: "Visits", ItemOrder: 0, DefaultForTypes: "" },
      { QuickPasteCatNum: 2, Description: "Money", ItemOrder: 1, DefaultForTypes: "20" },
    ],
    QuickPasteNotes: [
      { QuickPasteNoteNum: 1, QuickPasteCatNum: 2, ItemOrder: 0, Abbreviation: "pm", Note: "Pays on Mondays" },
    ],
  });
  window.history.replaceState(null, "", "/patients/912/account");
  render(
    <NoteHelp value={NoteTools}>
      <Frame />
    </NoteHelp>,
  );
  const field = await writing("Family Financial Notes");
  const section = screen.getByRole("region", { name: "Family Financial Notes, being written" });
  fireEvent.click(within(section).getByRole("button", { name: /^Insert/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Insert Quick Paste Note/ }));
  const box = await screen.findByRole("dialog", { name: "Quick Paste Notes" });
  expect(section.contains(box)).toBe(true);
  // Beside the words in it, where nothing takes the focus but what is around it.
  fireEvent.blur(await within(box).findByRole("combobox", { name: "Search Quick Paste Notes" }), {
    relatedTarget: box.closest("[tabindex]"),
  });
  fireEvent.click(within(box).getByRole("option", { name: /Pays on Mondays/ }));
  await waitFor(() => expect(field.value).toContain("Pays on Mondays"));
  expect(field.isConnected).toBe(true);
  expect(noted).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "Save Family Financial Notes" }));
  await waitFor(() => expect(noted).toHaveLength(1));
  expect(noted[0]?.body).toEqual({ FamFinancial: expect.stringContaining("Pays on Mondays") });
});

test("the two notes are the guarantor's whoever is open: leaving the field saves, and only what was changed goes out", async () => {
  withNotes();
  open("/patients/913/account");
  const urgent = await writing("Fam Urgent Fin Note");
  expect(document.activeElement).toBe(urgent);
  // Nothing was changed.
  fireEvent.blur(urgent);
  await screen.findByRole("button", { name: "Edit Fam Urgent Fin Note" });
  expect(noted).toEqual([]);
  const again = await writing("Fam Urgent Fin Note");
  fireEvent.change(again, { target: { value: "" } });
  fireEvent.blur(again);
  await waitFor(() => expect(noted).toHaveLength(1));
  expect(noted[0]).toEqual({ name: "PUT /api/v1/patients/912", body: { FamFinUrgNote: "" }, etag: '"n1"' });
  const financial = await writing("Family Financial Notes");
  fireEvent.change(financial, { target: { value: "Pays on Mondays" } });
  fireEvent.click(screen.getByRole("button", { name: "Save Family Financial Notes" }));
  await waitFor(() => expect(noted).toHaveLength(2));
  expect(noted[1]).toEqual({
    name: "POST /api/v1/patientnotes/912/FamilyFinancial",
    body: { FamFinancial: "Pays on Mondays" },
    etag: '"n1"',
  });
  expect((await screen.findByRole("region", { name: "Family Financial Notes" })).textContent).toBe("Pays on Mondays");
});

test("a colleague has written in the note meanwhile: nothing is sent, theirs shows, and Save mine puts one's own in its place", async () => {
  withNotes();
  open("/patients/912/account");
  const field = await writing("Family Financial Notes");
  fireEvent.change(field, { target: { value: "Pays on Mondays" } });
  notes.financial = "Pays in cash";
  fireEvent.click(screen.getByRole("button", { name: "Save Family Financial Notes" }));
  await screen.findByText(/^Someone else changed this note meanwhile\. Stored now: Pays in cash/);
  expect(noted).toEqual([]);
  expect(field.value).toBe("Pays on Mondays");
  await expectNoAxeFaults(document.body);
  fireEvent.click(screen.getByRole("button", { name: "Save Family Financial Notes" }));
  await waitFor(() => expect(noted.map((one) => one.body)).toEqual([{ FamFinancial: "Pays on Mondays" }]));
});

test("the answer to the save of a note got lost: saving again finds one's own text there and is done", async () => {
  withNotes();
  open("/patients/912/account");
  const field = await writing("Family Financial Notes");
  fireEvent.change(field, { target: { value: "Pays on Mondays" } });
  isAnswerLost = true;
  fireEvent.click(screen.getByRole("button", { name: "Save Family Financial Notes" }));
  await screen.findByText(/^No answer came/);
  fireEvent.click(screen.getByRole("button", { name: "Save Family Financial Notes" }));
  expect((await screen.findByRole("region", { name: "Family Financial Notes" })).textContent).toBe("Pays on Mondays");
  expect(screen.queryByText(/Someone else/)).toBeNull();
  expect(noted).toHaveLength(1);
});

test("a claim brings its procedures along, and with Ctrl one lets go of a single row", async () => {
  open("/patients/912/account");
  const grid = await ledger();
  press(row(grid, /Pri Claim/));
  await waitFor(() => expect(selected(grid)).toHaveLength(2));
  press(row(grid, /Made-up filling/), { ctrlKey: true });
  await waitFor(() => expect(selected(grid)).toHaveLength(1));
  expect(selected(grid)[0]).toContain("Pri Claim");
});

test("by keyboard: the arrows select with what belongs to it, Enter says that it isn't there yet", async () => {
  open("/patients/912/account");
  const grid = await ledger();
  grid.focus();
  fireEvent.keyDown(grid, { key: "End" });
  fireEvent.keyDown(grid, { key: "ArrowUp" });
  await waitFor(() => expect(selected(grid)).toHaveLength(2));
  fireEvent.keyDown(grid, { key: "Enter" });
  expect(await screen.findByText('Claim: You need the permission "Claim View".')).toBeTruthy();
});

test("an address can name a claim", async () => {
  open("/patients/912/account?claim=3");
  const grid = await ledger();
  await waitFor(() => expect(selected(grid)).toHaveLength(2));
});

test("a claim opens and shows its amounts, and filters leave only their kind", async () => {
  granted = ["AccountModule", "ClaimView"];
  open("/patients/912/account");
  const grid = await ledger();
  show("Claims");
  await waitFor(() => expect(screen.queryByText("Made-up filling")).toBeNull());
  const filteredGrid = await ledger();
  filteredGrid.focus();
  fireEvent.keyDown(filteredGrid, { key: "End" });
  fireEvent.keyDown(filteredGrid, { key: "ArrowRight" });
  const table = await screen.findByRole("table", { name: "Procedures of this claim" });
  expect(row(filteredGrid, /Pri Claim/).getAttribute("aria-expanded")).toBe("true");
  expect(within(table).getByRole("row", { name: /^Totals/ }).textContent).toBe(
    "Totals159.25159.250.00127.400.000.00159.25",
  );
  expect(screen.getByRole("button", { name: "Attachments" }).getAttribute("aria-disabled")).toBe("true");
  await expectNoAxeFaults();
  show("Statements");
  expect(await screen.findByText("No entries under Statements.")).toBeTruthy();
  expect(grid).toBeTruthy();
});

test("from the opened claim to its page, where the payment is open already", async () => {
  granted = ["AccountModule", "ClaimView", "ClaimSentEdit", "InsPayCreate"];
  open("/patients/912/account");
  const grid = await ledger();
  show("Claims");
  await waitFor(() => expect(screen.queryByText("Made-up filling")).toBeNull());
  const claims = await ledger();
  claims.focus();
  fireEvent.keyDown(claims, { key: "End" });
  fireEvent.keyDown(claims, { key: "ArrowRight" });
  fireEvent.click(await screen.findByRole("button", { name: "Enter payment" }));
  expect(await screen.findByRole("table", { name: "Payment by procedure" })).toBeTruthy();
  expect(`${window.location.pathname}${window.location.search}`).toBe("/claims/3?enter=payment");
  expect(grid).toBeTruthy();
});

test.each([
  ["Select Attachment", "image"],
  ["Paste Attachment(s)", "paste"],
  ["View Attachments", "attachments"],
])("%s in the menu of a claim's row goes to the claim with them", async (name, enter) => {
  // What can't be done says why, in its name as well.
  const named = (text: string) => text.startsWith(name);
  granted = ["AccountModule", "ClaimView", "ClaimSentEdit"];
  const pushed = vi.spyOn(window.history, "pushState");
  open("/patients/912/account");
  const grid = await ledger();
  fireEvent.contextMenu(row(grid, /Made-up filling/));
  expect((await screen.findByRole("menuitem", { name: named })).getAttribute("aria-disabled")).toBe("true");
  fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
  fireEvent.contextMenu(row(grid, /Pri Claim/));
  fireEvent.click(await screen.findByRole("menuitem", { name: named }));
  await waitFor(() => expect(pushed.mock.calls.map((one) => String(one[2]))).toContain(`/claims/3?enter=${enter}`));
  pushed.mockRestore();
});

test("a claim opened without the permission names it", async () => {
  open("/patients/912/account");
  const grid = await ledger();
  grid.focus();
  fireEvent.keyDown(grid, { key: "End" });
  fireEvent.keyDown(grid, { key: "ArrowUp" });
  fireEvent.keyDown(grid, { key: "ArrowRight" });
  await waitFor(() => expect(row(grid, /Pri Claim/).getAttribute("aria-expanded")).toBe("true"));
  expect(within(grid).getByText(/Claim View/)).toBeTruthy();
  expect(asked.filter(({ name }) => name.includes("/claims/"))).toEqual([]);
});

test("the menu of a row and the one for what is selected are the same", async () => {
  open("/patients/912/account");
  const grid = await ledger();
  const texts = () => screen.getAllByRole("menuitem").map((one) => one.textContent ?? "");
  fireEvent.contextMenu(row(grid, /Made-up filling/));
  await screen.findByRole("menu");
  const ofRow = texts();
  expect(ofRow.slice(0, 2).join()).toMatch(/^Add Adjustment.*Refund/);
  expect(ofRow.slice(-2).join()).toMatch(/Copy Cell Text.*Copy Rows/);
  fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
  fireEvent.click(screen.getByRole("button", { name: "More for the entries" }));
  await screen.findByRole("menu");
  expect(texts()).toEqual(ofRow.slice(0, -2));
});

const adjust = async () => {
  fireEvent.click(screen.getByRole("button", { name: "More actions" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Adjustment" }));
};

test("Adjustment is for the procedure that is selected, or else for the patient", async () => {
  granted = ["AccountModule", "AdjustmentCreate", "ProcCompleteAddAdj"];
  open("/patients/912/account");
  const grid = await ledger();
  const begun = () =>
    asked.filter(({ name }) => name.endsWith("/adjustments/NewEdit")).map(({ query }) => Object.fromEntries(query));
  await adjust();
  await waitFor(() => expect(begun()).toEqual([{ PatNum: "912" }]));
  expect(await screen.findByRole("complementary", { name: "Edit Adjustment" })).toBeTruthy();
  press(row(grid, /Made-up filling/), { ctrlKey: true });
  await waitFor(() => expect(selected(grid)).toHaveLength(1));
  await adjust();
  await waitFor(() => expect(begun()).toHaveLength(2));
  expect(begun()[1]).toMatchObject({ PatNum: "912", ProcNum: expect.stringMatching(/^\d+$/) });
});

test("an adjustment of anything but a procedure is refused in words", async () => {
  granted = ["AccountModule", "AdjustmentCreate"];
  open("/patients/912/account");
  const grid = await ledger();
  press(row(grid, /Pri Claim/));
  await waitFor(() => expect(selected(grid)).toHaveLength(2));
  await adjust();
  expect(await screen.findByText("You can only select procedures.")).toBeTruthy();
  expect(asked.filter(({ name }) => name.endsWith("/adjustments/NewEdit"))).toEqual([]);
});

test("a procedure older than one may adjust says so, and no panel opens", async () => {
  granted = ["AccountModule", "AdjustmentCreate"];
  open("/patients/912/account");
  const grid = await ledger();
  press(row(grid, /Made-up filling/), { ctrlKey: true });
  await waitFor(() => expect(selected(grid)).toHaveLength(1));
  await adjust();
  expect(await screen.findByText(/^Adjustment: You need the permission/)).toBeTruthy();
  expect(asked.filter(({ name }) => name.endsWith("/adjustments/NewEdit"))).toEqual([]);
});

const insured = (PatNum: number, say: Say, query: URLSearchParams) => {
  const Items = [
    { PatPlan: { Ordinal: 1, InsSubNum: 71 }, InsSub: { InsSubNum: 71, PlanNum: 61 }, InsPlan: { PlanNum: 61 } },
  ];
  return say(200, account(PatNum, query, { Insurance: [{ PatNum, Items }] as never }));
};

test("New Claim makes the claim of what is selected and opens it, to be kept or taken back", async () => {
  granted = ["AccountModule", "ClaimView"];
  rows = rowsOf({ prefs: { ClearinghouseDefaultDent: "1" } });
  module = insured;
  open("/patients/912/account");
  const grid = await ledger();
  press(row(grid, /Made-up filling/), { ctrlKey: true });
  await waitFor(() => expect(selected(grid)).toHaveLength(1));
  fireEvent.click(screen.getByRole("button", { name: "New Claim" }));
  expect(await screen.findByText(/^This claim was made just now/)).toBeTruthy();
  expect(made).toEqual([
    {
      PatNum: 912,
      ProcNums: [1],
      ClaimType: "P",
      Step: "Lead",
      PickMedicalClaim: true,
      Source: "Account",
      Answers: {},
    },
  ]);
  // All rows of the patient were read, however few came at once.
  expect(asked.filter(({ name }) => name.endsWith("/claimprocs")).map(({ query }) => query.get("Offset"))).toEqual([
    "0",
    "1",
  ]);
});

test("in Canada what is left of the insurance leads to the patient's insurance", async () => {
  open("/patients/912/account");
  await ledger();
  expect(screen.queryByRole("link", { name: /^Insurance Remaining/ })).toBeNull();
  cleanup();
  rows = rowsOf({ prefs: { LanguageAndRegion: "en-CA" } });
  open("/patients/912/account");
  await ledger();
  const link = await screen.findByRole("link", { name: /^Insurance Remaining/ });
  expect(link.getAttribute("href")).toBe("/patients/912/insurance");
  await expectNoAxeFaults();
});

test("without a plan no claim is made, and the reason is told", async () => {
  granted = ["AccountModule", "ClaimView"];
  rows = rowsOf({ prefs: { ClearinghouseDefaultDent: "1" } });
  open("/patients/912/account");
  await ledger();
  fireEvent.click(screen.getByRole("button", { name: "New Claim" }));
  expect(await screen.findByText("Patient does not have insurance.")).toBeTruthy();
  expect(made).toEqual([]);
});

test("Other asks for the plan and the relationship first", async () => {
  granted = ["AccountModule", "ClaimView"];
  rows = rowsOf({ prefs: { ClearinghouseDefaultDent: "1" } });
  module = insured;
  open("/patients/912/account");
  const grid = await ledger();
  press(row(grid, /Made-up filling/), { ctrlKey: true });
  await waitFor(() => expect(selected(grid)).toHaveLength(1));
  fireEvent.click(screen.getByRole("button", { name: "More for New Claim" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Other" }));
  const plans = await screen.findByRole("grid", { name: "Insurance Plans" });
  const ok = () => fireEvent.click(screen.getByRole("button", { name: "OK" }));
  ok();
  expect(await screen.findByText("Please select a plan first.")).toBeTruthy();
  press(row(plans, /Example Dental/));
  await waitFor(() => expect((screen.getByRole("radio", { name: "Spouse" }) as HTMLInputElement).checked).toBe(true));
  await expectNoAxeFaults();
  ok();
  expect(await screen.findByText(/^This claim was made just now/)).toBeTruthy();
  expect(made).toMatchObject([{ ClaimType: "Other", PlanNum: 61, InsSubNum: 71, PatRelat: "Spouse", ProcNums: [1] }]);
});

test("what is made of several opens with Enter and closes with Escape", async () => {
  const Unearned = [{ PatNum: 912, UnearnedType: 41, SplitAmt: 25 }];
  module = (PatNum, say, query) => say(200, account(PatNum, query, { Unearned }));
  open("/patients/912/account");
  await ledger();
  // A browser makes a click of Enter on a button.
  const button = screen.getByRole("button", { name: "Unearned" });
  fireEvent.click(button);
  expect(await screen.findByText("Prepayment")).toBeTruthy();
  fireEvent.keyDown(button, { key: "Escape" });
  await waitFor(() => expect(screen.queryByText("Prepayment")).toBeNull());
});

test("a plan's credit selects its plan, and the next click lets it go", async () => {
  const PayPlans = [
    { Type: "Patient" as const, PayPlanNum: 7, PatNum: 912, Guarantor: 912, Date: day, IsClosed: false },
  ];
  module = (PatNum, say, query) => say(200, account(PatNum, query, { PayPlans }));
  open("/patients/912/account");
  const grid = await ledger();
  const plans = await list("Payment Plans");
  press(row(grid, "PayPln: Production"));
  await waitFor(() => expect(selected(plans)).toHaveLength(1));
  press(row(grid, /Made-up filling/));
  await waitFor(() => expect(selected(plans)).toHaveLength(0));
});

test("dates apply at once, and with a wrong one nothing changes", async () => {
  open("/patients/912/account");
  await ledger();
  dates();
  const start = screen.getByRole("textbox", { name: "Start Date" });
  fireEvent.change(start, { target: { value: "13/45/2027" } });
  fireEvent.blur(start);
  const end = screen.getByRole("textbox", { name: "End Date" });
  fireEvent.change(end, { target: { value: "03/09/2027" } });
  fireEvent.blur(end);
  expect(window.location.search).toBe("");
  fireEvent.change(start, { target: { value: "03/01/2027" } });
  fireEvent.blur(start);
  await waitFor(() => expect(window.location.search).toBe("?from=2027-03-01&to=2027-03-09"));
  await waitFor(() => expect(reads().at(-1)?.query.get("DateFrom")).toBe("2027-03-01"));
  fireEvent.click(screen.getByRole("button", { name: "All Dates" }));
  await waitFor(() => expect(window.location.search).toBe(""));
});

test("older entries follow by themselves, above, and count as no second opening", async () => {
  let answer = (_: Response) => {};
  module = (PatNum, say, query) => {
    if (!query.has("EntriesBefore")) return say(200, account(PatNum, query, { EntriesNext: day }));
    const old = [procedure(50, { CodeNum: 2 }, { PatNum, Date: "2020-01-02", Balance: 7 })];
    const later = new Promise<Response>((done) => {
      answer = done;
    });
    setTimeout(() => answer(say(200, account(PatNum, query, { Entries: old, EntriesNext: null }))), 50);
    return later as unknown as Response;
  };
  open("/patients/912/account");
  const grid = await ledger();
  expect(screen.getByText("(older entries are being loaded)")).toBeTruthy();
  expect(await within(grid).findByText("Gum care")).toBeTruthy();
  expect(screen.queryByText("(older entries are being loaded)")).toBeNull();
  const texts = within(grid)
    .getAllByRole("row")
    .map((one) => one.textContent ?? "");
  expect(texts.findIndex((one) => one.includes("Gum care"))).toBeLessThan(
    texts.findIndex((one) => one.includes("Made-up filling")),
  );
  expect(reads().map(({ isBackground }) => isBackground)).toEqual([false, true]);
});

test("another choice reads again in the background, and lasts for the next patient", async () => {
  open("/patients/912/account");
  await ledger();
  expect(reads()[0]?.query.get("Parts")).toContain("Breakdown");
  fireEvent.click(screen.getByRole("button", { name: "More for the entries" }));
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "Show Proc Breakdowns" }));
  await waitFor(() => expect(reads().at(-1)?.query.get("Parts")).not.toContain("Breakdown"));
  expect(reads().at(-1)?.isBackground).toBe(true);
  fireEvent.click(await screen.findByRole("link", { name: /^Sample, Ben/ }));
  await screen.findByText("No entries yet");
  expect(reads().at(-1)?.query.get("Parts")).not.toContain("Breakdown");
});

test("somebody else's change is read at once", async () => {
  open("/patients/912/account");
  await ledger();
  module = (PatNum, say, query) =>
    say(200, account(PatNum, query, { Entries: [procedure(60, { CodeNum: 2 }, { PatNum })] }));
  Stream.last?.say("change", { Series: "a", EventNum: 2, Type: "procedure.created", PatNum: 913 });
  expect(await within(await ledger()).findByText("Gum care")).toBeTruthy();
});

test("Take payment is the one main button, and opens a payment", async () => {
  granted = ["AccountModule", "PaymentCreate"];
  open("/patients/912/account");
  await ledger();
  fireEvent.click(screen.getByRole("button", { name: "Take payment" }));
  await waitFor(() => expect(window.location.pathname + window.location.search).toBe("/payments/new?patient=912"));
});

test("a payment plan is made from More actions, and opens from its row", async () => {
  granted = ["AccountModule", "PayPlanEdit"];
  open("/patients/912/account");
  await ledger();
  fireEvent.click(screen.getByRole("button", { name: "More actions" }));
  const entries = await screen.findAllByRole("menuitem", { name: /Payment Plan$/ });
  fireEvent.click(entries.find((one) => !one.textContent?.includes("Insurance")) as HTMLElement);
  await waitFor(() => expect(window.location.pathname + window.location.search).toBe("/payment-plans/new?patient=912"));
  cleanup();
  open("/patients/912/account");
  const grid = await ledger();
  fireEvent.doubleClick(row(grid, /PayPln/));
  await waitFor(() => expect(window.location.pathname).toBe("/payment-plans/7"));
});

test("what one may not do stays under More actions, with the permission", async () => {
  open("/patients/912/account");
  await ledger();
  fireEvent.click(screen.getByRole("button", { name: "More actions" }));
  const menu = await screen.findByRole("menu");
  const entries = within(menu).getAllByRole("menuitem", { name: /^New Claim/ });
  expect(entries.length).toBeGreaterThan(1);
  for (const one of entries) expect(one.getAttribute("aria-disabled")).toBe("true");
  expect(menu.textContent).toContain('You need the permission "Claim View".');
});

test.each([
  ["without the permission", 403, problem(403, "permission_denied"), 'You need the permission "Account Module".'],
  ["archived", 403, problem(403, "patient_archived"), 'You need the permission "Archived Patient Select".'],
  ["gone", 404, problem(404, "not_found"), "Selected patient has been deleted by another workstation."],
])("%s", async (_, status, body, text) => {
  module = (_PatNum, say) => say(status, body);
  open("/patients/912/account");
  expect(await screen.findByText(text)).toBeTruthy();
  expect(screen.getByRole("heading", { level: 1, name: "Account" })).toBeTruthy();
});

test("without a patient one can select one", async () => {
  open("/patients/0/account");
  expect(await screen.findByRole("heading", { level: 1 })).toBeTruthy();
});

test("without an answer it says so, and that it keeps trying", async () => {
  module = (_, say) => say(500, problem(500, "internal"));
  open("/patients/912/account");
  expect(await screen.findByText("The account cannot be shown now.")).toBeTruthy();
  expect(screen.getByText(/Open PMS keeps trying/)).toBeTruthy();
  module = (PatNum, say, query) => say(200, account(PatNum, query));
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(await ledger()).toBeTruthy();
});

test("by date of service: read with the next answer, kept for the person, and back", async () => {
  const ServiceDateView = {
    Items: [
      { RowType: "Procedure" as const, ServiceDate: day, PatNum: 912, ProcNum: 1, Description: "EX001-Filling" },
      { RowType: "DayTotal" as const, ServiceDate: day, Charge: 100, Credit: 100, InsBal: 0, AcctBal: 0 },
      { RowType: "OverallTotal" as const, Charge: 100, Credit: 100, InsBal: 0, AcctBal: 0 },
    ],
  };
  module = (PatNum, say, query) =>
    say(200, account(PatNum, query, query.get("Parts")?.includes("ServiceDateView") ? { ServiceDateView } : {}));
  open("/patients/912/account");
  await ledger();
  expect(reads()[0]?.query.get("Parts")).not.toContain("ServiceDateView");
  fireEvent.click(screen.getByRole("button", { name: "Service Date View" }));
  const grid = await list("Service Date View");
  // The day is settled, so only its total shows until somebody opens it.
  expect(await within(grid).findByText("Total for Date")).toBeTruthy();
  expect(within(grid).queryByText("EX001-Filling")).toBeNull();
  fireEvent.click(within(grid).getByRole("button", { name: `Show the entries of ${shortDate("2027-03-09")}` }));
  expect(await within(grid).findByText("EX001-Filling")).toBeTruthy();
  await waitFor(() =>
    expect(settings).toEqual([{ Items: [{ FkeyType: "AcctProcBreakdown", Fkey: 2, ValueString: "1" }] }]),
  );
  fireEvent.click(screen.getByRole("button", { name: "Transaction View" }));
  expect(await ledger()).toBeTruthy();
});

test("what is selected by date of service goes along with the actions of the page, and is let go with the view", async () => {
  granted = ["AccountModule", "AdjustmentCreate", "ProcCompleteAddAdj"];
  const ServiceDateView = {
    Items: [
      { RowType: "Procedure" as const, ServiceDate: day, PatNum: 912, ProcNum: 1, Description: "EX001-Filling" },
      { RowType: "DayTotal" as const, ServiceDate: day, Charge: 100, Credit: 60, InsBal: 0, AcctBal: 40 },
    ],
  };
  module = (PatNum, say, query) =>
    say(200, account(PatNum, query, query.get("Parts")?.includes("ServiceDateView") ? { ServiceDateView } : {}));
  open("/patients/912/account");
  await ledger();
  fireEvent.click(screen.getByRole("button", { name: "Service Date View" }));
  const grid = await list("Service Date View");
  await within(grid).findByText("EX001-Filling");
  press(row(grid, /EX001-Filling/));
  await waitFor(() => expect(selected(grid)).toHaveLength(1));
  const begun = () =>
    asked.filter(({ name }) => name.endsWith("/adjustments/NewEdit")).map(({ query }) => Object.fromEntries(query));
  await adjust();
  await waitFor(() => expect(begun()).toEqual([{ PatNum: "912", ProcNum: "1" }]));
  fireEvent.click(screen.getByRole("button", { name: "Transaction View" }));
  await ledger();
  await adjust();
  await waitFor(() => expect(begun()).toHaveLength(2));
  expect(begun()[1]).toEqual({ PatNum: "912" });
});

test("a program link with a web address opens for this patient; a program says where it opens", async () => {
  const link = (ProgramNum: number, ProgName: string, Path: string) => ({ ProgramNum, ProgName, Path, Enabled: true });
  const button = (ProgramNum: number, ButtonText: string) => ({
    ...{ ToolButItemNum: ProgramNum, ProgramNum, ButtonText },
    ToolBar: "AccountModule",
  });
  rows = {
    ...rows,
    Programs: [link(1, "", "https://viewer.example.com/?id=[PatNum]"), link(2, "Viewer", "C:\\viewer.exe")],
    ToolButItems: [button(1, "Web Viewer"), button(2, "Viewer")],
  } as never;
  const opened = vi.spyOn(window, "open").mockReturnValue(null);
  open("/patients/912/account");
  await ledger();
  fireEvent.click(screen.getByRole("button", { name: "More actions" }));
  const other = await screen.findByRole("menuitem", { name: /^Viewer/ });
  expect(other.textContent).toContain("Opens only from the Windows app");
  fireEvent.click(screen.getByRole("menuitem", { name: "Web Viewer" }));
  expect(opened).toHaveBeenCalledWith("https://viewer.example.com/?id=912", "_blank", "noopener,noreferrer");
  opened.mockRestore();
});

test("a payment opens with Enter, and its refund from More actions", async () => {
  granted = ["AccountModule", "PaymentCreate"];
  const paid = {
    Type: "Payment",
    PatNum: 912,
    Date: day,
    Credit: 40,
    Payment: { PayNum: 7, PatNum: 912, PayAmt: 40, PayType: 21 },
  };
  module = (PatNum, say, query) => say(200, account(PatNum, query, { Entries: [paid as never] }));
  open("/patients/912/account");
  const grid = await ledger();
  grid.focus();
  fireEvent.keyDown(grid, { key: "End" });
  fireEvent.keyDown(grid, { key: "Enter" });
  await waitFor(() => expect(window.location.pathname).toBe("/payments/7"));
  cleanup();
  open("/patients/912/account");
  const again = await ledger();
  const [amount] = await within(again).findAllByText(/40\.00/);
  const paidRow = amount?.closest<HTMLElement>('[role="row"]') as HTMLElement;
  press(paidRow);
  fireEvent.contextMenu(paidRow);
  fireEvent.click(await screen.findByRole("menuitem", { name: "Refund" }));
  await waitFor(() => expect(window.location.pathname + window.location.search).toBe("/payments/7?refund=1"));
});

test("the menu of Statement: what is selected goes along, and a wrong selection is told", async () => {
  open("/patients/912/account");
  const grid = await ledger();
  const choose = async (name: string) => {
    fireEvent.click(screen.getByRole("button", { name: "More for Statement" }));
    fireEvent.click(await screen.findByRole("menuitem", { name }));
  };
  press(row(grid, /Payment Plan|PayPln/));
  await choose("Invoice");
  expect(await screen.findByText("You can only select payment plan Charges.")).toBeTruthy();
  expect(made).toEqual([]);
  press(row(grid, /Made-up filling/));
  await choose("Limited");
  await waitFor(() => expect(made).toEqual([["/Limited", expect.objectContaining({ PatNum: 912, ProcNums: [1] })]]));
  expect(await screen.findByRole("heading", { name: "Statement" })).toBeTruthy();
});

test("an invoice of what is selected; one that is refused says why", async () => {
  refusals = { "POST /api/v1/statements/Invoice": { status: 409, title: "Made-up refusal" } };
  open("/patients/912/account");
  press(row(await ledger(), /Made-up filling/));
  const invoice = async () => {
    fireEvent.click(screen.getByRole("button", { name: "More for Statement" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Invoice" }));
  };
  await invoice();
  expect(await screen.findByText(/Made-up refusal/)).toBeTruthy();
  expect(made).toEqual([["/Invoice", { PatNum: 912, ProcNums: [1], AdjNums: [], PayPlanChargeNums: [] }]]);
});

test("Make Active names the selected ortho case; refused, it says why and the case stays as it was", async () => {
  rows = rowsOf({ prefs: { OrthoBandingCodes: "T1", OrthoDebondCodes: "T2", OrthoVisitCodes: "T3" } });
  const one = (OrthoCaseNum: number) => ({ OrthoCaseNum, PatNum: 912, IsActive: false, ProcNums: [], Procedures: [] });
  const Ortho = {
    DateFirstProc: null,
    MonthsTotal: 24,
    MonthsInTreatment: null,
    LastClaims: [],
    OrthoCases: [one(31)],
  };
  module = (PatNum, say, query) => say(200, account(PatNum, query, { Ortho: Ortho as never }));
  refusals = { "POST /api/v1/orthocases/31/Activate": { status: 409, title: "Made-up refusal" } };
  open("/patients/912/account");
  const cases = await list("Ortho Cases");
  press(row(cases, "Debond Incomplete"));
  fireEvent.click(screen.getByRole("button", { name: "Make Active" }));
  expect(await screen.findByText(/Made-up refusal/)).toBeTruthy();
  expect(within(cases).queryByText("X")).toBe(null);
  refusals = {};
  fireEvent.click(screen.getByRole("button", { name: "Make Active" }));
  expect(await screen.findByText("The case is active now.")).toBeTruthy();
  expect(made).toEqual(Array(2).fill("POST /api/v1/orthocases/31/Activate"));
});
