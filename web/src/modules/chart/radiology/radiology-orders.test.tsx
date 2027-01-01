// SPDX-License-Identifier: AGPL-3.0-or-later
// The Radiology Order List as a provider meets it, within the whole frame. Everybody and every code is invented.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import "../pages/radiology-orders";

giveSizes();
vi.setConfig({ testTimeout: 20_000 });

const order = (ProcNum: number, more: Partial<Schemas["RadiologyOrder"]> = {}): Schemas["RadiologyOrder"] => ({
  ProcNum,
  ETag: `"made-up-${ProcNum}"`,
  PatNum: 912,
  LName: "Sample",
  FName: "Anna",
  MiddleI: "B",
  Preferred: "Annie",
  CodeNum: 1,
  AptNum: 50 + ProcNum,
  AptDateTime: "2027-01-12T09:00:00-08:00",
  ...more,
});
class Stream extends EventTarget {
  static last: Stream | undefined;
  constructor() {
    super();
    Stream.last = this;
  }
  close() {}
}
/** Somebody else saves, and the page hears of it. */
const meanwhile = async (next: Schemas["RadiologyOrder"][]) => {
  orders = next;
  const change = { Series: "a", EventNum: 2, Type: "procedure.updated", PatNum: 912 };
  await act(async () => {
    Stream.last?.dispatchEvent(new MessageEvent("change", { data: JSON.stringify(change) }));
  });
};
let orders: Schemas["RadiologyOrder"][];
let ProvNum: number | null;
let granted: string[];
let sent: { name: string; body: unknown; key: string | null }[];
/** What the save answers instead: a refusal. */
let refusal: { status: number; code: string; title: string } | "lost" | undefined;

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Dr. Example" },
  EndsAt: "2030-01-01T00:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "ROOM-1", IsShared: false, HasHelper: false },
  Version: "0",
};
const rows: Record<string, object[]> = {
  Providers: [{ ProvNum: 7, Abbr: "EXAM", LName: "Example", FName: "", IsHidden: false }],
  ProcedureCodes: [
    { CodeNum: 1, ProcCode: "EX901", AbbrDesc: "SmImg", Descript: "Sample image, small" },
    { CodeNum: 2, ProcCode: "EX902", AbbrDesc: "LgImg", Descript: "Sample image, large" },
  ],
};

async function serve(address: string, { method = "GET", headers, body }: RequestInit = {}) {
  const url = new URL(address, "http://x");
  const name = `${method} ${url.pathname.replace("/api/v1", "")}`;
  const say = (answer: unknown, status = 200) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  const ServerDateTime = "2027-01-11T09:00:00-08:00";
  if (name === "GET /app/session") return say(session);
  if (name === "GET /capabilities") return say({ TimeZone: "America/Los_Angeles" });
  if (name === "GET /auth/me") return say({ Permissions: granted.map((PermType) => ({ PermType })) });
  if (name === "GET /referencedata")
    return say({
      Items: (url.searchParams.get("Lists") ?? "")
        .split(",")
        .map((Name) => ({ Name, Version: "1", Rows: rows[Name] ?? [] })),
      ServerDateTime,
    });
  if (name === "GET /procedurelogs/RadiologyOrders")
    return say({
      ProvNum,
      Items: orders,
      Covers: { PatNums: [...new Set(orders.map(({ PatNum }) => PatNum))] },
      ServerDateTime,
    });
  if (name === "POST /procedurelogs/Cpoe") {
    const given = JSON.parse(String(body));
    sent.push({ name, body: given, key: new Headers(headers).get("Idempotency-Key") });
    if (refusal === "lost") throw new TypeError("no answer");
    if (refusal) return say({ type: "about:blank", ...refusal }, refusal.status);
    orders = orders.filter((one) => !given.ProcNums.includes(one.ProcNum));
    return say({ ProcNums: given.ProcNums });
  }
  if (name === "POST /patients/Search") return say({ Items: [], HasMore: false, ServerDateTime });
  return say(undefined, 204);
}

