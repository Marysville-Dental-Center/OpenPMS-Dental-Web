// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../api/client";
import { expectNoAxeFaults } from "../ui/testing";
import { SignIn } from "./SignIn";

const asked: { name: string; body: unknown }[] = [];
let answers: Record<string, [status: number, body: unknown]>;
const session = { SessionId: "s", CsrfToken: "c", User: { UserNum: 3, UserName: "Fran Dummy" } };
const ways = (...Ways: string[]) => [200, { Ways, IsNameTyped: true, Users: [] }] as [number, unknown];
const no = (status: number, code: string, more = {}) =>
  [status, { type: "", title: "", status, code, ...more }] as [number, unknown];
const several = no(409, "several_users", {
  Users: [
    { UserNum: 3, UserName: "Fran Dummy" },
    { UserNum: 4, UserName: "Dr. Example" },
  ],
});

beforeEach(() => {
  asked.length = 0;
  vi.stubGlobal("fetch", async (address: string, { method, body }: { method: string; body?: string }) => {
    const name = `${method} ${address}`;
    asked.push({ name, body: body && JSON.parse(body) });
    const [status, answer] = answers[name] ?? no(500, "test");
    return new Response(JSON.stringify(answer), { status, headers: { "Content-Type": "application/json" } });
  });
});
afterEach(() => {
  cleanup();
  setSession(null);
  localStorage.clear();
  vi.unstubAllGlobals();
});

const signedIn = vi.fn();
const start = (asksWindows = true) => {
  signedIn.mockClear();
  render(<SignIn asksWindows={asksWindows} onSignedIn={signedIn} />);
};
const press = async (name: string) => fireEvent.click(await screen.findByRole("button", { name }));
const windows = "Use this computer's Windows account";
const windowsAsked = () => asked.filter(({ name }) => name.startsWith("GET /app/signin/windows"));
const fill = async () => {
  fireEvent.change(await screen.findByLabelText("Windows account"), { target: { value: "frontdesk" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "invented" } });
};

test("the Windows account is asked for by itself only where it has worked before", async () => {
  answers = { "GET /app/signin": ways("Windows", "Form"), "GET /app/signin/windows": [200, session] };
  start();
  await screen.findByLabelText("Password");
  expect(windowsAsked()).toHaveLength(0);
  await press(windows);
  await waitFor(() => expect(signedIn).toHaveBeenCalledOnce());
  cleanup();

  start();
  await waitFor(() => expect(signedIn).toHaveBeenCalledOnce());
  cleanup();

  start(false);
  await screen.findByLabelText("Password");
  expect(windowsAsked()).toHaveLength(2);
  cleanup();

  // It doesn't work any more: the form, without a fault, and from now on a click is needed again.
  answers["GET /app/signin/windows"] = no(401, "no_windows_account");
  start();
  await screen.findByLabelText("Password");
  expect(screen.queryByText(/shows no Windows account/)).toBeNull();
  cleanup();
  start();
  await screen.findByLabelText("Password");
  expect(windowsAsked()).toHaveLength(3);
});

test("of several users one is chosen, and the password is sent again only then", async () => {
  answers = { "GET /app/signin": ways("Form"), "POST /app/signin": several };
  start();
  await fill();
  await press("Sign in");
  await screen.findByRole("button", { name: "Dr. Example" });
  await expectNoAxeFaults();
  expect(screen.queryByLabelText("Password")).toBeNull();
  answers["POST /app/signin"] = [200, session];
  await press("Dr. Example");
  await waitFor(() => expect(signedIn).toHaveBeenCalledOnce());
  expect(asked.at(-1)?.body).toEqual({ UserName: "frontdesk", Password: "invented", UserNum: 4 });
});

test("several users of the Windows account, and none of them chosen: the form is there again, empty", async () => {
  answers = {
    "GET /app/signin": ways("Windows", "Form"),
    "GET /app/signin/windows": several,
    "GET /app/signin/windows?UserNum=4": [200, session],
  };
  start();
  await press(windows);
  await press("None of these");
  expect((await screen.findByLabelText<HTMLInputElement>("Password")).value).toBe("");
  await press(windows);
  await press("Dr. Example");
  await waitFor(() => expect(signedIn).toHaveBeenCalledOnce());
});

test("why nobody is signed in stands there in words, and the password is gone", async () => {
  answers = { "GET /app/signin": ways("Form"), "POST /app/signin": no(403, "password_expired") };
  start();
  await fill();
  await press("Sign in");
  await screen.findByText(/has to be changed/);
  expect(screen.getByLabelText<HTMLInputElement>("Password").value).toBe("");
  answers["POST /app/signin"] = no(423, "locked_out", { Until: "2027-01-12T18:42:00Z" });
  await fill();
  await press("Sign in");
  await screen.findByText(/This user is locked until \d+:42 [AP]M/);
});

test("without the form there is the button alone", async () => {
  answers = { "GET /app/signin": ways("Windows"), "GET /app/signin/windows": no(403, "not_linked") };
  start();
  await press(windows);
  await screen.findByText(/No user of Open PMS belongs/);
  expect(screen.queryByLabelText("Password")).toBeNull();
});
