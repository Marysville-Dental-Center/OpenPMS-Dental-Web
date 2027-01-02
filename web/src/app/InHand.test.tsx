// SPDX-License-Identifier: AGPL-3.0-or-later
// In a patient's hands: what shows, and that every way out of it leads to a sign-in.
import { createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ask, currentSession, setSession } from "../api/client";
import { AskProvider, useAsk } from "../ui/Dialog";
import { useKeys } from "../ui/keys";
import { expectNoAxeFaults } from "../ui/testing";
import { isInHand } from "./hand";
import { handOverBlocked, InHand } from "./InHand";
import { NoticeProvider } from "./notice";
import { SidePanelProvider, useUnsaved } from "./panel";
import { SessionGate } from "./session";

// What a browser knows by itself.
document.head.append(Object.assign(document.createElement("style"), { textContent: "[hidden] { display: none }" }));

let signedIn = true;
let ways = ["Form", "Windows"];
const asked: string[] = [];
const bodies: unknown[] = [];
/** What the web server can: hold the session while a patient has it. */
let canHold = true;
/** Another answer than that it is held. */
let refuses: [status: number, body?: unknown] | null = null;
/** So long the web server thinks about it. */
let thinks = Promise.resolve();
/** When the web server ends it, and how often it gives more time. Null: it says nothing of either. */
let ends: { at: number; more: number } | null = null;
const told = () => (ends ? { HandEndsAt: new Date(ends.at).toISOString(), CanExtendHand: ends.more > 0 } : {});
/** The web server knows that a patient has it. */
let isHeld = false;
const session = {
  SessionId: "s",
  CsrfToken: "c",
  User: { UserNum: 1, UserName: "Fran Dummy" },
  IdleMinutes: null,
  EndsAt: "",
  Workstation: { Name: "", IsShared: false, HasHelper: false },
  Version: "0",
};
beforeEach(() => {
  signedIn = true;
  ways = ["Form", "Windows"];
  canHold = true;
  refuses = null;
  thinks = Promise.resolve();
  isHeld = false;
  ends = null;
  asked.length = 0;
  bodies.length = 0;
  history.replaceState(null, "", "/plan");
  vi.stubGlobal("fetch", async (address: string, { method, body }: { method: string; body?: string }) => {
    asked.push(`${method} ${address}`);
    const say = (status: number, body?: unknown) =>
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      });
    if (address === "/app/signin" && method === "GET") return say(200, { Ways: ways, IsNameTyped: true, Users: [] });
    if (address === "/app/signin") {
      signedIn = true;
      isHeld = false;
      return say(200, { ...session, SessionId: "s2" });
    }
    if (address === "/app/signout") {
      signedIn = false;
      return say(204);
    }
    if (address === "/app/hand") {
      bodies.push(JSON.parse(body ?? ""));
      await thinks;
      if (refuses) return say(...refuses);
      isHeld = true;
      return say(200, { ...session, CanHandOver: true, InHand: true, ...told() });
    }
    if (address === "/app/hand/more") {
      if (!ends?.more) return say(409, { code: "no_more_time", title: "", status: 409 });
      ends = { at: ends.at + 15 * 60_000, more: ends.more - 1 };
      return say(200, { ...session, CanHandOver: true, InHand: true, ...told() });
    }
    if (isHeld && signedIn && address !== "/app/session") return say(403, { code: "in_hand", title: "", status: 403 });
    if (signedIn && address.startsWith("/api/")) return say(200, { Own: address });
    return signedIn
      ? say(200, { ...session, ...(canHold && { CanHandOver: true }), InHand: isHeld })
      : say(401, { code: "not_signed_in", title: "", status: 401 });
  });
});
afterEach(() => {
  cleanup();
  setSession(null);
  localStorage.clear();
  vi.unstubAllGlobals();
});

/** What the patient fills. */
function Name() {
  const [name, setName] = useState("");
  useUnsaved(name !== "");
  return <input aria-label="Name" value={name} onChange={(event) => setName(event.target.value)} />;
}