beforeEach(() => {
  orders = [
    order(1),
    // Late in the evening: another day by UTC
    order(2, {
      PatNum: 913,
      LName: "Sample",
      FName: "Ben",
      MiddleI: "",
      Preferred: "",
      CodeNum: 2,
      AptDateTime: "2027-01-12T18:30:00-08:00",
    }),
    order(3, {
      PatNum: 914,
      LName: "Muster",
      FName: "",
      MiddleI: "",
      Preferred: "",
      AptDateTime: "2027-02-03T08:00:00-08:00",
    }),
  ];
  ProvNum = 7;
  granted = ["ChartModule", "FamilyModule"];
  sent = [];
  refusal = undefined;
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
  setSession(null);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const open = () => {
  window.history.replaceState(null, "", "/chart/radiology-orders");
  render(<Frame />);
};
const list = () => screen.findByRole("grid", { name: "Non-CPOE Radiology Orders" });
const button = (name: string) => screen.getByRole("button", { name });
const press = (row: HTMLElement) => {
  fireEvent.pointerDown(row, { button: 0 });
  fireEvent.click(row, { detail: 1 });
};
const line = (words: RegExp) => screen.getByRole("row", { name: words });

test("shows the provider's orders with the day of the visit, the patient and the code", async () => {
  open();
  const grid = await list();
  expect(
    within(grid)
      .getAllByRole("columnheader")
      .map((one) => one.textContent),
  ).toEqual(expect.arrayContaining(["Date", "Name", "Code", "Abbr", "Description"]));
  expect(line(/Annie/).textContent).toContain("01/12/2027Sample, 'Annie' Anna BEX901SmImgSample image, small");
  expect(line(/Ben/).textContent).toContain("01/12/2027Sample, BenEX902LgImgSample image, large");
  expect(line(/Muster/).textContent).toContain("02/03/2027MusterEX901");
  expect(screen.getByText("EXAM")).toBeTruthy();
  await expectNoAxeFaults(document.body);
});

test("approves those that are selected, once, and they leave the list", async () => {
  open();
  await list();
  expect(button("Approve Selected").getAttribute("aria-disabled")).toBe("true");
  press(line(/Ben/));
  fireEvent.click(button("Approve Selected"));
  await waitFor(() => expect(screen.queryByRole("row", { name: /Ben/ })).toBeNull());
  expect(sent).toEqual([{ name: "POST /procedurelogs/Cpoe", body: { ProcNums: [2] }, key: expect.any(String) }]);
  expect(line(/Annie/)).toBeTruthy();
  expect(await screen.findByText("1 radiology order approved.")).toBeTruthy();
});

test("approves all only after the question", async () => {
  open();
  await list();
  fireEvent.click(button("Approve All"));
  let dialog = await screen.findByRole("dialog", { name: "Approve all radiology orders?" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(sent).toEqual([]);
  fireEvent.click(button("Approve All"));
  dialog = await screen.findByRole("dialog", { name: "Approve all radiology orders?" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Approve All" }));
  expect((await screen.findAllByText("No radiology orders wait for approval.")).length).toBeGreaterThan(0);
  expect(screen.queryByRole("row", { name: /Sample/ })).toBeNull();
  expect(sent.map(({ body }) => body)).toEqual([{ ProcNums: [1, 2, 3] }]);
});

test("what changes while the question stands is named and asked about, and nothing goes before that", async () => {
  open();
  await list();
  fireEvent.click(button("Approve All"));
  let dialog = await screen.findByRole("dialog", { name: "Approve all radiology orders?" });
  expect(dialog.textContent).toContain("3 radiology orders will be approved.");
  // One is for other work, one is new, and one has gone.
  const [first, second] = orders as [Schemas["RadiologyOrder"], Schemas["RadiologyOrder"]];
  const added = order(4, { PatNum: 915, LName: "Pattern", FName: "Kim", MiddleI: "", Preferred: "" });
  await meanwhile([{ ...first, CodeNum: 2 }, second, added]);
  await waitFor(() => expect(screen.getByRole("row", { name: /Pattern/, hidden: true })).toBeTruthy());
  fireEvent.click(within(dialog).getByRole("button", { name: "Approve All" }));
  dialog = await screen.findByRole("dialog", { name: "Approve all radiology orders?" });
  await within(dialog).findByText(/The list has changed meanwhile, and nothing is approved yet/);
  expect(dialog.textContent).toMatch(/Changed: Sample, 'Annie' Anna B, EX902, 01\/12\/2027\./);
  expect(dialog.textContent).toMatch(/New: Pattern, Kim, EX901, 01\/12\/2027\./);
  expect(dialog.textContent).toMatch(/No longer waiting: Muster, EX901, 02\/03\/2027\./);
  await expectNoAxeFaults(document.body);
  expect(sent).toEqual([]);
  fireEvent.click(within(dialog).getByRole("button", { name: "Approve All" }));
  await screen.findByText("3 radiology orders approved.");
  expect(sent.map(({ body }) => body)).toEqual([{ ProcNums: [1, 2, 4] }]);
});

test("when nothing waits any more after the question, nothing goes", async () => {
  open();
  await list();
  fireEvent.click(button("Approve All"));
  const dialog = await screen.findByRole("dialog", { name: "Approve all radiology orders?" });
  await meanwhile([]);
  await waitFor(() => expect(screen.queryByRole("row", { name: /Ben/, hidden: true })).toBeNull());
  fireEvent.click(within(dialog).getByRole("button", { name: "Approve All" }));
  await screen.findByText("Nothing was approved: these orders don't wait any more.");
  expect(sent).toEqual([]);
});

test("one that was marked and has become another order since is asked about too", async () => {
  open();
  await list();
  press(line(/Ben/));
  await meanwhile(
    orders.map((one) => (one.ProcNum === 2 ? { ...one, AptDateTime: "2027-01-20T08:00:00-08:00" } : one)),
  );
  await waitFor(() => expect(line(/Ben/).textContent).toContain("01/20/2027"));
  fireEvent.click(button("Approve Selected"));
  const dialog = await screen.findByRole("dialog", { name: "Approve the selected radiology orders?" });
  expect(dialog.textContent).toMatch(/Changed: Sample, Ben, EX902, 01\/20\/2027\./);
  expect(sent).toEqual([]);
  fireEvent.click(within(dialog).getByRole("button", { name: "Approve Selected" }));
  await waitFor(() => expect(sent.map(({ body }) => body)).toEqual([{ ProcNums: [2] }]));
});

test("a refusal is told, and the orders stay selected", async () => {
  refusal = { status: 403, code: "not_cpoe", title: "Only a provider who enters orders may approve them" };
  open();
  await list();
  press(line(/Annie/));
  fireEvent.click(button("Approve Selected"));
  expect(await screen.findByText(/Only a provider who enters orders may approve them/)).toBeTruthy();
  expect(line(/Annie/).getAttribute("aria-selected")).toBe("true");
});

test("after a lost answer only the same goes again, and with its key", async () => {
  refusal = "lost";
  open();
  await list();
  press(line(/Annie/));
  fireEvent.click(button("Approve Selected"));
  const dialog = await screen.findByRole("dialog", { name: "Approve again?" });
  expect(dialog.textContent).toContain("No answer came, so this may be approved already.");
  expect(sent).toHaveLength(1);
  refusal = undefined;
  fireEvent.click(within(dialog).getByRole("button", { name: "Approve again" }));
  await waitFor(() => expect(screen.queryByRole("row", { name: /Annie/ })).toBeNull());
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
});

test("See Chart and See Family open the patient, each with its permission", async () => {
  granted = ["ChartModule"];
  open();
  await list();
  fireEvent.contextMenu(line(/Ben/));
  const family = await screen.findByRole("menuitem", { name: /See Family/ });
  expect(family.getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(screen.getByRole("menuitem", { name: /See Chart/ }));
  await waitFor(() => expect(window.location.pathname).toBe("/patients/913/chart"));
});

test("without the permission approving is locked, and whoever is no provider is told so", async () => {
  granted = [];
  open();
  await list();
  press(line(/Ben/));
  expect(button("Approve Selected").getAttribute("aria-disabled")).toBe("true");
  expect(button("Approve All").getAttribute("aria-disabled")).toBe("true");
  cleanup();
  [orders, ProvNum] = [[], null];
  setSession(null);
  open();
  expect(await screen.findByText(/The user who is signed in is no provider/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Approve All" })).toBeNull();
});
