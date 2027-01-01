// SPDX-License-Identifier: AGPL-3.0-or-later
// The Service Date View Window in its frame. Everybody and every amount is invented; the answers have the form of the API's.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import type { Schemas } from "../../api/types";
import { Frame } from "../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import "./pages/service-dates";
import { descriptionOn } from "./useSavePdf";

giveSizes();
vi.setConfig({ testTimeout: 20_000 });

type Item = Schemas["AccountModuleServiceDateView"]["Items"][number];
const row = (RowType: Item["RowType"], more: Partial<Item> = {}): Item => ({
  RowType,
  Type: "Procedure",
  ServiceDate: "2026-09-15",
  TransDate: "2026-09-29",
  PatNum: 912,
  ProvNum: 91,
  Charge: 0,
  Credit: 0,
  ...more,
});
const ofPatient = [
  row("Procedure", { PrimaryKey: 11, Description: "EX001-#19-MO-Sample filling", Charge: 320, InsBal: 0, AcctBal: 0 }),
  row("Attached", { Type: "PaySplit", PrimaryKey: 1, Description: "PatPay", Credit: 320 }),
  // Settled: Account folds such a day.
  { RowType: "DayTotal" as const, ServiceDate: "2026-09-15", Charge: 320, Credit: 320, InsBal: 0, AcctBal: 0 },
  { RowType: "OverallTotal" as const, Charge: 320, Credit: 320, InsBal: 0, AcctBal: 0 },
];

let items: Item[];
let lists: Record<string, object[]>;
let asked: { name: string; query: URLSearchParams; body: unknown; key: string | null }[];
/** What becomes of the next saves with this name: the server does it and its answer is lost, or it says no. */
let trouble: { name: string; is: "lost" | number }[];
/** What the server keeps, by the key with which it came. */
let kept: Map<string, object>;

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Fran Dummy" },
  EndsAt: "2030-01-01T00:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};
const ServerDateTime = "2027-01-05T09:00:00-08:00";

async function serve(address: string, { method = "GET", body, headers }: RequestInit = {}) {
  const url = new URL(address, "http://x");
  const path = url.pathname.replace("/api/v1", "");
  const name = `${method} ${path}`;
  const key = new Headers(headers).get("Idempotency-Key");
  const given =
    body instanceof FormData
      ? JSON.parse(await (body.get("Document") as Blob).text())
      : body
        ? JSON.parse(String(body))
        : null;
  asked.push({ name, query: url.searchParams, body: given, key });
  const say = (answer: unknown, status = 200) =>
    new Response(status === 204 ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ETag: '"1"' },
    });
  const refuse = (status: number) => say({ type: "about:blank", title: "Made-up refusal", status, code: "no" }, status);
  const next = trouble.find((one) => one.name === name);
  if (next) trouble = trouble.filter((one) => one !== next);
  if (typeof next?.is === "number") return refuse(next.is);
  const keep = (answer: object) => {
    if (key && !kept.has(`${name} ${key}`)) kept.set(`${name} ${key}`, given);
    if (next) throw new TypeError("lost");
    return say(answer, 201);
  };
  if (path === "/app/session") return say(session);
  if (path === "/auth/me") return say({ Permissions: [{ PermType: "AccountModule" }] });
  if (path === "/capabilities") return say({ TimeZone: "America/Los_Angeles" });
  if (path === "/patients/Search")
    return say({ Items: [{ PatNum: 912, LName: "Demo", FName: "Ines", PatStatus: "Patient" }], HasMore: false });
  if (path === "/referencedata") {
    const Names = (url.searchParams.get("Lists") ?? "").split(",");
    return say({ Items: Names.map((Name) => ({ Name, Version: "1", Rows: lists[Name] ?? [] })), ServerDateTime });
  }
  if (path === "/accountmodules/912") {
    const IsFamily = url.searchParams.get("IsFamily") === "true";
    const Members = [{ PatNum: 912, LName: "Demo", FName: "Ines" }];
    return say({ PatNum: 912, IsFamily, Family: { Members }, ServiceDateView: { Items: items } });
  }
  if (path === "/app/papers/ServiceDates/912") return new Response("%PDF-1.7 made up");
  if (name === "POST /documents/Files")
    return keep({ PatNum: 912, FileName: "made-up.pdf", Sha256: given.Sha256, FileKey: given.FileKey });
  if (name === "POST /documents") return keep({ DocNum: 5001 });
  return say(undefined, 204);
}

beforeEach(() => {
  items = ofPatient;
  lists = {
    Providers: [{ ProvNum: 91, Abbr: "SAMP" }],
    Prefs: [{ PrefName: "EasyNoClinics", ValueString: "1" }],
    Defs: [
      { DefNum: 130, Category: "ImageCats", ItemOrder: 0, ItemName: "Made-up", ItemValue: "X", IsHidden: false },
      { DefNum: 131, Category: "ImageCats", ItemOrder: 1, ItemName: "Letters", ItemValue: "US", IsHidden: false },
    ],
  };
  asked = [];
  trouble = [];
  kept = new Map();
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      close() {}
    },
  );
  setSession(null);
});
afterEach(() => {
  act(() => setSession(null));
  cleanup();
  vi.unstubAllGlobals();
});

const open = async (search = "") => {
  history.replaceState(null, "", `/patients/912/service-dates${search}`);
  render(<Frame />);
  return screen.findByRole("grid", { name: "Service Date View" });
};
const words = () =>
  within(screen.getByRole("grid", { name: "Service Date View" }))
    .getAllByRole("row")
    .slice(1)
    .map((one) => one.textContent ?? "");
