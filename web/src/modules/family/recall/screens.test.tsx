// SPDX-License-Identifier: AGPL-3.0-or-later
// The recalls of a patient beside the family: reading them, changing one, a new one, Prophy and Perio, and what a colleague does meanwhile.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import "../pages/family";
import { familyOf, person, rowsOf } from "../testing";

giveSizes();
vi.setConfig({ testTimeout: 20_000 });

const rows = rowsOf({
  prefs: { EasyNoClinics: "1", RecallTypeSpecialProphy: "1", RecallTypeSpecialPerio: "3" },
  RecallTypes: [
    { RecallTypeNum: 1, Description: "Prophy", DefaultInterval: { Months: 6 } },
    { RecallTypeNum: 2, Description: "X-rays", DefaultInterval: { Years: 2 } },
    { RecallTypeNum: 3, Description: "Perio", DefaultInterval: { Months: 3 } },
  ],
  RecallTriggers: [1, 2, 3].map((one) => ({ RecallTriggerNum: one, RecallTypeNum: one, CodeNum: one })),
  Defs: [{ DefNum: 951, Category: "RecallUnschedStatus", ItemName: "Left Message", ItemOrder: 0 }],
});
const recall = (
  RecallNum: number,
  RecallTypeNum: number,
  more: Partial<Schemas["Recall"]> = {},
): Schemas["Recall"] => ({
  RecallNum,
  PatNum: 912,
  RecallTypeNum,
  DateDue: "2099-11-20",
  DateDueCalc: "2099-11-20",
  DatePrevious: null,
  DateScheduled: null,
  RecallInterval: { Years: 0, Months: 6, Weeks: 0, Days: 0 },
  RecallStatus: null,
  Priority: "Normal",
  DisableUntilBalance: 0,
  DisableUntilDate: null,
  TimePatternOverride: "",
  IsDisabled: false,
  Note: "",
  DateTStamp: "2027-01-01T08:00:00-08:00",
  ...more,
});

