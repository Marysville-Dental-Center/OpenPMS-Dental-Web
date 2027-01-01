// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: the whole frame at one address, with made-up hours, and what the page asked.
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import { Frame } from "../../app/Frame";
import { type Asked as Given, makeSchedules } from "./made-up/schedules.mjs";

/** A Tuesday. */
export const today = "2027-01-12";
afterEach(cleanup);

export interface Asked {
  name: string;
  query: Record<string, string>;
  headers: Headers;
  // biome-ignore lint/suspicious/noExplicitAny: what a page sends is looked at member by member
  body: any;
}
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

const provider = (ProvNum: number, Abbr: string, ProvColor: number, more = {}) => ({
  ProvNum,
  Abbr,
  ProvColor,
  ItemOrder: ProvNum,
  IsHidden: false,
  ...more,
});
const lists: Record<string, readonly object[]> = {
  Providers: [
    provider(1, "EXAM", 0x2b6cb0),
    provider(2, "SAMP", 0xc05621),
    provider(3, "MUST", 0x2f855a),
    provider(9, "GONE", 0, { IsHidden: true }),
  ],
  Employees: [
    { EmployeeNum: 11, FName: "Fran", LName: "Dummy", IsHidden: false },
    { EmployeeNum: 12, FName: "Bo", LName: "Helper", IsHidden: false },
  ],
  Operatories: [
    { OperatoryNum: 1, OpName: "Operatory 1", Abbrev: "Op 1", IsHidden: false, ClinicNum: null },
    { OperatoryNum: 2, OpName: "Operatory 2", Abbrev: "Op 2", IsHidden: false, ClinicNum: null },
  ],
};

export function open(
  address: string,
  {
    has = ["Schedules"],
    instead,
    prefs = {},
    rows = {},
  }: {
    has?: readonly string[];
    instead?: (asked: Asked) => object | undefined;
    prefs?: Record<string, string>;
    rows?: Record<string, readonly object[]>;
  } = {},
) {
  cleanup();
  vi.setSystemTime(new Date(`${today}T09:00:00-08:00`));
  const User = { UserNum: 1, UserName: "Fran Dummy" };
  const session = { user: { ...User, has } };
  const made = makeSchedules({
    today,
    providers: [1, 2, 3],
    employees: [11, 12],
    refuse: (status, code, title, more) => new Refusal(status, code, title, more),
    needs: ({ user }, ...permissions) => {
      if (!permissions.some((one) => user.has.includes(one)))
        throw new Refusal(403, "permission_denied", "Not permitted", { Permissions: permissions });
    },
  });
  const ServerDateTime = `${today}T09:00:00-08:00`;
  const rowsOf = (name: string): readonly object[] =>
    name === "Prefs"
      ? Object.entries({ EasyNoClinics: "1", ScheduleProvEmpSelectAll: "0", ...prefs }).map(
          ([PrefName, ValueString]) => ({ PrefName, ValueString }),
        )
      : (rows[name] ?? lists[name] ?? []);
  const fixed: Record<string, (query: URLSearchParams) => object> = {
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
    "GET /capabilities": () => ({ TimeZone: "America/Los_Angeles" }),
    "GET /referencedata": (query) => ({
      Items: (query.get("Lists") ?? "").split(",").map((Name) => ({ Name, Version: "1", Rows: rowsOf(Name) })),
      ServerDateTime,
    }),
  };
  const asked: Asked[] = [];
  vi.stubGlobal("fetch", async (to: string, how: { method?: string; headers?: HeadersInit; body?: string } = {}) => {
    const { method = "GET" } = how;
    const { pathname, searchParams } = new URL(to, "http://localhost");
    const name = `${method} ${pathname.replace(/^\/api\/v1/, "")}`;
    const say = (given: unknown, status = given === undefined ? 204 : 200, etag = '"0"') =>
      new Response(given === undefined ? null : JSON.stringify(given), {
        status,
        headers: { "Content-Type": "application/json", ETag: etag },
      });
    const own = fixed[name];
    if (own) return say(own(searchParams));
    const headers = new Headers(how.headers);
    const one: Asked = {
      name,
      query: Object.fromEntries(searchParams),
      headers,
      body: how.body ? JSON.parse(how.body) : undefined,
    };
    asked.push(one);
    try {
      const early = instead?.(one);
      if (early) return say(early);
      const route = made.routes[name];
      if (!route)
        return say({ type: "about:blank", title: `No ${name}`, status: 404, code: "operation_not_allowed" }, 404);
      const given: Given = { query: searchParams, body: one.body, ifMatch: headers.get("If-Match"), session };
      return say(route(given), undefined, made.etag());
    } catch (fault) {
      if (fault instanceof Refusal) return say(fault.problem, fault.problem.status);
      throw fault;
    }
  });
  vi.stubGlobal(
    "EventSource",
    class {
      addEventListener() {}
      close() {}
    },
  );
  Element.prototype.scrollIntoView = () => {};
  history.replaceState(null, "", address);
  act(() => void render(<Frame />));
  return { asked, of: (name: string) => asked.filter((one) => one.name === name), blocks: made.blocks };
}
