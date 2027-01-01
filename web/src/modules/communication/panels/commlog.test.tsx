// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel as another module opens it, in its frame: what one sees, what goes to the API, and when it saves by itself.
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { PracticeTime } from "../../../app/clock";
import { newMemory } from "../../../app/data";
import { NoticeProvider } from "../../../app/notice";
import { SidePanelProvider, useSidePanel } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { AskProvider } from "../../../ui/Dialog";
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
const def = (DefNum: number, ItemName: string, ItemValue = "") => ({
  DefNum,
  Category: "CommLogTypes",
  ItemOrder: DefNum,
  ItemName,
  ItemValue,
  IsHidden: false,
});
const stored = {
  CommlogNum: 6100,
  PatNum: 912,
  CommDateTime: "2027-01-11T10:05:42-08:00",
  CommType: 1,
  Mode_: "Phone",
  SentOrReceived: "Sent",
  Note: "Asked for the new card.",
  UserNum: 2,
  Signature: "",
  DateTEntry: "2027-01-11T10:05:42-08:00",
};

let granted: { PermType: string; DateLimit?: string }[];
let prefs: Record<string, string>;
let row: Record<string, unknown> | null;
let asked: { method: string; path: string; body: Record<string, unknown> | undefined; key: string | null }[];
/** Saves that are done, but whose answer never comes. */
let lost: number;
let refusal: { status: number; code: string } | null;
const saves = () => asked.filter(({ method, path }) => method !== "GET" && path.includes("commlogs"));

