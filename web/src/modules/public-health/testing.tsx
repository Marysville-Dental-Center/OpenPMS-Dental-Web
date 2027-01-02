// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: the whole frame at one address, with the answers of a test, and what the page asked.
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import { Frame } from "../../app/Frame";
import { lists, makeScreenings } from "./made-up/screenings.mjs";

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

const people = ["Anna", "Ben", "Carla", "Dan"].map((FName, at) => ({
  PatNum: 700 + at,
  FName,
  LName: "Sample",
  MiddleI: "",
  Preferred: "",
  Birthdate: "2018-02-03",
  Gender: "Male",
  GradeLevel: "Second",
  Urgency: "Unknown",
}));

export function open(
  address: string,
  {
    instead,
    prefs = {},
    has = ["FamilyModule"],
    can = [],
  }: {
    instead?: (asked: Asked) => object | undefined;
    prefs?: Record<string, string>;
    /** What somebody may do. */
    has?: readonly string[];
    /** What this server lists beside what every one can. */
    can?: readonly (readonly [Path: string, feature: string])[];
  } = {},
) {
  cleanup();
  vi.setSystemTime(new Date(`${today}T09:00:00-08:00`));
  const User = { UserNum: 1, UserName: "Fran Dummy" };
  const ServerDateTime = `${today}T09:00:00-08:00`;
  const rowsOf = (name: string): readonly object[] =>
    name === "Prefs"
      ? Object.entries({ EasyNoClinics: "1", ...prefs }).map(([PrefName, ValueString]) => ({
          PrefName,
          ValueString,
        }))
      : name === "Providers"
        ? [{ ProvNum: 1, Abbr: "DOC1", LName: "Doctor", FName: "Dora", IsHidden: false }]
        : (lists[name] ?? []);
  const fixed: Record<string, (query: URLSearchParams) => object> = {
    "GET /app/session": () => ({
      SessionId: "s1",
      CsrfToken: "c",
      User,
      EndsAt: "2030-01-01T00:00:00Z",
      IdleMinutes: 20,
      Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
      Version: "0.9.0",
    }),
    "GET /auth/me": () => ({
      User: { ...User, EmployeeNum: 11, UserGroupNums: [21] },
      Permissions: has.map((PermType) => ({ PermType })),
    }),
    "GET /capabilities": () => ({
      TimeZone: "America/Los_Angeles",
      Parts: [{ Name: "x", Resources: can.map(([Path, feature]) => ({ Path, Since: "1.1", Features: [feature] })) }],
      Implementation: "Made up",
      Version: "1.2.3",
      ApiVersion: "1.0",
      SchemaVersion: "25.4",
    }),
    "GET /referencedata": (query) => ({
      Items: (query.get("Lists") ?? "")
        .split(",")
        .map((Name) => ({ Name, Version: JSON.stringify(rowsOf(Name)), Rows: rowsOf(Name) })),
      ServerDateTime,
    }),
  };
  const answer = makeScreenings({
    today,
    people,
    refuse: (status, code, title) => new Refusal(status, code, title),
  });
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
      if (name === "POST /patients/Search") return say({ Items: people, Next: null });
      const patient = people.find(({ PatNum }) => name === `GET /patients/${PatNum}`);
      if (patient) return say(patient);
      const given = answer(name, { query: searchParams, body: one.body, ifMatch: headers.get("If-Match") });
      if (!given)
        return say({ type: "about:blank", title: `No ${name}`, status: 404, code: "operation_not_allowed" }, 404);
      return say(given.body, undefined, given.etag);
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
    /** What a colleague saves meanwhile, in another window. */
    colleague: (name: string, body: object) => answer(name, { query: new URLSearchParams(), body }),
  };
}
