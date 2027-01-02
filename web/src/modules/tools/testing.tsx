// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: the whole frame at one address, with the made-up practice of made-up/, and what the page asked it.
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import { Frame } from "../../app/Frame";
import { makeLists, makeTools, people } from "./made-up/tools.mjs";

export const today = "2026-12-31";
afterEach(cleanup);

export interface Asked {
  /** "GET /audit/trail" */
  name: string;
  query: Record<string, string>;
  headers: Headers;
  // biome-ignore lint/suspicious/noExplicitAny: what a page sends is looked at member by member
  body: any;
}

/** What the server says no with. */
export class Refusal extends Error {
  readonly problem: { status: number; code: string; title: string };
  constructor(status: number, code: string, title: string, more: object = {}) {
    super(title);
    this.problem = { type: "about:blank", title, status, code, ...more } as Refusal["problem"];
  }
}
/** The connection breaks: nobody knows whether the server did it. */
export const lost = (): never => {
  throw new TypeError("Failed to fetch");
};

const lists: Record<string, readonly object[]> = {
  Userods: [
    { UserNum: 1, UserName: "Fran Dummy", IsHidden: false },
    { UserNum: 2, UserName: "Dr. Example", IsHidden: false },
    { UserNum: 3, UserName: "pfront", IsHidden: false },
    { UserNum: 5, UserName: "oldhand", IsHidden: true },
  ],
};

/** Opens the page at an address. `instead` may answer before the made-up practice does: a body, or a `Refusal` thrown. */
export function open(
  address: string,
  {
    has,
    instead,
    prefs = {},
    rows = {},
    checksTransfers = false,
    can = [],
  }: {
    has: readonly string[];
    instead?: (asked: Asked) => object | undefined;
    prefs?: Record<string, string>;
    rows?: Record<string, Record<string, unknown>[]>;
    /** The server looks at each payment before it deletes transfers. */
    checksTransfers?: boolean;
    /** What else this server lists: `["/employers/Combine", "AsksPermission"]`. */
    can?: readonly (readonly [Path: string, feature: string])[];
  },
) {
  cleanup();
  vi.setSystemTime(new Date(`${today}T17:00:00-08:00`));
  const User = { UserNum: 1, UserName: "Fran Dummy" };
  const session = { user: { ...User, has } };
  const pass = Symbol("pass");
  const own = { ...makeLists(), ...rows };
  const all = makeTools({
    today,
    lists: own,
    refuse: (status, code, title, more) => new Refusal(status, code, title, more),
    needs: ({ user }, ...permissions) => {
      if (!permissions.some((one) => user.has.includes(one)))
        throw new Refusal(403, "permission_denied", "Not permitted", { Permissions: permissions });
    },
  });
  const ServerDateTime = `${today}T17:00:00-08:00`;
  const rowsOf = (name: string): readonly object[] =>
    name === "Prefs"
      ? Object.entries({ AuditTrailEntriesDisplayed: "50", ...prefs }).map(([PrefName, ValueString]) => ({
          PrefName,
          ValueString,
        }))
      : (own[name] ?? lists[name] ?? []);
  const fixed: Record<string, (query: URLSearchParams, body: { PatNums?: number[]; LName?: string }) => object> = {
    "GET /app/session": () => ({
      SessionId: "s1",
      CsrfToken: "c",
      User,
      EndsAt: "2030-01-01T00:00:00Z",
      IdleMinutes: 20,
      Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
      Version: "0",
    }),
    "GET /auth/me": () => ({ User, Permissions: has.map((PermType) => ({ PermType })) }),
    "GET /capabilities": () => ({
      TimeZone: "America/Los_Angeles",
      Parts: [
        {
          Name: "x",
          Resources: [
            {
              Path: "/workflow/billingcharges/FamilyBalancer",
              Since: "1.0",
              Features: checksTransfers ? ["TransfersChecked"] : [],
            },
            ...can.map(([Path, feature]) => ({ Path, Since: "1.1", Features: [feature] })),
          ],
        },
      ],
    }),
    "GET /referencedata": (query) => ({
      Items: (query.get("Lists") ?? "").split(",").map((Name) => ({ Name, Version: "1", Rows: rowsOf(Name) })),
      ServerDateTime,
    }),
    "POST /patients/Search": (_query, { PatNums, LName }) => ({
      Items: people.filter((one) => (PatNums ? PatNums.includes(one.PatNum) : one.LName.startsWith(LName ?? ""))),
      HasMore: false,
      ServerDateTime,
    }),
  };
  const asked: Asked[] = [];
  const routes = Object.entries(all).map(([name, give]) => ({
    pattern: new RegExp(`^${name.replaceAll("{}", "(\\d+)")}$`),
    give,
  }));
  vi.stubGlobal("fetch", async (to: string, how: { method?: string; headers?: HeadersInit; body?: string } = {}) => {
    const { method = "GET" } = how;
    const { pathname, searchParams } = new URL(to, "http://localhost");
    const name = `${method} ${pathname.replace(/^\/api\/v1/, "")}`;
    const body = how.body ? JSON.parse(how.body) : undefined;
    const say = (given: unknown, status = given === undefined ? 204 : 200) =>
      new Response(given === undefined ? null : JSON.stringify(given), {
        status,
        headers: { "Content-Type": "application/json", ETag: '"1"', "Openpms-As-Of": "a.1" },
      });
    const own = fixed[name];
    if (own) return say(own(searchParams, body ?? {}));
    const one: Asked = { name, query: Object.fromEntries(searchParams), headers: new Headers(how.headers), body };
    asked.push(one);
    try {
      const early = instead?.(one);
      if (early) return say(early);
      for (const { pattern, give } of routes) {
        const found = pattern.exec(name);
        if (!found) continue;
        return say(give({ query: searchParams, nums: found.slice(1).map(Number), body, session, pass }));
      }
      return say({ type: "about:blank", title: `No ${name}`, status: 404, code: "operation_not_allowed" }, 404);
    } catch (fault) {
      if (fault instanceof Refusal) return say(fault.problem, fault.problem.status);
      throw fault;
    }
  });
  const streams = new Set<EventTarget>();
  let events = 0;
  /** The stream says that a colleague has changed something, which `change` does in the rows. */
  const theySave = async (Type: string, change: () => void) => {
    change();
    events += 1;
    const data = JSON.stringify({ EventNum: events, Type, ServerDateTime });
    await act(async () => {
      for (const one of streams) one.dispatchEvent(new MessageEvent("change", { data }));
      await new Promise((done) => setTimeout(done, 300));
    });
  };
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      constructor() {
        super();
        streams.add(this);
      }
      close() {
        streams.delete(this);
      }
    },
  );
  Element.prototype.scrollIntoView = () => {};
  history.replaceState(null, "", address);
  act(() => void render(<Frame />));
  return { asked, rows: own, theySave, of: (name: string) => asked.filter((one) => one.name === name) };
}
