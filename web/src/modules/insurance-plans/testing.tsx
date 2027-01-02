// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: the whole frame at one address, with made-up plans, and what the page asked.
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import { Frame } from "../../app/Frame";
import { type Asked as Given, lists, makePlans } from "./made-up/plans.mjs";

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

const people = ["Anna", "Ben", "Carla", "Dan", "Eva", "Finn", "Gina", "Hanna", "Ines", "Jay"].map((FName, at) => ({
  PatNum: 700 + at,
  FName,
  LName: "Sample",
  Birthdate: "1980-02-03",
}));

export function open(
  address: string,
  {
    has = ["InsPlanEdit", "InsPlanMerge", "InsPlanChangeSubsc", "FamilyModule"],
    count = 5,
    instead,
    prefs = {},
    rows = {},
  }: {
    has?: readonly string[];
    /** How many insurance plans there are. */
    count?: number;
    instead?: (asked: Asked) => object | undefined;
    prefs?: Record<string, string>;
    rows?: Record<string, readonly object[]>;
  } = {},
) {
  cleanup();
  vi.setSystemTime(new Date(`${today}T09:00:00-08:00`));
  const User = { UserNum: 1, UserName: "Fran Dummy" };
  const session = { user: { ...User, has } };
  const made = makePlans({
    count,
    people,
    refuse: (status, code, title, more) => new Refusal(status, code, title, more),
    needs: ({ user }, ...permissions) => {
      if (!permissions.some((one) => user.has.includes(one)))
        throw new Refusal(403, "permission_denied", "Not permitted", { Permissions: permissions });
    },
  });
  const ServerDateTime = `${today}T09:00:00-08:00`;
  const rowsOf = (name: string): readonly object[] =>
    name === "Prefs"
      ? Object.entries({ EasyNoClinics: "1", ...prefs }).map(([PrefName, ValueString]) => ({
          PrefName,
          ValueString,
        }))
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
    "GET /capabilities": () => ({ TimeZone: "America/Los_Angeles", Parts: [] }),
    "GET /referencedata": (query) => ({
      Items: (query.get("Lists") ?? "").split(",").map((Name) => ({ Name, Version: "1", Rows: rowsOf(Name) })),
      ServerDateTime,
    }),
  };
  /** As the server does: the list as it is after the save comes with its answer. */
  const withScreen = (answer: object, headers: Headers): object => {
    const [Operation, query] = (headers.get("Openpms-Screen") ?? "").split("?");
    if (!Operation) return answer;
    return { ...answer, Screen: { Operation, Result: "There", Body: made.read(new URLSearchParams(query)) } };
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
      const [, kind, number, more] = /^(GET|PUT) \/discountplans\/(\d+)(\/Patients)?$/.exec(name) ?? [];
      if (kind && number) {
        const given = more ? made.patients(number) : made.one(kind, number, { body: one.body, session });
        return say(given, 200, '"1"');
      }
      const route = made.routes[name];
      if (!route)
        return say({ type: "about:blank", title: `No ${name}`, status: 404, code: "operation_not_allowed" }, 404);
      const given: Given = { query: searchParams, body: one.body, session };
      const answer = route(given) as object;
      return say(method === "POST" ? withScreen(answer, headers) : answer);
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
  return {
    asked,
    of: (name: string) => asked.filter((one) => one.name === name),
    plans: made.plans,
    discounts: made.discounts,
  };
}
