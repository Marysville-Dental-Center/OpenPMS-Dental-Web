// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: the whole frame with the made-up records of made-up/, and what the page asked them.
import { act, cleanup, render } from "@testing-library/react";
import { vi } from "vitest";
import { Frame } from "../../app/Frame";
import { ehrLists, makeEhr, routeOf } from "./made-up/ehr.mjs";

export const today = "2026-12-31";
export interface Asked {
  name: string;
  query: URLSearchParams;
  headers: Headers;
  // biome-ignore lint/suspicious/noExplicitAny: what a page sends is looked at member by member
  body: any;
}
class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    title: string,
  ) {
    super(title);
  }
}
export const refuse = (status: number, code: string, title = code) => new Refusal(status, code, title);

let stream: Stream | undefined;
class Stream extends EventTarget {
  constructor() {
    super();
    stream = this;
  }
  close() {}
}
/** The same record saved by somebody else, with the version that is stored now. */
export async function savedByColleague(read: string, save: string, body: object, method = "PUT"): Promise<void> {
  const stored = await fetch(`/api/v1${read}`, {});
  const headers = { "If-Match": stored.headers.get("ETag") ?? "" };
  const { ok } = await fetch(`/api/v1${save}`, { method, headers, body: JSON.stringify(body) });
  if (!ok) throw new Error("The colleague's save was refused");
}
let changes = 0;
/** A colleague has changed something: the page hears of it and reads it again in the background. */
export const colleague = (Type: string, PatNum = 912) => {
  changes += 1;
  const change = { EventNum: changes, Type, PatNum, ServerDateTime: "2026-12-31T09:08:00-08:00" };
  act(() => void stream?.dispatchEvent(new MessageEvent("change", { data: JSON.stringify(change) })));
};
const person = (PatNum: number, LName: string, FName: string) => ({
  PatNum,
  LName,
  FName,
  MiddleI: "",
  Preferred: "",
  PriProv: 1,
});
const patients = [
  person(912, "Demo", "Ines"),
  person(871, "Specimen", "Gina"),
  person(440, "Model", "Carla"),
  person(655, "Test", "Ben"),
  person(533, "Test", "Gina"),
];
const rights = ["ChartModule", "EhrMeasureEventEdit"];

/** Opens the frame at an address. `instead` may answer before the made-up practice does: a body, or a refusal thrown. */
export function open(
  address: string,
  {
    has = rights,
    user = {},
    more = {},
    instead,
  }: {
    has?: readonly string[];
    /** Who is signed in. */
    user?: object;
    /** Rows that go before the made-up ones in the practice's lists. */
    more?: Record<string, object[]>;
    instead?: (asked: Asked) => object | undefined;
  } = {},
) {
  cleanup();
  vi.setSystemTime(new Date(`${today}T09:08:00-08:00`));
  const routes = makeEhr({ today, refuse, change: () => {} });
  const asked: Asked[] = [];
  const User = { UserNum: 1, UserName: "Front Desk", EmployeeNum: 5, ProvNum: null, ...user };
  const ServerDateTime = `${today}T09:08:00-08:00`;
  const rows: Record<string, object[]> = {
    Providers: [
      { ProvNum: 1, Abbr: "EXAM", FName: "", LName: "Example" },
      { ProvNum: 2, Abbr: "SAMP", FName: "Sam", LName: "Sample" },
      { ProvNum: 3, Abbr: "OLD", FName: "", LName: "Gone", IsHidden: true },
    ],
    ...ehrLists,
    DiseaseDefs: [{ DiseaseDefNum: 52, DiseaseName: "Example condition" }],
    ProcedureCodes: [{ CodeNum: 1, ProcCode: "EX001", Descript: "Sample checkup" }],
    Prefs: [
      { PrefName: "PracticeCity", ValueString: "Sampletown" },
      { PrefName: "PracticeST", ValueString: "OR" },
    ],
    Userods: [{ UserNum: 1, UserName: "Front Desk" }],
  };
  for (const [name, own] of Object.entries(more)) {
    // Of two with the same key the first counts, as with the made-up server.
    const keys = own.map((row) => Object.values(row)[0]);
    rows[name] = [...own, ...(rows[name] ?? []).filter((row) => !keys.includes(Object.values(row)[0]))];
  }
  const fixed: Record<string, (one: Asked) => object> = {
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
    "POST /patients/Search": ({ body }) => ({
      Items: patients.filter((one) => body?.PatNums?.includes(one.PatNum)),
      HasMore: false,
      ServerDateTime,
    }),
    "GET /chartmodules/912": () => ({}),
    // Nobody is to see rules, unless a test says so.
    "GET /cdspermissions": () => ({ Items: [] }),
    "GET /patients/912": () => ({ ...patients[0], PreferContactConfidential: "WkPhone" }),
    "GET /medications/52": () => ({ MedicationNum: 52, MedName: "Sample tablets", GenericNum: 51 }),
    "GET /medications/51": () => ({ MedicationNum: 51, MedName: "Samplium", GenericNum: 51 }),
    "GET /capabilities": () => ({ TimeZone: "America/Los_Angeles" }),
    "GET /referencedata": ({ query }) => ({
      Items: (query.get("Lists") ?? "").split(",").map((Name) => ({ Name, Version: "1", Rows: rows[Name] ?? [] })),
      ServerDateTime,
    }),
  };
  const serve = async (url: string, { method = "GET", headers, body }: RequestInit) => {
    const { pathname, searchParams: query } = new URL(url, "http://localhost");
    const path = pathname.replace(/^\/api\/v1/, "");
    const one: Asked = {
      name: `${method} ${path}`,
      query,
      headers: new Headers(headers),
      body: body instanceof FormData ? body : body ? JSON.parse(String(body)) : undefined,
    };
    asked.push(one);
    const say = (given: unknown, status: number, etag?: string) =>
      new Response(given === undefined ? null : JSON.stringify(given), {
        status,
        headers: { "Content-Type": "application/json", ...(etag && { ETag: etag }) },
      });
    try {
      const first = instead?.(one) ?? fixed[one.name]?.(one);
      if (first) return say(first, 200);
      const found = routeOf(routes, method, path);
      const request = {
        headers: Object.fromEntries([...one.headers].map(([field, value]) => [field.toLowerCase(), value])),
      };
      const made = found?.route({ query, body: one.body, request, number: found.number });
      if (!made) return say({ type: "", title: "Not found", status: 404, code: "not_found" }, 404);
      if (made.file) return new Response(made.file, { headers: { "Content-Type": "application/pdf" } });
      return say(made.body, made.body === undefined ? 204 : 200, made.etag);
    } catch (fault) {
      if (!(fault instanceof Refusal)) throw fault;
      return say({ type: "", title: fault.message, status: fault.status, code: fault.code }, fault.status);
    }
  };
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
  history.replaceState(null, "", address);
  act(() => void render(<Frame />));
  return { asked, of: (name: string) => asked.filter((one) => one.name === name) };
}
