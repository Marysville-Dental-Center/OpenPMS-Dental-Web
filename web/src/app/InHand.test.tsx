// SPDX-License-Identifier: AGPL-3.0-or-later
// In a patient's hands: what shows, and that every way out of it leads to a sign-in.
import { createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ask, setSession } from "../api/client";
import { AskProvider, useAsk } from "../ui/Dialog";
import { useKeys } from "../ui/keys";
import { expectNoAxeFaults } from "../ui/testing";
import { isInHand } from "./hand";
import { InHand } from "./InHand";
import { SessionGate } from "./session";

// What a browser knows by itself.
document.head.append(Object.assign(document.createElement("style"), { textContent: "[hidden] { display: none }" }));

let signedIn = true;
let ways = ["Form", "Windows"];
const asked: string[] = [];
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
  asked.length = 0;
  history.replaceState(null, "", "/plan");
  vi.stubGlobal("fetch", async (address: string, { method }: { method: string }) => {
    asked.push(`${method} ${address}`);
    const say = (status: number, body?: unknown) =>
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      });
    if (address === "/app/signin" && method === "GET") return say(200, { Ways: ways, IsNameTyped: true, Users: [] });
    if (address === "/app/signin") {
      signedIn = true;
      return say(200, session);
    }
    if (address === "/app/signout") {
      signedIn = false;
      return say(204);
    }
    return signedIn ? say(200, session) : say(401, { code: "not_signed_in", title: "", status: 401 });
  });
});
afterEach(() => {
  cleanup();
  setSession(null);
  localStorage.clear();
  vi.unstubAllGlobals();
});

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
          isDone={isDone}
          onBack={() => setHanded(false)}
        >
          <button type="button" onClick={() => setDone(true)}>
            Sign
          </button>
        </InHand>
      )}
    </main>
  );
}
function open() {
  const root = createRootRoute({ component: Outlet });
  const routes = ["/plan", "/other"].map((path) =>
    createRoute({ getParentRoute: () => root, path, component: path === "/plan" ? Plan : () => <h1>Other page</h1> }),
  );
  const router = createRouter({ routeTree: root.addChildren(routes) });
  render(
    <SessionGate>
      <AskProvider>
        <RouterProvider router={router as never} />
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
  fireEvent.change(await screen.findByLabelText("User"), { target: { value: "fdummy" } });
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
  await act(async () => void (await ask("getAuthMe").catch(() => {})));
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
