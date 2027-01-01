// SPDX-License-Identifier: AGPL-3.0-or-later
// The exam sheets of a patient in their frame. Everybody and every exam is invented; the answers have the form of the API's.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import "../pages/exam-sheets";

giveSizes();
vi.setConfig({ testTimeout: 20_000 });

const exam = (SheetNum: number, DateTimeSheet: string | null, more: Partial<Schemas["Sheet"]> = {}) => ({
  SheetNum,
  SheetType: "ExamSheet" as const,
  PatNum: 912,
  DateTimeSheet,
  FontSize: 9,
  FontName: "Arial",
  Width: 850,
  Height: 1100,
  IsLandscape: false,
  InternalNote: "",
  Description: `Exam ${SheetNum}`,
  ShowInTerminal: 0,
  IsWebForm: false,
  IsMultiPage: false,
  IsDeleted: false,
  SheetDefNum: 72,
  DocNum: null,
  ClinicNum: null,
  DateTSheetEdited: DateTimeSheet,
  ...more,
});
let exams: ReturnType<typeof exam>[];
let layouts: object[];
let granted: string[];
let openingIs: number;
let asked: { name: string; query: URLSearchParams }[];

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Dr. Example" },
  EndsAt: "2030-01-01T00:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "ROOM-1", IsShared: false, HasHelper: false },
  Version: "0",
};
const ServerDateTime = "2027-01-12T09:00:00-08:00";

async function serve(address: string, { method = "GET" }: RequestInit = {}) {
  const url = new URL(address, "http://x");
  const path = url.pathname.replace("/api/v1", "");
  const name = `${method} ${path}`;
  asked.push({ name, query: url.searchParams });
  const say = (answer: unknown, status = 200) =>
    new Response(JSON.stringify(answer), { status, headers: { "Content-Type": "application/json", ETag: '"1"' } });
  if (path === "/app/session") return say(session);
  if (path === "/auth/me") return say({ Permissions: granted.map((PermType) => ({ PermType })) });
  if (path === "/capabilities") return say({ TimeZone: "America/Los_Angeles" });
  if (path === "/patients/Search")
    return say({ Items: [{ PatNum: 912, LName: "Demo", FName: "Ines", PatStatus: "Patient" }], HasMore: false });
  if (path === "/referencedata") {
    const rows: Record<string, object[]> = { SheetDefs: layouts };
    const Names = (url.searchParams.get("Lists") ?? "").split(",");
    return say({ Items: Names.map((Name) => ({ Name, Version: "1", Rows: rows[Name] ?? [] })), ServerDateTime });
  }
  if (path === "/chartmodules/912")
    return openingIs === 200
      ? say({})
      : say({ type: "about:blank", title: "No", status: openingIs, code: "patient_archived" }, openingIs);
  if (path === "/sheets") return say({ Items: exams, Next: null, ServerDateTime });
  const SheetNum = Number(/^\/sheets\/(\d+)\/Whole$/.exec(path)?.[1]);
  const Sheet = exams.find((one) => one.SheetNum === SheetNum);
  const field = { SheetNum, FontSize: 9, FontName: "Arial", XPos: 50, Width: 300, Height: 18, FieldName: "misc" };
  if (Sheet)
    return say({
      Sheet,
      Fields: [
        { ...field, SheetFieldNum: 1, FieldType: "InputField", YPos: 50, FieldValue: `Found in ${SheetNum}` },
        { ...field, SheetFieldNum: 2, FieldType: "SigBox", YPos: 90, FieldValue: "", DateTimeSig: ServerDateTime },
      ],
      Signatures: [{ SheetFieldNum: 2, IsSigned: true, Valid: true }],
      Grids: [],
    });
  return say({ type: "about:blank", title: "Not found", status: 404, code: "not_found" }, 404);
}

beforeEach(() => {
  exams = [
    // Not in the order of their days, and one in the evening: another day by UTC
    exam(31, "2026-12-31T18:30:00-08:00"),
    exam(30, "2025-11-18T09:05:00-08:00", { SheetDefNum: 73 }),
    exam(29, null, { SheetDefNum: null }),
  ];
  layouts = [
    { SheetDefNum: 71, SheetType: "Consent", Description: "Sample consent" },
    { SheetDefNum: 72, SheetType: "ExamSheet", Description: "Jaw" },
    { SheetDefNum: 73, SheetType: "ExamSheet", Description: "Bite" },
  ];
  granted = ["ChartModule"];
  openingIs = 200;
  asked = [];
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

const open = (search = "") => {
  history.replaceState(null, "", `/patients/912/exam-sheets${search}`);
  render(<Frame />);
};
const list = () => screen.findByRole("grid", { name: "Exam sheets of the patient" });
const words = (grid: HTMLElement) =>
  within(grid)
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.textContent);
const where = () => location.pathname + location.search;
const press = (row: HTMLElement) => {
  fireEvent.pointerDown(row, { pointerType: "mouse", button: 0 });
  fireEvent.pointerUp(window);
  fireEvent.click(row);
};

test("lists by date with time and type, and shows the newest beside it, to look at only", async () => {
  open();
  const grid = await list();
  expect(words(grid)).toEqual(["Exam 29", "11/18/20259:05 AMExam 30Bite", "12/31/20266:30 PMExam 31Jaw"]);
  expect(Object.fromEntries(asked.find(({ name }) => name === "GET /sheets")?.query ?? [])).toEqual({
    PatNum: "912",
    SheetType: "ExamSheet",
    Limit: "1000",
  });
  const preview = screen.getByRole("region", { name: "Preview of the selected exam" });
  await waitFor(() => expect(preview.querySelector("input")?.value).toBe("Found in 31"));
  expect(preview.querySelector("input")?.closest("[inert]")).toBeTruthy();
  expect(preview.textContent).toContain("Signed 01/12/2027 9:00 AM");
  await expectNoAxeFaults(document.body);
  press(within(grid).getByRole("row", { name: /Exam 30/ }));
  await waitFor(() => expect(preview.querySelector("input")?.value).toBe("Found in 30"));
});

test("the patient is opened first, and nothing is read when that is refused", async () => {
  openingIs = 403;
  open();
  expect(await screen.findByText("This patient is archived")).toBeTruthy();
  expect(asked.filter(({ name }) => name.startsWith("GET /sheets"))).toEqual([]);
});

test("Show Types Filter: one type only", async () => {
  open("?type=73");
  expect(words(await list())).toEqual(["11/18/20259:05 AMExam 30Bite"]);
});

test("Add offers the practice's exams, and the page that fills forms takes the chosen one", async () => {
  open();
  await list();
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  const offered = await screen.findAllByRole("menuitem");
  expect(offered.map((one) => one.textContent)).toEqual(["Jaw", "Bite"]);
  fireEvent.click(screen.getByRole("menuitem", { name: "Bite" }));
  await waitFor(() => expect(where()).toBe("/forms/0?PatNum=912&SheetDefNum=73"));
});

test("without a layout Add says what is missing", async () => {
  [layouts, exams] = [[], []];
  open();
  expect(await screen.findByText("This patient has no exam sheets yet.")).toBeTruthy();
  const add = screen.getByRole("button", { name: "Add" });
  expect(add.getAttribute("aria-disabled")).toBe("true");
  expect(screen.getByText(/The practice has no layout of an exam sheet yet/)).toBeTruthy();
});

test("a double click opens the exam on the page that fills forms", async () => {
  open();
  const grid = await list();
  fireEvent.doubleClick(within(grid).getByRole("row", { name: /Exam 30/ }));
  await waitFor(() => expect(where()).toBe("/forms/30?PatNum=912"));
});
