// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests of Workflow's page: a made-up web server with somebody signed in.
import { render } from "@testing-library/react";
import { vi } from "vitest";
import { Frame } from "../../app/Frame";
import { makeWorkflow } from "./made-up/workflow.mjs";

const say = (body: unknown, status = 200) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status: body === undefined ? 204 : status,
    headers: { "Content-Type": "application/json", ETag: '"7"' },
  });

/** December 31, 2026, 9:12 AM in the practice. */
export const now = new Date("2026-12-31T17:12:00Z");
export const people = [
  { PatNum: 81, LName: "Sample", FName: "Alex" },
  { PatNum: 82, LName: "Trial", FName: "Nora" },
  { PatNum: 83, LName: "Example", FName: "Ines" },
  { PatNum: 84, LName: "Test", FName: "Sam" },
  { PatNum: 85, LName: "Model", FName: "Kim" },
];

type Given = Record<string, unknown>;

/** `own["GET /workflow/jobs"] = () => ...` gives another answer. */
export function serve(granted: readonly string[] = ["WorkflowSetup", "FamilyModule"]) {
  const asked: { name: string; given: Given; ifMatch: string | null }[] = [];
  const own: Record<string, (given: Given) => unknown> = {};
  const User = { UserNum: 1, UserName: "Fran" };
  vi.useFakeTimers({ toFake: ["Date"], now });
  const refuse = (status: number, code: string, title: string, more = {}) =>
    say({ type: "about:blank", title, status, code, ...more }, status);
  const workflow = makeWorkflow({ start: now.getTime(), people, refuse });
  const routes: Record<string, (asked: { nums: number[]; given: Given }) => unknown> = {
    ...workflow.routes,
    "GET /settings/catalog": workflow.catalog,
    "GET /settings/values": workflow.values,
    "PUT /settings/values": ({ given }) => workflow.setValues(given.Values),
    "POST /records/Names": ({ given }) => workflow.names(given.Records),
    "GET /tasklists/Tree": () => ({
      Items: [
        { TaskListNum: 5, Descript: "Front desk", Parent: 0, IsArchived: false },
        { TaskListNum: 6, Descript: "Calls", Parent: 5, IsArchived: false },
      ],
    }),
    "GET /app/session": () => ({
      SessionId: "s1",
      CsrfToken: "c",
      User,
      EndsAt: "2030-01-01T00:00:00Z",
      IdleMinutes: 20,
      Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
      Version: "0",
    }),
    "GET /auth/me": () => ({ User, Permissions: granted.map((PermType) => ({ PermType })) }),
    "GET /capabilities": () => ({ TimeZone: "America/Los_Angeles" }),
  };
  vi.stubGlobal(
    "fetch",
    async (address: string, { method = "GET", body, headers }: RequestInit & { body?: string } = {}) => {
      const { pathname, searchParams } = new URL(address, "http://localhost");
      const name = `${method} ${pathname.replace("/api/v1", "")}`;
      if (name === "GET /referencedata")
        return say({
          Items: (searchParams.get("Lists") ?? "").split(",").map((Name) => ({ Name, Version: "1", Rows: [] })),
          ServerDateTime: now.toISOString(),
        });
      const given: Given = body ? JSON.parse(body) : Object.fromEntries(searchParams);
      const nums = [...name.matchAll(/\/(\d+)/g)].map(([, number]) => Number(number));
      asked.push({ name, given, ifMatch: new Headers(headers).get("If-Match") });
      try {
        const answer = own[name] ? own[name](given) : routes[name.replace(/\/\d+/g, "/{}")]?.({ nums, given });
        return answer instanceof Response ? answer : say(answer);
      } catch (refused) {
        if (refused instanceof Response) return refused;
        throw refused;
      }
    },
  );
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      close() {}
    },
  );
  const reads = /\/(Names|Preview)$/;
  const saves = () =>
    asked.filter(({ name }) => /^(POST|PUT|DELETE) \/(workflow|settings)/.test(name) && !reads.test(name));
  return { asked, own, refuse, saves };
}

export function open(address: string) {
  history.replaceState(null, "", address);
  render(<Frame />);
}
