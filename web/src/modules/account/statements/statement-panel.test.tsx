// SPDX-License-Identifier: AGPL-3.0-or-later
// A statement is made, shown, changed, sent and taken back: what goes to the API in which order. No e-mail leaves.
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { PracticeTime } from "../../../app/clock";
import { newMemory } from "../../../app/data";
import { NoticeProvider } from "../../../app/notice";
import { SidePanelProvider } from "../../../app/panel";
import { AskProvider } from "../../../ui/Dialog";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { accountOf, day, payment, procedure, rowsOf } from "../testing";
import type { Making } from "./make";
import { NewStatement } from "./NewStatement";
import { SelectEntries } from "./SelectEntries";
import { StatementPanel } from "./StatementPanel";

giveSizes();
vi.setConfig({ testTimeout: 20_000 });

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Fran Dummy" },
  EndsAt: "2027-01-12T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};
let granted: string[];
let row: Schemas["Statement"];
let version: number;
let isGone: boolean;
let sent: { name: string; body: Record<string, unknown> | undefined; etag: string | null }[];
let refusals: Record<string, { status: number; code: string }[]>;

async function serve(address: string, { method = "GET", body, headers }: RequestInit = {}) {
  const say = (status: number, answer?: unknown) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ETag: '"x1"' },
    });
  const url = new URL(address, "http://x");
  const path = url.pathname.replace("/api/v1", "");
  if (path === "/app/session") return say(200, session);
  if (path === "/auth/me")
    return say(200, { User: { UserNum: 1 }, Permissions: granted.map((PermType) => ({ PermType })) });
  if (path === "/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (path === "/referencedata") {
    const lists = rowsOf() as Record<string, unknown[]>;
    return say(200, {
      Items: (url.searchParams.get("Lists") ?? "")
        .split(",")
        .map((Name) => ({ Name, Version: "1", Rows: lists[Name] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  }
  if (path === "/accountmodules/1")
    return say(200, accountOf({ Entries: [procedure(1), payment(5, {}, { ProcNums: [1] }), procedure(2)] }));
  if (path === "/statements/5/Edit") {
    if (isGone) return say(404, { title: "Gone", status: 404, code: "not_found" });
    return say(200, {
      Statement: { ...row, ETag: `"s${version}"` },
      Patient: null,
      Guarantor: null,
      SuperHead: null,
      Document: null,
      Covers: {},
    });
  }
  if (path === "/statements/5/EmailPreview")
    return say(200, {
      StatementNum: 5,
      PatNum: 1,
      EmailAddressNum: 3,
      IsSenderReady: true,
      FromAddress: "office@example.com",
      ToAddress: "anna@example.com",
      Subject: "Your statement",
      BodyText: "Hello",
      HtmlType: "Regular",
      AttachmentName: "Statement.pdf",
    });
  if (path === "/workflow/statements/5/pdf")
    return new Response("%PDF-1.4 made up", { status: 200, headers: { "Content-Type": "application/pdf" } });
  if (method === "GET") return say(204);
  const name = `${method} ${path}`;
  const given = body ? JSON.parse(String(body)) : undefined;
  sent.push({ name, body: given, etag: new Headers(headers).get("If-Match") });
  const refusal = refusals[name]?.shift();
  if (refusal) return say(refusal.status, { type: "about:blank", title: "Refused", ...refusal });
  version += 1;
  if (path === "/statements/Delete") return say(200, { Deleted: [5], NotDeleted: [] });
  if (path === "/emailmessages/Send") return say(200, { EmailMessageNum: 8 });
  if (path === "/audit/trail/Printing") return say(204);
  if (path === "/statements/5/Document") row = { ...row, DocNum: 50 };
  else if (path === "/statements/5/DeleteDocument") row = { ...row, DocNum: null };
  else if (path === "/statements/5") row = { ...row, ...given };
  return say(200, { ...row, StatementNum: 5 });
}

class Stream extends EventTarget {
  close() {}
}

beforeEach(() => {
  granted = ["AccountModule", "EmailSend"];
  version = 1;
  isGone = false;
  sent = [];
  refusals = {};
  row = { StatementNum: 5, PatNum: 1, DateSent: day, DateRangeTo: day, Mode_: "InPerson", IsSent: false, DocNum: null };
  vi.stubGlobal("fetch", vi.fn(serve));
  vi.stubGlobal("EventSource", Stream);
  URL.createObjectURL = () => "blob:made-up";
  URL.revokeObjectURL = () => {};
  setSession(session as never);
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
});

function show(panel: ReactNode) {
  const root = createRootRoute({
    component: () => (
      <PracticeTime>
        <AskProvider>
          <NoticeProvider>
            <SidePanelProvider>{panel}</SidePanelProvider>
          </NoticeProvider>
        </AskProvider>
      </PracticeTime>
    ),
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ["/"] }) });
  const memory = newMemory();
  render(
    <QueryClientProvider client={memory}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
  return memory;
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const names = () => sent.map(({ name }) => name);
const note = () => screen.findByLabelText("Note");
const walkout: Making = { kind: "walkout", body: { PatNum: 1, IsSent: true } };
const limited: Making = { kind: "limited", body: { PatNum: 1, PatNums: [1], ProcNums: [1] } };

test("a walkout is made and drawn at once, and stays when one closes it", async () => {
  const onClose = vi.fn();
  show(<NewStatement making={walkout} onClose={onClose} />);
  await note();
  expect(names()).toEqual(["POST /statements", "POST /statements/5/Document"]);
  await expectNoAxeFaults(document.body);
  press("Close");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(sent).toHaveLength(2);
});

test("one that can't be drawn is taken back, and one reads why", async () => {
  refusals["POST /statements/5/Document"] = [{ status: 422, code: "layout_unusable" }];
  show(<NewStatement making={walkout} onClose={() => {}} />);
  expect(await screen.findByText(/^Refused/)).toBeTruthy();
  expect(names().at(-1)).toBe("POST /statements/Delete");
  expect(sent.at(-1)?.body).toMatchObject({ StatementNums: [5], Documents: "Cancelled", From: "AccountModule" });
});

test("a limited one that isn't kept is taken back; a saved one stays", async () => {
  const onClose = vi.fn();
  show(<NewStatement making={limited} onClose={onClose} />);
  await note();
  press("Close");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(names()).toEqual(["POST /statements/Limited", "POST /statements/Delete"]);
  cleanup();
  sent = [];
  show(<NewStatement making={limited} onClose={onClose} />);
  fireEvent.change(await note(), { target: { value: "Thank you" } });
  press("Save");
  // Saving files a copy of one that has none.
  await waitFor(() => expect(names().slice(-2)).toEqual(["PUT /statements/5", "POST /statements/5/Document"]));
  expect(sent.at(-2)).toMatchObject({ body: { Note: "Thank you" } });
  // It closes with Save, and then it is kept already.
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2));
  expect(screen.getByRole("button", { name: "Delete" })).toBeTruthy();
  expect(names()).not.toContain("POST /statements/Delete");
});

test("one with an archived copy: changing it asks, and the copy is made anew", async () => {
  row = { ...row, IsSent: true, DocNum: 50 };
  show(<StatementPanel StatementNum={5} onClose={() => {}} />);
  fireEvent.change(await note(), { target: { value: "Thank you" } });
  press("Save");
  const question = await screen.findByRole("dialog");
  expect(question.textContent).toContain("This will immediately delete the archived copy of the statement.");
  fireEvent.click(within(question).getByRole("button", { name: "Change" }));
  await waitFor(() =>
    expect(names()).toEqual(["POST /statements/5/DeleteDocument", "PUT /statements/5", "POST /statements/5/Document"]),
  );
  expect(sent[1]?.etag).toBe('"s2"');
});

test("changed by somebody else: it says so, and keeps what was typed", async () => {
  refusals["PUT /statements/5"] = [{ status: 412, code: "precondition_failed" }];
  show(<StatementPanel StatementNum={5} onClose={() => {}} />);
  fireEvent.change(await note(), { target: { value: "Thank you" } });
  press("Save");
  expect(await screen.findByText(/^Someone else changed this statement meanwhile/)).toBeTruthy();
  expect(((await note()) as HTMLTextAreaElement).value).toBe("Thank you");
});

test("a colleague saves while somebody types, the page hears of it, and the version goes on which one began", async () => {
  for (const isArchived of [false, true]) {
    sent = [];
    row = { ...row, Note: "", NoteBold: "", DocNum: isArchived ? 50 : null, IsSent: false };
    const memory = show(<StatementPanel StatementNum={5} onClose={() => {}} />);
    fireEvent.change(await note(), { target: { value: "Mine" } });
    const first = version;
    // Another field. It shows, and mine still stands beside it.
    row = { ...row, NoteBold: "Theirs" };
    version += 1;
    await act(() => memory.invalidateQueries({ queryKey: ["getStatementEdit"] }));
    await waitFor(() => expect((screen.getByLabelText("Bold Note") as HTMLTextAreaElement).value).toBe("Theirs"));
    refusals["PUT /statements/5"] = [{ status: 412, code: "precondition_failed" }];
    press("Save");
    await screen.findByText(/^Someone else changed this statement meanwhile/);
    // Without a copy the API refuses it by the version; a copy isn't even taken away.
    expect(sent.map(({ etag }) => etag)).toEqual(isArchived ? [] : [`"s${first}"`]);
    refusals = {};
    press("Save");
    await waitFor(() => expect(names()).toContain("PUT /statements/5"));
    await waitFor(() => expect(row.Note).toBe("Mine"));
    expect(row.NoteBold).toBe("Theirs");
    expect(sent.find(({ body }) => body?.Note === "Mine")?.body).toEqual({ Note: "Mine" });
    cleanup();
  }
});

test("by e-mail: it is filed, its PDF goes along, and then it counts as sent", async () => {
  show(<StatementPanel StatementNum={5} onClose={() => {}} />);
  await note();
  press("E-mail");
  fireEvent.change(await screen.findByLabelText("Subject"), { target: { value: "Yours" } });
  press("Send");
  await screen.findByText("The statement was sent by e-mail.");
  expect(names()).toEqual([
    "PUT /statements/5",
    "POST /statements/5/Document",
    "POST /emailmessages/Send",
    "PUT /statements/5",
  ]);
  expect(sent[0]?.body).toEqual({ Mode_: "Email" });
  expect(sent[3]?.body).toEqual({ IsSent: true });
  expect(sent[2]?.body).toMatchObject({
    ToAddress: "anna@example.com",
    Subject: "Yours",
    Attachments: [{ DisplayedFileName: "Statement.pdf", DocNum: 50 }],
  });
});

test("an e-mail that is refused leaves the statement unsent; one that went, but isn't marked, says what to do", async () => {
  refusals["POST /emailmessages/Send"] = [{ status: 422, code: "send_failed" }];
  show(<StatementPanel StatementNum={5} onClose={() => {}} />);
  await note();
  press("E-mail");
  await screen.findByLabelText("Subject");
  press("Send");
  await waitFor(() => expect(names()).toContain("POST /emailmessages/Send"));
  expect(row.IsSent).toBe(false);
  // The copy of before is no longer what goes out.
  sent = [];
  refusals["PUT /statements/5"] = [{ status: 503, code: "unavailable" }];
  await waitFor(() => expect(screen.getByRole("button", { name: "Send" }).getAttribute("aria-disabled")).toBeNull());
  press("Send");
  await screen.findByText(/^The e-mail was sent\. Press Save to mark the statement as sent\./);
  expect(names()).toEqual([
    "POST /statements/5/DeleteDocument",
    "POST /statements/5/Document",
    "POST /emailmessages/Send",
    "PUT /statements/5",
  ]);
});

test("an e-mail that may have gone keeps its statement; one that can't go takes it along", async () => {
  const email: Making = { kind: "email", body: { PatNum: 1, IsSent: true, Mode_: "Email" } };
  const onClose = vi.fn();
  for (const [code, isKept] of [
    ["save_in_doubt", true],
    ["send_failed", false],
  ] as const) {
    sent = [];
    row = { ...row, IsSent: true, Mode_: "Email", DocNum: null };
    refusals["POST /emailmessages/Send"] = [{ status: 503, code }];
    onClose.mockClear();
    show(<NewStatement making={email} onClose={onClose} />);
    fireEvent.click(await screen.findByRole("button", { name: "Send" }));
    await waitFor(() => expect(names()).toContain("POST /emailmessages/Send"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Send" }).getAttribute("aria-disabled")).toBeNull());
    press("Close");
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(names().includes("POST /statements/Delete")).toBe(!isKept);
    expect(names().filter((one) => one === "POST /emailmessages/Send")).toHaveLength(1);
    cleanup();
  }
});

test("a colleague changes the statement while the question stands: it is not deleted", async () => {
  show(<StatementPanel StatementNum={5} onClose={() => {}} />);
  await screen.findByRole("button", { name: "Delete" });
  press("Delete");
  const dialog = await screen.findByRole("dialog", { name: "Delete this statement?" });
  version = 2;
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
  await screen.findByText(/^Someone else changed this statement while the question stood here\. Nothing was deleted/);
  expect(names()).not.toContain("POST /statements/Delete");
});

test("one that is gone says so", async () => {
  isGone = true;
  show(<StatementPanel StatementNum={5} onClose={() => {}} />);
  expect(await screen.findByText("The statement has been deleted")).toBeTruthy();
});

test("Limited (Custom): what was selected is ticked, a payment brings its procedure along, and OK makes it", async () => {
  const onChoose = vi.fn();
  show(<SelectEntries PatNum={1} guarantor={1} selected={[procedure(2)]} onChoose={onChoose} onClose={() => {}} />);
  const grid = await screen.findByRole("grid", { name: "Entries" });
  expect(await screen.findByText("1 selected")).toBeTruthy();
  press("None");
  press("OK");
  const none = "Please select procedures, adjustments, payments, or claim payments first.";
  expect(await screen.findByText(none)).toBeTruthy();
  fireEvent.click(grid.querySelectorAll("[data-row] [data-check]")[1] as HTMLElement, { detail: 1 });
  await waitFor(() => expect(screen.getByText("2 selected")).toBeTruthy());
  press("OK");
  expect(onChoose).toHaveBeenCalledWith({
    kind: "limited",
    body: expect.objectContaining({ PatNum: 1, ProcNums: [1], PayNums: [5], LimitedCustomFamily: "Patient" }),
  });
});
