// SPDX-License-Identifier: AGPL-3.0-or-later
// A save that makes something new and gets no answer: the page is closed, only that very save goes again, and whoever leaves is warned.
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../api/client";
import { AskProvider } from "../ui/Dialog";
import { expectNoAxeFaults, giveSizes } from "../ui/testing";
import { newMemory } from "./data";
import { DoubtProvider } from "./doubt";
import { SidePanelProvider, useSidePanel } from "./panel";
import { troubleOf } from "./problems";
import { useSave } from "./saving";

giveSizes();

type Result = "lost" | { status: number; code?: string };
/** What the server answers, one after the other; then it saves. */
let results: Result[];
let sent: { body: { AdjNote?: string }; key: string | null }[];
let isUnsaved = () => false;

beforeEach(() => {
  results = [];
  sent = [];
  setSession({ SessionId: "s1", CsrfToken: "made up", User: { UserNum: 1, UserName: "Fran Dummy" } } as never);
  vi.stubGlobal("fetch", async (_: string, { body, headers }: RequestInit) => {
    sent.push({ body: JSON.parse(String(body)), key: new Headers(headers).get("Idempotency-Key") });
    const result = results.shift();
    if (result === "lost") throw new TypeError("lost");
    const { status, code } = result ?? { status: 201 };
    if (status >= 400 && !code) return new Response("made-up words of a proxy", { status });
    const answer = code ? { type: "about:blank", title: "Made-up refusal", status, code } : { AdjNum: 5 };
    const type = { "Content-Type": code ? "application/problem+json" : "application/json", ETag: '"v1"' };
    return new Response(JSON.stringify(answer), { status, headers: type });
  });
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
});

const adjustment = { PatNum: 912, AdjType: 7, AdjAmt: -5, AdjDate: "2027-01-12" };
function Form({ etag, hasOwnRule = false }: { etag?: string; hasOwnRule?: boolean }) {
  const [note, setNote] = useState("First");
  const [is, setIs] = useState("new");
  const { save } = useSave("createAdjustment", { record: "the adjustment", hasOwnRule });
  ({ isUnsaved } = useSidePanel());
  const send = async () => {
    const saved = await save({ Body: { ...adjustment, AdjNote: note } }, { etag });
    setIs(saved.ok ? "stored" : troubleOf(saved.error).title);
  };
  return (
    <>
      <label>
        Note <input value={note} onChange={({ target }) => setNote(target.value)} />
      </label>
      <button type="button" onClick={() => void send()}>
        Save
      </button>
      <output>{is}</output>
    </>
  );
}

const open = async (props: Parameters<typeof Form>[0] = {}) => {
  const root = createRootRoute({});
  const at = (path: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => root, path, component });
  const form = () => (
    <SidePanelProvider>
      <DoubtProvider>
        <Form {...props} />
      </DoubtProvider>
    </SidePanelProvider>
  );
  const routeTree = root.addChildren([at("/account", () => <h1>Account</h1>), at("/adjustment", form)]);
  const history = createMemoryHistory({ initialEntries: ["/account", "/adjustment"] });
  const router = createRouter({ routeTree, history });
  render(
    <QueryClientProvider client={newMemory()}>
      <AskProvider>
        <RouterProvider router={router as never} />
      </AskProvider>
    </QueryClientProvider>,
  );
  await screen.findByRole("button", { name: "Save" });
};
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const question = async () => within(await screen.findByRole("dialog", { name: "Save again?" }));
const isOpen = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
const keys = () => new Set(sent.map(({ key }) => key)).size;
const type = (value: string) => fireEvent.change(screen.getByLabelText("Note"), { target: { value } });

test("no answer: the page is closed, and Save again sends what was sent, whatever stands in the field by now", async () => {
  results = ["lost", "lost"];
  await open();
  await press("Save");
  const box = await question();
  box.getByText(
    "No answer came, so the adjustment may be saved already. Press Save again: it is saved only once. Then you can change it.",
  );
  expect(screen.getByRole("status").textContent).toBe("new");
  await expectNoAxeFaults();
  type("Second");
  await press("Save again");
  await waitFor(() => expect(sent).toHaveLength(2));
  await question();
  await press("Save again");
  await isOpen();
  expect(screen.getByRole("status").textContent).toBe("stored");
  expect(sent.map(({ body }) => body.AdjNote)).toEqual(["First", "First", "First"]);
  expect(keys()).toBe(1);
  expect(isUnsaved()).toBe(false);
});