let recalls: Schemas["Recall"][];
let etag: string;
let others: Record<string, (say: Say) => Response>;
let asked: { name: string; body?: Record<string, unknown>; headers: Headers }[];
type Say = (status: number, body?: unknown) => Response;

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
  if (name === "GET /auth/me") return say(200, { Permissions: [{ PermType: "FamilyModule" }] });
  if (name === "GET /referencedata")
    return say(200, {
      Items: (url.searchParams.get("Lists") ?? "")
        .split(",")
        .map((Name) => ({ Name, Version: "1", Rows: rows[Name as keyof typeof rows] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  if (name === "GET /familymodules/912") return say(200, familyOf({ Recalls: recalls }, [person(912, "Anna")]));
  if (name === "GET /patplans/Summary") return say(200, { PatNum: 912, Items: [] });
  if (name.startsWith("GET /popups") || name === "GET /payortypes" || name === "POST /patients/Search")
    return say(200, { Items: [] });
  if (name === "POST /recalls/Synch") return say(200, { Items: recalls, Next: null });
  const one = recalls.find((row) => name === `GET /recalls/${row.RecallNum}`);
  return one ? say(200, one) : say(204);
}

class Stream extends EventTarget {
  close() {}
}

beforeEach(() => {
  asked = [];
  others = {};
  etag = '"1"';
  recalls = [recall(7, 1, { Note: "Prefers mornings" }), recall(8, 2, { DatePrevious: "2025-05-20" })];
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
  setSession(null);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const sent = (name: string) => asked.filter((one) => one.name === name);
const press = async (name: RegExp | string) => fireEvent.click(await screen.findByRole("button", { name }));
const field = (label: RegExp | string) => screen.findByLabelText(label) as Promise<HTMLInputElement>;
const type = async (label: RegExp | string, value: string) => {
  const one = await field(label);
  fireEvent.change(one, { target: { value } });
  fireEvent.blur(one);
};
const choose = (name: string) =>
  fireEvent.pointerDown(screen.getByRole("gridcell", { name }), { pointerType: "mouse", button: 0 });
const note = "Administrative Note";
/** From the card on the page of the family; the first recall is open then. */
async function open() {
  window.history.replaceState(null, "", "/patients/912/family");
  render(<Frame />);
  const heading = await screen.findByRole("heading", { name: "Recall", level: 2 });
  fireEvent.click(within(heading.closest("section") as HTMLElement).getByRole("button", { name: "Open" }));
  if (recalls.length > 0) await field(note);
}
const isClosed = () => waitFor(() => expect(screen.queryByRole("grid", { name: "Recalls" })).toBeNull());

test("the list is brought up to date, and of the one that is open only the change is sent, with its version", async () => {
  await open();
  await waitFor(() => expect(sent("POST /recalls/Synch")).toHaveLength(1));
  expect((await field(note)).value).toBe("Prefers mornings");
  await expectNoAxeFaults();
  await type("Months", "4");
  await press("Save");
  await isClosed();
  const [save] = sent("PUT /recalls/7");
  expect(save?.body).toEqual({ RecallInterval: { Years: 0, Months: 4, Weeks: 0, Days: 0 } });
  expect(save?.headers.get("If-Match")).toBe('"1"');
  expect(sent("POST /recalls/Synch")).toHaveLength(2);
});

test("another one is opened by choosing it, and what isn't saved is asked about first", async () => {
  await open();
  await type(note, "Call at noon");
  choose("X-rays");
  const question = await screen.findByRole("dialog", { name: "Leave without saving?" });
  fireEvent.click(within(question).getByRole("button", { name: "Stay" }));
  expect((await field(note)).value).toBe("Call at noon");
  choose("X-rays");
  fireEvent.click(await screen.findByRole("button", { name: "Leave without saving" }));
  await waitFor(async () => expect((await field(note)).value).toBe(""));
  // It has a date before, so the question says what would be better.
  await press("Delete");
  expect((await screen.findByRole("dialog")).textContent).toContain("use the Disabled check box instead");
});

test("one goes through the list by keyboard: the list stays, and the recall below it changes", async () => {
  await open();
  const list = screen.getByRole("grid", { name: "Recalls" });
  list.focus();
  // The first press is on the first line.
  for (let press = 0; press < 2; press++) fireEvent.keyDown(list, { key: "ArrowDown" });
  await waitFor(async () => expect((await field("Previous Date")).value).not.toBe(""));
  expect(screen.getByRole("grid", { name: "Recalls" })).toBe(list);
  expect(document.activeElement).toBe(list);
});

test("a fault is said and nothing is sent; one that is disabled has no due date", async () => {
  await open();
  await type("Time Pattern Override", "/x/");
  await press("Save");
  expect((await screen.findByRole("alert")).textContent).toContain("may only contain");
  await type("Time Pattern Override", "/X/");
  fireEvent.click(screen.getByLabelText("Always Disabled"));
  expect((await field("Actual Due Date")).value).toBe("");
  expect((await field("Actual Due Date")).readOnly).toBe(true);
  await press("Save");
  await isClosed();
  expect(sent("PUT /recalls/7").map((one) => one.body)).toEqual([
    { TimePatternOverride: "/X/", IsDisabled: true, DateDue: null },
  ]);
});

test("a colleague was faster: what was typed stays over what is stored now, and the next save goes through", async () => {
  await open();
  await type(note, "Call at noon");
  others["PUT /recalls/7"] = (say) => say(412, { title: "Changed", status: 412, code: "precondition_failed" });
  recalls = [recall(7, 1, { Note: "Mailed", RecallStatus: 951 }), ...recalls.slice(1)];
  etag = '"2"';
  await press("Save");
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Somebody else has changed the same meanwhile: Note (theirs: Mailed)",
  );
  expect((await field(note)).value).toBe("Call at noon");
  expect((await field("Status")).textContent).toContain("Left Message");
  delete others["PUT /recalls/7"];
  await press("Save");
  await isClosed();
  const last = sent("PUT /recalls/7").at(-1);
  expect([last?.body, last?.headers.get("If-Match")]).toEqual([{ Note: "Call at noon" }, '"2"']);
});

test("a new one needs its type, and Set Perio changes the Prophy recall", async () => {
  await open();
  others["POST /recalls/7/SwitchType"] = (say) => say(200, recall(7, 3));
  others["POST /recalls"] = (say) => say(201, recall(9, 2));
  // Until the types are there the button is off.
  const perio = await screen.findByRole("button", { name: /^Set Perio/ });
  await waitFor(() => expect(perio.getAttribute("aria-disabled")).not.toBe("true"));
  fireEvent.click(perio);
  await waitFor(() => expect(sent("POST /recalls/7/SwitchType")[0]?.body).toEqual({ RecallTypeNum: 3 }));
  // The page behind it has cards with an Add as well.
  fireEvent.click(screen.getAllByRole("button", { name: "Add" }).at(-1) as HTMLElement);
  expect(await screen.findByRole("heading", { name: "New recall" })).toBeTruthy();
  await press("Save");
  expect((await screen.findByRole("alert")).textContent).toContain("Please pick a type first.");
  const types = (await field(/^Type/)) as unknown as HTMLSelectElement;
  const option = [...types.options].find((one) => one.textContent === "X-rays");
  fireEvent.change(types, { target: { value: option?.value } });
  expect((await field("Years")).value).toBe("2");
  await expectNoAxeFaults();
  await press("Save");
  await isClosed();
  expect(sent("POST /recalls")[0]?.body).toMatchObject({ PatNum: 912, RecallTypeNum: 2, RecallInterval: { Years: 2 } });
});

test("without a recall there is the list with its buttons, and no form", async () => {
  recalls = [];
  await open();
  expect(await screen.findByRole("grid", { name: "Recalls" })).toBeTruthy();
  expect(screen.queryByLabelText(note)).toBeNull();
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  await expectNoAxeFaults();
});