let question: ReturnType<typeof useAsk>;
const pressed = vi.fn();
function Plan() {
  const [isHanded, setHanded] = useState(false);
  const [isDone, setDone] = useState(false);
  question = useAsk();
  useKeys([{ keys: "Ctrl+K", does: "Search", run: pressed }]);
  return (
    <main>
      <h1>Everything of the staff</h1>
      <button type="button" onClick={() => setHanded(true)}>
        Hand to patient
      </button>
      {isHanded && (
        <InHand
          title="Your treatment plan"
          practice="Example Dental Practice"
          about="Demo, Ines"
          saves={[
            { Operation: "signTreatPlan", Path: { TreatPlanNum: 4 } },
            { Operation: "signTreatPlan", Path: { TreatPlanNum: 6 } },
          ]}
          reads={[{ Operation: "getDocumentFile", Path: { DocNum: 7 } }]}
          isDone={isDone}
          onBack={() => setHanded(false)}
        >
          <button type="button" onClick={() => setDone(true)}>
            Sign
          </button>
          <Name />
        </InHand>
      )}
    </main>
  );
}
function open() {
  const root = createRootRoute({
    component: () => (
      <SidePanelProvider>
        <Outlet />
      </SidePanelProvider>
    ),
  });
  const routes = ["/plan", "/other"].map((path) =>
    createRoute({ getParentRoute: () => root, path, component: path === "/plan" ? Plan : () => <h1>Other page</h1> }),
  );
  const router = createRouter({ routeTree: root.addChildren(routes) });
  render(
    <SessionGate>
      <AskProvider>
        <NoticeProvider>
          <RouterProvider router={router as never} />
        </NoticeProvider>
      </AskProvider>
    </SessionGate>,
  );
  return router;
}
const staff = () => screen.queryByRole("heading", { name: "Everything of the staff" });
const hand = async () => {
  const router = open();
  fireEvent.click(await screen.findByRole("button", { name: "Hand to patient" }));
  await screen.findByRole("heading", { name: "Your treatment plan" });
  return router;
};
const signIn = async () => {
  fireEvent.change(await screen.findByLabelText("Windows account"), { target: { value: "fdummy" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "invented" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
};
const words = "Thank you. Please give this back to our staff.";

test("the patient sees what is theirs and nothing else, and no key or address leads away", async () => {
  const router = await hand();
  expect(staff()).toBeNull();
  await expectNoAxeFaults();
  fireEvent.keyDown(document.body, { key: "k", ctrlKey: true });
  expect(pressed).not.toHaveBeenCalled();
  const dialog = screen.getByRole("dialog");
  expect(fireEvent(dialog, new Event("cancel", { cancelable: true }))).toBe(false);
  await act(async () => {
    router.history.push("/other");
    history.back();
    await new Promise((done) => setTimeout(done, 50));
  });
  expect(location.pathname).toBe("/plan");
  expect(screen.getByRole("heading", { name: "Your treatment plan" })).toBeTruthy();
  // A question or a message of the staff's page doesn't come up over it.
  act(() => void question({ title: "About somebody else", text: "", yes: "Yes" }));
  expect(screen.queryByRole("dialog", { name: "About somebody else" })).toBeNull();
  expect(asked).not.toContain("POST /app/signout");
});

test("a web server that can't hold the session gets no patient: the button says so, and nothing opens", async () => {
  canHold = false;
  open();
  fireEvent.click(await screen.findByRole("button", { name: "Hand to patient" }));
  await act(async () => new Promise((done) => setTimeout(done, 20)));
  expect(screen.queryByRole("heading", { name: "Your treatment plan" })).toBeNull();
  expect(staff()).toBeTruthy();
  expect(isInHand()).toBe(false);
  expect(asked).not.toContain("POST /app/hand");
  expect(handOverBlocked({})).toEqual({ why: "This comes with a later version of the web server." });
  expect(handOverBlocked({ CanHandOver: true })).toEqual({});
});

test("nothing shows before the web server holds it", async () => {
  let go = () => {};
  thinks = new Promise((done) => {
    go = done;
  });
  open();
  fireEvent.click(await screen.findByRole("button", { name: "Hand to patient" }));
  await waitFor(() => expect(asked).toContain("POST /app/hand"));
  expect(screen.queryByRole("heading", { name: "Your treatment plan" })).toBeNull();
  // The stream, or a refusal, may say it before the answer is here: that is no reason for the cover.
  const now = currentSession();
  act(() => now && setSession({ ...now, InHand: true }));
  expect(staff()).toBeTruthy();
  expect(screen.queryByText(words)).toBeNull();
  await act(async () => go());
  await screen.findByRole("heading", { name: "Your treatment plan" });
  expect(staff()).toBeNull();
  expect(bodies).toEqual([
    {
      Saves: [4, 6].map((one) => ({ Method: "POST", Address: `/treatplans/${one}/Sign` })),
      Reads: ["/documents/7/File"],
    },
  ]);
});

test("a touch keeps it awake; after 25 minutes it says so, and after 30 it goes back to the staff", async () => {
  await hand();
  fireEvent.keyDown(document.body, { key: "a" });
  await waitFor(() => expect(asked).toContain("POST /app/active"));
  const began = Date.now();
  const clock = vi.spyOn(Date, "now");
  const after = (minutes: number) => {
    clock.mockReturnValue(began + minutes * 60_000);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
  };
  after(24);
  expect(screen.queryByText(/Please finish within five minutes/)).toBeNull();
  after(26);
  expect(screen.getByText(/Please finish within five minutes/)).toBeTruthy();
  after(28.5);
  expect(screen.getByText(/Your time is nearly over/)).toBeTruthy();
  after(31);
  clock.mockRestore();
  await screen.findByText(words);
  expect(asked).toContain("POST /app/signout");
});

test("the patient can have more time in the last two minutes, as long as the web server gives any", async () => {
  const began = Date.now();
  ends = { at: began + 30 * 60_000, more: 1 };
  await hand();
  const clock = vi.spyOn(Date, "now");
  const after = (minutes: number) => {
    clock.mockReturnValue(began + minutes * 60_000);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
  };
  const more = () => screen.queryByRole("button", { name: "I need more time" });
  after(26);
  expect(more()).toBeNull();
  after(28.5);
  fireEvent.click(more() as HTMLElement);
  await waitFor(() => expect(screen.queryByText(/nearly over/)).toBeNull());
  after(31);
  expect(screen.getByRole("heading", { name: "Your treatment plan" })).toBeTruthy();
  // That was the last one: only the line is left.
  after(43.5);
  expect(screen.getByText(/nearly over/)).toBeTruthy();
  expect(more()).toBeNull();
  after(46);
  clock.mockRestore();
  await screen.findByText(words);
  expect(asked).toContain("POST /app/signout");
});

test("when the web server says no, nothing is handed over and the staff reads why", async () => {
  refuses = [400, { code: "not_to_hand_over", title: "", status: 400 }];
  open();
  fireEvent.click(await screen.findByRole("button", { name: "Hand to patient" }));
  await screen.findByText(/It wasn't handed over\. This can't be given to a patient/);
  expect(staff()).toBeTruthy();
  expect(isInHand()).toBe(false);
  refuses = null;
  fireEvent.click(screen.getByRole("button", { name: "Hand to patient" }));
  await screen.findByRole("heading", { name: "Your treatment plan" });
});

test("what the page asks by itself rests so long, and is answered when the staff is back", async () => {
  await hand();
  asked.length = 0;
  const own = ask("getAuthMe");
  const stop = new AbortController();
  const left = ask("getAuthMe", {}, { signal: stop.signal });
  stop.abort();
  await expect(left).rejects.toThrow();
  // A save doesn't wait: it would come when nobody thinks of it any more.
  const other = ask("signTreatPlan", { Path: { TreatPlanNum: 5 }, Body: {} } as never, { idempotencyKey: "k" });
  await expect(other).rejects.toMatchObject({ code: "in_hand" });
  expect(asked).toEqual(["POST /api/v1/treatplans/5/Sign"]);
  expect(screen.getByRole("heading", { name: "Your treatment plan" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Give back" }));
  await signIn();
  expect((await own).data).toEqual({ Own: "/api/v1/auth/me" });
});

test("a refusal that comes when the staff is back already is no reason to wait", async () => {
  open();
  await waitFor(() => expect(staff()).toBeTruthy());
  isHeld = true;
  const late = ask("getAuthMe");
  // The next session begins before the answer is here.
  isHeld = false;
  const now = currentSession();
  act(() => now && setSession({ ...now, SessionId: "s2" }));
  expect((await late).data).toEqual({ Own: "/api/v1/auth/me" });
});

test("a page that is loaded while a patient has it shows only the sign-in, also without the mark", async () => {
  isHeld = true;
  open();
  await screen.findByText(words);
  expect(staff()).toBeNull();
  await screen.findByLabelText("Password");
  expect(screen.queryByRole("button", { name: /Windows account/ })).toBeNull();
});

test("another tab hears it from the web server, and goes on with the staff's next session", async () => {
  open();
  await waitFor(() => expect(staff()).toBeTruthy());
  isHeld = true;
  // It was on its way already: the refusal is no fault, and the page is covered.
  const late = ask("getAuthMe");
  await screen.findByText(words);
  expect(staff()).toBeNull();
  isHeld = false;
  act(() => void window.dispatchEvent(new Event("focus")));
  await waitFor(() => expect(staff()).toBeTruthy());
  expect((await late).data).toEqual({ Own: "/api/v1/auth/me" });
});

test("given back, the session ends, and only a password leads on to where the staff was", async () => {
  await hand();
  fireEvent.click(screen.getByRole("button", { name: "Give back" }));
  await screen.findByText(words);
  expect(asked).toContain("POST /app/signout");
  expect(staff()).toBeNull();
  // The account that this computer has anyway is no sign-in of the staff here.
  await screen.findByLabelText("Password");
  expect(screen.queryByRole("button", { name: /Windows account/ })).toBeNull();
  expect(asked.some((one) => one.includes("signin/windows"))).toBe(false);
  await signIn();
  await waitFor(() => expect(staff()).toBeTruthy());
  expect(isInHand()).toBe(false);
  expect(screen.queryByRole("heading", { name: "Your treatment plan" })).toBeNull();
});

test("with answers that aren't saved the patient is asked before it is given back", async () => {
  await hand();
  fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Ines" } });
  const give = () => fireEvent.click(screen.getByRole("button", { name: "Give back" }));
  give();
  const asks = screen.getByRole("dialog", { name: "Go back to the form?" });
  expect(asks.textContent).toContain("Your answers aren't saved yet.");
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("button", { name: "Go back to the form" }));
  expect(screen.queryByRole("dialog", { name: "Go back to the form?" })).toBeNull();
  expect((screen.getByRole("textbox", { name: "Name" }) as HTMLInputElement).value).toBe("Ines");
  expect(asked).not.toContain("POST /app/signout");

  give();
  fireEvent.click(screen.getByRole("button", { name: "Give back anyway" }));
  await screen.findByText(words);
  expect(asked).toContain("POST /app/signout");
});

test("when all is done the session ends at once", async () => {
  await hand();
  fireEvent.click(screen.getByRole("button", { name: "Sign" }));
  await screen.findByText(words);
  expect(signedIn).toBe(false);
  await expectNoAxeFaults();
});

test("loaded anew, whatever the address: the session ends before anything shows", async () => {
  await hand();
  cleanup();
  history.replaceState(null, "", "/other");
  asked.length = 0;
  open();
  await screen.findByText(words);
  expect(signedIn).toBe(false);
  expect(screen.queryByRole("heading", { name: "Other page" })).toBeNull();
  await signIn();
  await screen.findByRole("heading", { name: "Other page" });
});

test("another tab is covered as long as a patient has it, and doesn't go on by itself", async () => {
  open();
  await waitFor(() => expect(staff()).toBeTruthy());
  const told = () => act(() => void window.dispatchEvent(new StorageEvent("storage", { key: "openpms-in-hand" })));
  localStorage.setItem("openpms-in-hand", "1");
  told();
  await screen.findByText(words);
  expect(staff()).toBeNull();
  expect(screen.queryByRole("button", { name: /Go on as/ })).toBeNull();
  act(() => void window.dispatchEvent(new Event("focus")));
  expect(staff()).toBeNull();
  // The one who has signed in there goes on here too.
  localStorage.removeItem("openpms-in-hand");
  told();
  await waitFor(() => expect(staff()).toBeTruthy());
});

test("when the session ends by itself the cover lies over it, and nobody is in the hand after the sign-in", async () => {
  await hand();
  signedIn = false;
  // The page's own reads rest, so it is the patient's save that learns of it.
  const signing = { Path: { TreatPlanNum: 4 }, Body: {} } as never;
  await act(async () => void (await ask("signTreatPlan", signing, { idempotencyKey: "k" }).catch(() => {})));
  await screen.findByText(words);
  await signIn();
  await waitFor(() => expect(staff()).toBeTruthy());
  expect(screen.queryByRole("heading", { name: "Your treatment plan" })).toBeNull();
});

test("where there is no form, the Windows account is the only way, and it waits for a click", async () => {
  ways = ["Windows"];
  localStorage.setItem("openpms-windows-works", "1");
  await hand();
  fireEvent.click(screen.getByRole("button", { name: "Give back" }));
  await screen.findByRole("button", { name: /Windows account/ });
  expect(asked.some((one) => one.includes("signin/windows"))).toBe(false);
});