const press = async (name: string) =>
  act(async () => void fireEvent.click(await screen.findByRole("button", { name })));
const sent = (name: string) => asked.filter((one) => one.name === name);

test("every day shows its entries, also one that is settled", async () => {
  await open();
  await waitFor(() => expect(words()).toHaveLength(4));
  expect(words()[0]).toContain("EX001-#19-MO-Sample filling");
  expect(words()[1]).toContain("PatPay");
  expect(words()[2]).toContain("Total for Date");
  expect(words()[3]).toContain("Patient Total:");
  const [read] = sent("GET /accountmodules/912").filter(({ query }) => query.get("Parts") === "ServiceDateView");
  expect(read?.query.get("Entries")).toBe("false");
  await expectNoAxeFaults(document.body);
});

test("the whole family is in the address, and the details are remembered for the person", async () => {
  await open("?family=1");
  await waitFor(() => expect(words().at(-1)).toContain("Family Total:"));
  await act(async () => void fireEvent.click(screen.getByRole("radio", { name: "Patient" })));
  await waitFor(() => expect(words().at(-1)).toContain("Patient Total:"));
  expect(location.search).toBe("");
  const details = screen.getByRole("checkbox", { name: "Show detailed view" }) as HTMLInputElement;
  expect(details.checked).toBe(true);
  expect(words()[0]).toMatch(/0\.00.*0\.00$/);
  await act(async () => void fireEvent.click(details));
  expect(sent("POST /userodprefs/Set").map(({ body }) => body)).toEqual([
    { Items: [{ FkeyType: "AcctProcBreakdown", Fkey: 1, ValueString: "0" }] },
  ]);
  expect(words()[0]).not.toMatch(/SAMP.*0\.00/);
});

test("Print shows the paper of what is chosen, and the audit trail has it", async () => {
  lists = { ...lists, UserOdPrefs: [{ FkeyType: "AcctProcBreakdown", Fkey: 1, ValueString: "0" }] };
  await open("?family=1");
  await press("Print");
  await waitFor(() => expect(sent("GET /app/papers/ServiceDates/912")).toHaveLength(1));
  const [paper] = sent("GET /app/papers/ServiceDates/912");
  expect(Object.fromEntries(paper?.query ?? [])).toEqual({ Family: "true", Details: "false" });
  await waitFor(() => expect(sent("POST /audit/trail/Printing")).toHaveLength(1));
  expect(sent("POST /audit/trail/Printing")[0]?.body).toEqual({ Kind: "ServiceDateView", Action: "Previewed" });
});

test("an account without entries has nothing to print", async () => {
  items = [];
  await open();
  await waitFor(() => expect(screen.getByText("No entries.")).toBeTruthy());
  await press("Print");
  await press("Save PDF to Images");
  expect(asked.some(({ name }) => name.includes("papers") || name.startsWith("POST /documents"))).toBe(false);
});

test("the PDF goes to the first category for statements, with the name that the program gives it", async () => {
  await open();
  await press("Save PDF to Images");
  await screen.findByText("PDF saved successfully.");
  expect(sent("POST /documents/Files")[0]?.body).toMatchObject({
    PatNum: 912,
    Extension: ".pdf",
    Origin: "ServiceDateView",
  });
  expect(sent("POST /documents")[0]?.body).toMatchObject({
    PatNum: 912,
    DocCategory: 131,
    FileName: "made-up.pdf",
    FillDocNum: true,
    Origin: "ServiceDateView",
  });
  expect(descriptionOn("2027-01-05")).toBe("ServiceDateView{DocNum}2027_1_5");
});

test("without a category for statements nothing is made", async () => {
  lists = { ...lists, Defs: [] };
  await open();
  await press("Save PDF to Images");
  await screen.findByText("No image category set for Statements.");
  expect(asked.some(({ name }) => name.includes("papers"))).toBe(false);
});

test("when answers are lost the very same goes again, only by a person, and there is one document", async () => {
  trouble = [
    { name: "POST /documents/Files", is: "lost" },
    { name: "POST /documents", is: "lost" },
  ];
  await open();
  await press("Save PDF to Images");
  await screen.findByText(/No answer came, so the PDF may be saved already/);
  expect(sent("POST /documents/Files")).toHaveLength(1);
  await press("Save again");
  await waitFor(() => expect(sent("POST /documents")).toHaveLength(1));
  await screen.findByText(/No answer came, so the PDF may be saved already/);
  await press("Save again");
  await screen.findByText("PDF saved successfully.");
  for (const name of ["POST /documents/Files", "POST /documents"]) {
    const [first, second, ...more] = sent(name);
    expect(more).toEqual([]);
    expect(second).toEqual(first);
  }
  expect([...kept.keys()].filter((one) => one.startsWith("POST /documents "))).toHaveLength(1);
  expect(sent("POST /documents/Files/Discard")).toEqual([]);
});

test("a file whose record is refused is taken back", async () => {
  trouble = [{ name: "POST /documents", is: 403 }];
  await open();
  await press("Save PDF to Images");
  await screen.findByText(/The PDF could not be saved to Images/);
  const keys = (name: string) => sent(name).map(({ body }) => (body as { FileKey: string }).FileKey);
  await waitFor(() => expect(keys("POST /documents/Files/Discard")).toHaveLength(1));
  expect(keys("POST /documents/Files/Discard")).toEqual(keys("POST /documents/Files"));
});
