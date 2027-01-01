// SPDX-License-Identifier: AGPL-3.0-or-later
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useToday } from "../ui/dates";
import { noteServerTime, nowIn, PracticeTime, serverNow } from "./clock";

afterEach(cleanup);

const seen: string[] = [];
function Page() {
  seen.push(useToday());
  return <h1>Page</h1>;
}
const start = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PracticeTime>
        <Page />
      </PracticeTime>
    </QueryClientProvider>,
  );

test("the tests run in another zone than the practice", () => {
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe("Pacific/Auckland");
});

test("the moment is the server's, and nobody is told one before an answer has said it", () => {
  expect(serverNow()).toBeNull();
  noteServerTime("no time");
  expect(serverNow()).toBeNull();
  const off = (moment: number) => Math.abs((serverNow() ?? 0) - Date.now() - moment);
  noteServerTime(new Date(Date.now() + 90_000).toISOString());
  expect(off(90_000)).toBeLessThan(1_000);
  // Less than a few seconds is the way here, and was measured all the same.
  noteServerTime(new Date(Date.now() + 2_000).toISOString());
  expect(off(0)).toBeLessThan(1_000);
});

test("no page is drawn before the practice's zone is known, and none with a wrong day; afterwards it is kept", async () => {
  const say = (body: object, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const answers = [say({ title: "Out of order", status: 400, code: "x" }, 400), say({ TimeZone: "Nowhere/None" })];
  vi.stubGlobal("fetch", () => Promise.resolve(answers.shift() ?? say({ TimeZone: "America/Los_Angeles" })));
  start();
  const retry = await screen.findByRole("button", { name: "Retry" });
  expect(seen).toEqual([]);
  fireEvent.click(retry);
  await screen.findByText("The practice's time zone isn't known");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByRole("heading", { name: "Page" });
  expect(new Set(seen)).toEqual(new Set([nowIn("America/Los_Angeles").day]));
  cleanup();
  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("away")));
  start();
  await screen.findByRole("heading", { name: "Page" });
  expect(new Set(seen).size).toBe(1);
});