test.each([
  { status: 422, code: "validation_failed" },
  { status: 409, code: "made_up_refusal" },
  // Claims that went: that is the answer, also to an earlier try.
  { status: 503, code: "acknowledgement_unavailable" },
])("a no to that save opens the page again, and then a change is another save: $status", async (refusal) => {
  results = ["lost", refusal];
  await open();
  await press("Save");
  await question();
  await press("Save again");
  await isOpen();
  expect(screen.getByRole("status").textContent).not.toBe("new");
  expect(isUnsaved()).toBe(false);
  type("Second");
  await press("Save");
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("stored"));
  expect(sent.map(({ body }) => body.AdjNote)).toEqual(["First", "First", "Second"]);
  expect(keys()).toBe(2);
});

test.each([
  { status: 409, code: "idempotency_in_progress" },
  { status: 409, code: "another_user" },
  { status: 502, code: "api_unreachable" },
])("a no to that try alone says nothing of the first one, so it stays closed: $code", async (refusal) => {
  results = ["lost", refusal];
  await open();
  await press("Save");
  await question();
  await press("Save again");
  await waitFor(() => expect(sent).toHaveLength(2));
  await question();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Save again" }).getAttribute("aria-busy")).not.toBe("true"),
  );
  expect(screen.getByRole("status").textContent).toBe("new");
  await press("Save again");
  await isOpen();
  expect(screen.getByRole("status").textContent).toBe("stored");
  expect(keys()).toBe(1);
});

test.each([
  { status: 500, code: "internal" },
  { status: 502, code: "upstream_failed" },
  { status: 504, code: "made_up_fault" },
  { status: 503 },
  { status: 503, code: "save_stopped" },
  { status: 503, code: "database_unavailable" },
  { status: 503, code: "settings_unavailable" },
])("after a fault of the server a part may be stored, so the same goes again: $status $code", async (fault) => {
  results = [fault, "lost"];
  await open();
  await press("Save");
  const first =
    /^Something went wrong, so the adjustment may be saved already\. Press Save again: it is saved only once\./;
  (await question()).getByText(first);
  type("Second");
  await press("Save again");
  await waitFor(() => expect(sent).toHaveLength(2));
  (await question()).getByText(first);
  await press("Save again");
  await isOpen();
  expect(screen.getByRole("status").textContent).toBe("stored");
  expect(sent.map(({ body }) => body.AdjNote)).toEqual(["First", "First", "First"]);
  expect(keys()).toBe(1);
});

test.each([
  { status: 502, code: "api_unreachable" },
  { status: 503, code: "store_unavailable" },
  { status: 503, code: "service_stopping" },
  { status: 502, code: "link_refused" },
])("a refusal before anything was done leaves the page open and shows its words: $status $code", async (refusal) => {
  results = [refusal];
  await open();
  await press("Save");
  await waitFor(() => expect(screen.getByRole("status").textContent).not.toBe("new"));
  expect(screen.queryByRole("dialog")).toBeNull();
  type("Second");
  await press("Save");
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("stored"));
  expect(sent.map(({ body }) => body.AdjNote)).toEqual(["First", "Second"]);
});

test("who leaves is warned first, and nothing is kept in the browser", async () => {
  results = ["lost"];
  await open();
  await press("Save");
  await question();
  // The same question as the browser's own, when the window is closed.
  expect(isUnsaved()).toBe(true);
  await press("Leave the page");
  await screen.findByText(/^What you saved here may be saved already\. Look whether it is there/);
  await press("Stay");
  await question();
  await press("Leave the page");
  await screen.findByRole("heading", { name: "Leave without an answer?" });
  await press("Leave");
  await screen.findByRole("heading", { name: "Account" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(sent).toHaveLength(1);
  expect([localStorage.length, sessionStorage.length]).toEqual([0, 0]);
});

test("with a version, and where the page has a rule of its own, the lost answer comes back at once", async () => {
  for (const props of [{ etag: '"v1"' }, { hasOwnRule: true }]) {
    results = ["lost"];
    await open(props);
    await press("Save");
    await waitFor(() => expect(screen.getByRole("status").textContent).not.toBe("new"));
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
  }
});