/** The server has kept an earlier version. */
let hasEarlier = true;
async function serve(
  address: string,
  { method = "GET", body, headers }: { method?: string; body?: string; headers?: HeadersInit } = {},
) {
  const say = (status: number, answer: unknown) =>
    new Response(status === 204 ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ETag: '"1"' },
    });
  const path = address.replace("/api/v1", "");
  const given = body ? JSON.parse(body) : undefined;
  asked.push({ method, path, body: given, key: new Headers(headers).get("Idempotency-Key") });
  const [plain = ""] = path.split("?");
  if (refusal && method !== "GET" && plain.startsWith("/commlogs"))
    return say(refusal.status, { type: "about:blank", title: "No", ...refusal });
  if (plain === "/app/session") return say(200, session);
  if (plain === "/auth/me") return say(200, { Permissions: granted });
  if (plain === "/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (plain === "/patients/Search")
    return say(200, { Items: [{ PatNum: 912, LName: "Demo", FName: "Ines", PatStatus: "Patient" }] });
  if (plain === "/referencedata") {
    const rows: Record<string, unknown[]> = {
      Defs: [def(1, "Insurance"), def(2, "Misc", "MISC")],
      Prefs: Object.entries(prefs).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
      AutoNotes: [{ AutoNoteNum: 1, AutoNoteName: "Call", MainText: 'Called [Prompt:"Who"] back.' }],
      AutoNoteControls: [
        {
          AutoNoteControlNum: 1,
          Descript: "Who",
          ControlType: "OneResponse",
          ControlLabel: "Who was called?",
          ControlOptions: "Ines\nher mother",
        },
      ],
      Userods: [
        { UserNum: 1, UserName: "Fran Dummy" },
        { UserNum: 2, UserName: "R. Muster" },
      ],
    };
    const names = new URL(address, "http://x").searchParams.get("Lists")?.split(",") ?? [];
    return say(200, {
      Items: names.map((Name) => ({ Name, Version: "1", Rows: rows[Name] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  }
  if (plain === "/commloghists")
    return say(200, {
      Items: hasEarlier
        ? [{ ...stored, CommlogHistNum: 1, Note: "Asked.", DateTEntry: "2027-01-12T08:07:00-08:00" }]
        : [],
    });
  if (method !== "GET" && lost > 0) {
    lost -= 1;
    throw new TypeError("Failed to fetch");
  }
  if (method === "POST") {
    row = { ...given, CommlogNum: 7 };
    return say(201, row);
  }
  if (method === "PUT") {
    row = { ...row, ...given };
    return say(200, row);
  }
  if (method === "DELETE") {
    row = null;
    return say(204, null);
  }
  return row ? say(200, row) : say(404, { type: "about:blank", title: "", status: 404, code: "not_found" });
}

/** A page that opens panels, in what the frame has around it. */
function Page() {
  const { panel } = useSidePanel();
  const openPanel = useOpenPanel();
  return (
    <>
      <button type="button" onClick={() => void openPanel("commlog", { PatNum: 912 })}>
        New
      </button>
      <button type="button" onClick={() => void openPanel("commlog", { CommlogNum: 6100 })}>
        Old
      </button>
      <button type="button" onClick={() => void openPanel("letters", { PatNum: 912 })}>
        Another
      </button>
      <button type="button" onClick={() => void openPanel("commlog", { PatNum: 912 }, { comesBack: true })}>
        Within
      </button>
      {panel}
    </>
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"], now: Date.parse("2027-01-12T17:05:30Z") });
  granted = [{ PermType: "CommlogCreate" }, { PermType: "CommlogEdit" }, { PermType: "ChartModule" }];
  prefs = { CommLogAutoSave: "1" };
  row = stored;
  asked = [];
  refusal = null;
  lost = 0;
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal(
    "EventSource",
    class {
      addEventListener() {}
      close() {}
    },
  );
  setSession(session);
});
afterEach(() => {
  // First nobody is signed in any more, so that nothing is deleted after the test.
  act(() => setSession(null));
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function open(which: "New" | "Old") {
  const memory = newMemory();
  const root = createRootRoute({
    component: () => (
      <QueryClientProvider client={memory}>
        <PracticeTime>
          <AskProvider>
            <NoticeProvider>
              <SidePanelProvider>
                <Page />
              </SidePanelProvider>
            </NoticeProvider>
          </AskProvider>
        </PracticeTime>
      </QueryClientProvider>
    ),
    notFoundComponent: () => null,
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ["/one"] }) });
  render(<RouterProvider router={router as never} />);
  fireEvent.click(await screen.findByRole("button", { name: which }));
  const note = (await screen.findByLabelText("Note")) as HTMLTextAreaElement;
  // The panel that says "Loading" before is another one.
  const panel = screen.getByRole("complementary", { name: "Commlog" });
  return { panel, note };
}
const write = (note: HTMLElement, value: string) => fireEvent.change(note, { target: { value } });
const wait = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000));
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const isGone = () => waitFor(() => expect(screen.queryByRole("complementary", { name: "Commlog" })).toBeNull());

test("a new one: what stands there, the cursor in the note, and Save closes it", async () => {
  prefs = {};
  const { panel, note } = await open("New");
  await within(panel).findByText("Demo, Ines");
  expect(document.activeElement).toBe(note);
  expect((within(panel).getByLabelText(/^Date/) as HTMLInputElement).value).toBe("01/12/2027");
  expect((within(panel).getByLabelText(/^Time/) as HTMLInputElement).value).toBe("9:05 AM");
  expect(within(panel).getByRole("radio", { name: "Received", checked: true })).toBeTruthy();
  await expectNoAxeFaults(panel);
  write(note, "Asked to move.");
  await wait(30);
  expect(saves()).toEqual([]);
  fireEvent.click(within(panel).getByRole("radio", { name: "Sent" }));
  press("Save");
  await isGone();
  expect(saves().map(({ method, body }) => [method, body])).toEqual([
    [
      "POST",
      {
        PatNum: 912,
        CommDateTime: "2027-01-12T17:05:00.000Z",
        CommType: 2,
        Mode_: "Phone",
        SentOrReceived: "Sent",
        Note: "Asked to move.",
      },
    ],
  ]);
});

test("an auto note goes in where the cursor is, and what was skipped is answered later", async () => {
  prefs = {};
  const { panel, note } = await open("New");
  expect(within(panel).queryByRole("button", { name: "Edit Auto Note" })).toBeNull();
  write(note, "Before. After.");
  note.setSelectionRange(8, 8);
  press("Auto Note");
  fireEvent.click(await screen.findByLabelText("Select Auto Note"));
  fireEvent.click(await screen.findByRole("option", { name: "Call" }));
  press("Skip For Now");
  press("Insert");
  const mixed = (await screen.findByLabelText("Note")) as HTMLTextAreaElement;
  expect(mixed.value).toBe('Before. Called [Prompt:"Who"] back.After.');
  expect(document.activeElement).toBe(mixed);
  press("Edit Auto Note");
  fireEvent.click(await screen.findByRole("radio", { name: "her mother" }));
  press("Save");
  expect(((await screen.findByLabelText("Note")) as HTMLTextAreaElement).value).toBe(
    "Before. Called her mother back.After.",
  );
  expect(screen.queryByRole("button", { name: "Edit Auto Note" })).toBeNull();
  // Nothing was stored by either of them.
  expect(saves()).toEqual([]);
  press("Save");
  await isGone();
  expect(saves().map(({ body }) => body?.Note)).toEqual(["Before. Called her mother back.After."]);
});

test("it saves itself every ten seconds, only when something was written, and Save ends it", async () => {
  const { panel, note } = await open("New");
  await wait(30);
  expect(saves()).toEqual([]);
  write(note, "Asked");
  await wait(10);
  await within(panel).findByText(/Last at 9:0\d AM/);
  await wait(20);
  expect(saves()).toHaveLength(1);
  write(note, "Asked to move.");
  // With a date that can't be read nothing goes out.
  fireEvent.change(within(panel).getByLabelText(/^Date/), { target: { value: "13/45" } });
  await wait(20);
  expect(saves()).toHaveLength(1);
  fireEvent.change(within(panel).getByLabelText(/^Date/), { target: { value: "01/12/2027" } });
  press("Save");
  await isGone();
  expect(saves().map(({ method, body }) => [method, body?.Autosave ?? body?.OfNewEntry, body?.Note])).toEqual([
    ["POST", true, "Asked"],
    ["PUT", "Save", "Asked to move."],
  ]);
});

test("Ctrl+Enter saves and closes it once, so the panel from before is there again", async () => {
  prefs = {};
  await open("Old");
  press("Within");
  // The one from before is still there below it, hidden.
  const field = () => within(screen.getByRole("complementary")).getByLabelText<HTMLTextAreaElement>("Note");
  const note = await waitFor(() => {
    expect(field().value).toBe("");
    return field();
  });
  write(note, "Asked");
  fireEvent.keyDown(note, { key: "Enter", ctrlKey: true });
  await waitFor(() => expect(saves().map(({ method }) => method)).toEqual(["POST"]));
  await waitFor(() => expect(field().value).not.toBe("Asked"));
  await screen.findByRole("button", { name: "Delete" });
});

test("closed without Save it asks, and deletes what saved itself", async () => {
  const { panel, note } = await open("New");
  write(note, "Asked");
  await wait(10);
  await within(panel).findByText(/Last at/);
  press("Close");
  fireEvent.click(await screen.findByRole("button", { name: "Stay" }));
  expect(saves()).toHaveLength(1);
  press("Close");
  fireEvent.click(await screen.findByRole("button", { name: "Leave without saving" }));
  await isGone();
  await waitFor(() => expect(saves().at(-1)?.path).toBe("/commlogs/7?Reason=AutosaveDiscarded"));
});

test("another panel in its place asks and deletes too", async () => {
  const { panel, note } = await open("New");
  write(note, "Asked");
  await wait(10);
  await within(panel).findByText(/Last at/);
  press("Another");
  fireEvent.click(await screen.findByRole("button", { name: "Leave without saving" }));
  await isGone();
  await waitFor(() => expect(row).toBeNull());
});

test("when the session has ended, what saved itself stays", async () => {
  const { panel, note } = await open("New");
  write(note, "Asked");
  await wait(10);
  await within(panel).findByText(/Last at/);
  act(() => setSession(null));
  write(note, "Asked to move.");
  await wait(20);
  cleanup();
  await wait(1);
  expect(saves().map(({ method }) => method)).toEqual(["POST"]);
});

test("what couldn't be saved says so, and is tried again", async () => {
  const { panel, note } = await open("New");
  refusal = { status: 422, code: "invalid" };
  write(note, "Asked");
  await wait(10);
  await within(panel).findByText(/Not saved yet/);
  refusal = null;
  await wait(10);
  await within(panel).findByText(/Last at/);
  expect(within(panel).queryByText(/Not saved yet/)).toBeNull();
});

test("no answer once: the same goes again by itself with the same key, then what was written since", async () => {
  const { panel, note } = await open("New");
  lost = 1;
  write(note, "Asked");
  await wait(10);
  await within(panel).findByText("Not saved yet. The server hasn't answered. It is sent again by itself.");
  expect(within(panel).queryByRole("button", { name: "Retry" })).toBeNull();
  await expectNoAxeFaults(panel);
  write(note, "Asked to move.");
  await wait(10);
  await within(panel).findByText(/Last at/);
  expect(within(panel).queryByText(/Not saved yet/)).toBeNull();
  const [first, again, since, ...others] = saves();
  expect(first?.key).toBeTruthy();
  expect(again).toEqual(first);
  expect(since).toMatchObject({ method: "PUT", body: { Note: "Asked to move.", OfNewEntry: "Autosave" } });
  expect(since?.key).not.toBe(first?.key);
  expect(others).toEqual([]);
});

test("no answer, and the note was emptied meanwhile: the same goes again all the same", async () => {
  const { panel, note } = await open("New");
  lost = 1;
  write(note, "Asked");
  await wait(10);
  await within(panel).findByText(/It is sent again by itself/);
  write(note, "");
  await wait(10);
  await waitFor(() => expect(within(panel).queryByText(/Not saved yet/)).toBeNull());
  const [first, again] = saves();
  expect(again).toEqual(first);
});

test("no answer twice: it stops, and Retry sends the same with the same key, then what was written since", async () => {
  const { panel, note } = await open("New");
  lost = 2;
  write(note, "Asked");
  await wait(10);
  await within(panel).findByText(/It is sent again by itself/);
  await wait(10);
  await within(panel).findByText(/may be in the chart already/);
  expect(within(panel).queryByText(/It is sent again by itself/)).toBeNull();
  write(note, "Asked to move.");
  await wait(20);
  expect(saves()).toHaveLength(2);
  await expectNoAxeFaults(panel);
  press("Retry");
  await within(panel).findByText(/Last at/);
  expect(within(panel).queryByText(/Not saved yet/)).toBeNull();
  const [first, second, third, since] = saves();
  expect(first?.key).toBeTruthy();
  expect([second, third]).toEqual([first, first]);
  expect(since).toMatchObject({ method: "PUT", body: { Note: "Asked to move.", OfNewEntry: "Autosave" } });
  write(note, "Asked to move it.");
  await wait(10);
  await waitFor(() => expect(saves()).toHaveLength(5));
});

test("no answer to Save: it stays open with what one wrote, and Retry ends as Save does", async () => {
  const { panel, note } = await open("New");
  lost = 1;
  write(note, "Asked");
  press("Save");
  await within(panel).findByText(/The server hasn't answered/);
  await wait(20);
  expect(note.value).toBe("Asked");
  expect(saves()).toHaveLength(1);
  press("Retry");
  await isGone();
  const [first, again, ...others] = saves();
  expect(again).toEqual(first);
  expect(others).toEqual([]);
});

test("no answer to Save, and the next try is refused for itself: what is written then goes after the first, not beside it", async () => {
  const { panel, note } = await open("New");
  lost = 1;
  write(note, "Asked");
  press("Save");
  await within(panel).findByText(/The server hasn't answered/);
  refusal = { status: 503, code: "api_unreachable" };
  press("Retry");
  await waitFor(() => expect(saves().length).toBeGreaterThan(1));
  await within(panel).findByText(/The entry may be in the chart already/);
  refusal = null;
  write(note, "Asked to move.");
  await waitFor(() => expect(screen.getByRole("button", { name: "Save" }).getAttribute("aria-busy")).not.toBe("true"));
  press("Save");
  await isGone();
  const entered = saves().filter(({ method }) => method === "POST");
  expect(new Set(entered.map(({ key }) => key)).size).toBe(1);
  expect(entered.every(({ body }) => body?.Note === "Asked")).toBe(true);
  expect(saves().at(-1)).toMatchObject({ method: "PUT", body: { Note: "Asked to move." } });
});

test("left after one lost answer: it asks, finds the entry by sending the same again, and deletes it", async () => {
  const { panel, note } = await open("New");
  lost = 1;
  write(note, "Asked");
  await wait(10);
  await within(panel).findByText(/It is sent again by itself/);
  press("Close");
  fireEvent.click(await screen.findByRole("button", { name: "Leave without saving" }));
  await isGone();
  await waitFor(() => expect(saves().at(-1)?.path).toBe("/commlogs/7?Reason=AutosaveDiscarded"));
  const [first, again, ...others] = saves();
  expect(again).toEqual(first);
  expect(others).toHaveLength(1);
  expect(row).toBeNull();
});

test("left while it waits for a person: it asks, sends nothing, and says that it may be in the chart", async () => {
  const { panel, note } = await open("New");
  lost = 2;
  write(note, "Asked");
  await wait(10);
  await within(panel).findByText(/It is sent again by itself/);
  await wait(10);
  await within(panel).findByText(/may be in the chart already/);
  expect(within(panel).queryByText(/it is deleted again/)).toBeNull();
  press("Close");
  fireEvent.click(await screen.findByRole("button", { name: "Leave without saving" }));
  await isGone();
  await screen.findByText(/It may still be in the chart\. Look at the patient's commlogs\./);
  await wait(20);
  expect(saves()).toHaveLength(2);
});

test("the practice may want type, mode and direction chosen each time", async () => {
  prefs = { EnterpriseCommlogOmitDefaults: "1" };
  const { panel, note } = await open("New");
  write(note, "Asked");
  press("Save");
  await within(panel).findByText("Type is required.");
  within(panel).getByText("Mode is required.");
  within(panel).getByText("Sent or Received is required.");
  expect(saves()).toEqual([]);
});

test("a stored one never saves itself, and only what was changed goes out", async () => {
  const { panel, note } = await open("Old");
  expect(note.value).toBe("Asked for the new card.");
  within(panel).getByText("R. Muster");
  write(note, "Asked twice.");
  await wait(60);
  expect(saves()).toEqual([]);
  press("Save");
  await isGone();
  expect(saves().map(({ method, body }) => [method, body])).toEqual([["PUT", { Note: "Asked twice." }]]);
});

test("without an earlier version it doesn't claim that nothing was changed", async () => {
  hasEarlier = false;
  const { panel } = await open("Old");
  fireEvent.click(within(panel).getByRole("button", { name: "History" }));
  await within(panel).findByText("No earlier version is kept.");
  hasEarlier = true;
});

test("its history, and deleting it after a question", async () => {
  const { panel } = await open("Old");
  fireEvent.click(within(panel).getByRole("button", { name: "History" }));
  await within(panel).findByText("Asked.");
  within(panel).getByText("Until today, 8:07 AM");
  await expectNoAxeFaults(panel);
  refusal = { status: 409, code: "text_message" };
  const remove = async () => {
    press("Delete");
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
  };
  await remove();
  await within(panel).findByText("Not allowed to delete a commlog attached to a text message.");
  refusal = null;
  await remove();
  await isGone();
  expect(saves().at(-1)).toMatchObject({ method: "DELETE", path: "/commlogs/6100" });
});

test("without the right it can be read, and says what is missing", async () => {
  granted = [{ PermType: "ChartModule" }, { PermType: "CommlogEdit", DateLimit: "2027-01-11" }];
  const { panel, note } = await open("Old");
  expect(note.readOnly).toBe(true);
  within(panel).getByText(/To read only\. The permission "Commlog Edit" reaches only to/);
  expect(within(panel).queryByRole("button", { name: "Save" })).toBeNull();
  await expectNoAxeFaults(panel);
  press("New");
  await screen.findByText(/Not shown to you\. You need the permission "Commlog Create"/);
});

test("a signature goes with Save", async () => {
  prefs = {};
  const { panel, note } = await open("New");
  const box = within(panel).getByRole("img", { name: "Signature box" });
  fireEvent.pointerDown(box, { button: 0, clientX: 5, clientY: 6 });
  fireEvent.pointerMove(box, { clientX: 8, clientY: 9 });
  fireEvent.pointerUp(box);
  within(panel).getByRole("button", { name: "Clear signature" });
  write(note, "Asked");
  refusal = { status: 422, code: "card_number" };
  press("Save");
  await within(panel).findByText(/The note has a card number/);
  expect(saves()[0]?.body?.Drawn).toMatchObject({ Strokes: [[expect.any(Array), expect.any(Array)]] });
  expect(within(panel).queryByRole("button", { name: "Clear signature" })).toBeNull();
});
