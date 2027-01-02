// SPDX-License-Identifier: AGPL-3.0-or-later
// The sign-in ends while a perio exam is being typed: what becomes of the numbers, under the real cover.
import { act, cleanup, fireEvent, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { currentSession, type Session, setSession } from "../../api/client";
import { SessionGate } from "../../app/session";
import { begin, known, problem, saves, serve } from "./testServer";
import { usePerio } from "./usePerio";

const wrapper = ({ children }: { children: ReactNode }) => <SessionGate>{children}</SessionGate>;
beforeEach(() => {
  begin();
  vi.stubGlobal("fetch", serve);
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
});

const lost = vi.fn();
async function open() {
  lost.mockClear();
  const hook = renderHook(() => usePerio(912, lost), { wrapper });
  await waitFor(() => expect(hook.result.current?.now.entering).toBeTruthy());
  return { ...hook, first: currentSession() as Session };
}
const digit = (number: number) => ({ do: "number", key: { digit: number } }) as const;
const aMoment = () => act(() => new Promise((done) => setTimeout(done, 50)));
const colleague = (first: Session): Session => ({
  ...first,
  SessionId: "s3",
  User: { UserNum: 2, UserName: "B. Example" },
});

test("numbers that were refused because nobody was signed in go out once the same person is signed in again", async () => {
  const { result, first } = await open();
  known.instead = [["PUT", "/perioexams/2/Measures", () => problem(401, "session_ended")]];
  act(() => result.current.act(digit(4)));
  await waitFor(() => expect(result.current.now.trouble?.is).toBe("refused"));
  expect(currentSession()).toBeNull();
  await aMoment();
  expect(saves()).toHaveLength(1);
  act(() => setSession({ ...first, SessionId: "s2" }));
  await waitFor(() => expect(result.current.now.savedAt).not.toBeNull());
  expect(result.current.now.trouble).toBeNull();
  expect(saves()).toHaveLength(2);
  expect(saves()[1]?.body).toEqual(saves()[0]?.body);
  expect(saves()[1]?.headers.get("Openpms-Session")).toBe("s2");
});

test("nothing goes out in the name of another person who signs in, nor do they read of it", async () => {
  const { result, first } = await open();
  known.instead = [["PUT", "/perioexams/2/Measures", () => problem(401, "session_ended")]];
  act(() => result.current.act(digit(4)));
  await waitFor(() => expect(result.current.now.trouble?.is).toBe("refused"));
  act(() => setSession(colleague(first)));
  await aMoment();
  fireEvent.click(screen.getByRole("button", { name: "Go on as B. Example" }));
  await aMoment();
  expect(saves()).toHaveLength(1);
  expect(lost).not.toHaveBeenCalled();
});

test("numbers that go out when one leaves the exam don't go with another person's sign-in", async () => {
  known.savesWhileTyping = false;
  const { result, first } = await open();
  act(() => result.current.act(digit(4)));
  await aMoment();
  expect(result.current.keeper.isUnsaved).toBe(true);
  act(() => setSession(null));
  act(() => setSession(colleague(first)));
  await aMoment();
  fireEvent.click(screen.getByRole("button", { name: "Go on as B. Example" }));
  await aMoment();
  expect(saves()).toHaveLength(0);
  expect(lost).not.toHaveBeenCalled();
});
