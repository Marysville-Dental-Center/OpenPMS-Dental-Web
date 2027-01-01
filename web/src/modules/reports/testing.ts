// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests of the pages: a made-up web server with somebody signed in.
import { vi } from "vitest";
import { displayReports } from "./invented";

export interface Asked {
  name: string;
  body: Record<string, unknown> | undefined;
}
export type Answers = Record<string, (body: Record<string, unknown>) => unknown>;

export const say = (body: unknown, status = 200) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status: body === undefined ? 204 : status,
    headers: { "Content-Type": "application/json", ETag: '"1"' },
  });
export const refuse = (status: number, code: string, more = {}) =>
  say({ type: "about:blank", title: "No", status, code, ...more }, status);

/** January 12, 2027, 10 AM in the practice. `answers` by "GET /reports"; a `Response` goes out as it is. */
export function serve(granted: () => readonly object[], answers: () => Answers, rows: Record<string, object[]> = {}) {
  const asked: Asked[] = [];
  const User = { UserNum: 1, UserName: "Front Desk" };
  const lists: Record<string, readonly object[]> = { DisplayReports: displayReports, ...rows };
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-12T18:00:00Z") });
  vi.stubGlobal("fetch", async (address: string, { method = "GET", body }: { method?: string; body?: string }) => {
    const { pathname, searchParams } = new URL(address, "http://localhost");
    const name = `${method} ${pathname.replace("/api/v1", "")}`;
    const sent = body ? JSON.parse(body) : undefined;
    asked.push({ name, body: sent });
    const own = answers()[name];
    if (own) {
      const answer = own(sent ?? Object.fromEntries(searchParams));
      return answer instanceof Response ? answer : say(answer);
    }
    if (name === "GET /app/session")
      return say({
        SessionId: "s1",
        CsrfToken: "c",
        User,
        EndsAt: "2030-01-01T00:00:00Z",
        IdleMinutes: 20,
        Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
        Version: "0",
      });
    if (name === "GET /auth/me") return say({ User, Permissions: granted() });
    if (name === "GET /capabilities") return say({ TimeZone: "America/Los_Angeles" });
    if (name === "GET /referencedata")
      return say({
        Items: (searchParams.get("Lists") ?? "")
          .split(",")
          .map((Name) => ({ Name, Version: "1", Rows: lists[Name] ?? [] })),
        ServerDateTime: new Date().toISOString(),
      });
    return say(undefined);
  });
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      close() {}
    },
  );
  return asked;
}
