// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: the whole frame with the made-up practice of made-up/, and what the page asked it.
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import { Frame } from "../../app/Frame";
import { begin, lists, Refusal } from "./made-up/billing.mjs";
import { patientAnswers } from "./made-up/members.mjs";

export const today = "2026-12-31";
// Else a timer of the page can go off when the test has ended.
afterEach(cleanup);

export interface Asked {
  name: string;
  query: URLSearchParams;
  headers: Headers;
  // biome-ignore lint/suspicious/noExplicitAny: what a page sends is looked at member by member
  body: any;
}
type Instead = (asked: Asked) => object | undefined;

class Stream extends EventTarget {
  close() {}
}

/** The server takes these only with the version of the claim. */
const wantsVersion = /^POST \/claims\/\d+\/(Delete|WaitForSeat|ReleaseSeatHold)$/;

/** Opens the page at an address. `instead` may answer before the made-up practice does: a body, or a `Refusal` thrown. */
export function open(
  address: string,
  {
    has,
    instead,
    prefs = {},
    cardFeatures = [],
    worksIn,
    rows = {},
    features = {},
  }: {
    /** With a limit only what is newer than that day can be changed. */
    has: readonly (string | { PermType: string; DateLimit: string })[];
    instead?: Instead;
    prefs?: Record<string, string>;
    /** What the server can do with cards. */
    cardFeatures?: readonly string[];
    /** Then the practice has the clinics North (3) and South (4), and this is the one in the header; 0 is the headquarters. */
    worksIn?: number;
    /** Lists that are other ones than usual. */
    rows?: Record<string, readonly object[]>;
    /** What the server lists beside the operations of 1.0.0: `{ "/claims": ["IncompleteReports"] }`. */
    features?: Record<string, readonly string[]>;
  },
): { asked: Asked[]; of: (name: string) => Asked[] } {
  cleanup();
  vi.setSystemTime(new Date(`${today}T09:08:00-08:00`));
  const answer = begin(today, patientAnswers(today));
  const asked: Asked[] = [];
  const User = { UserNum: 1, UserName: "Front Desk" };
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
    "GET /auth/me": () => ({
      User,
      Permissions: has.map((one) => (typeof one === "string" ? { PermType: one } : one)),
      ...(worksIn !== undefined && {
        Clinics: { Enabled: true, IsRestricted: false, ClinicNums: [], DefaultClinicNum: worksIn },
      }),
    }),
    "POST /patients/Search": () => ({
      Items: [{ PatNum: 105, LName: "Pattern", FName: "Dan", MiddleI: "", Preferred: "", Birthdate: "1953-05-20" }],
      HasMore: false,
      ServerDateTime: `${today}T09:08:00-08:00`,
    }),
    "GET /capabilities": () => ({
      TimeZone: "America/Los_Angeles",
      Parts: [
        {
          Name: "",
          Resources: Object.entries({ "/cardtransactions": cardFeatures, ...features }).map(([Path, Features]) => ({
            Path,
            Features,
          })),
        },
      ],
    }),
    "GET /referencedata": (query) => ({
      Items: (query.get("Lists") ?? "").split(",").map((Name) => ({
        Name,
        Version: "1",
        Rows:
          rows[Name] ??
          (worksIn === undefined
            ? rowsOf(Name, prefs)
            : Name === "Clinics"
              ? clinics
              : rowsOf(Name, { EasyNoClinics: "0", ...prefs })),
      })),
      ServerDateTime: `${today}T09:08:00-08:00`,
    }),
  };
  const serve = async (
    url: string,
    { method = "GET", headers, body }: { method?: string; headers: HeadersInit; body?: string },
  ) => {
    const { pathname, searchParams: query } = new URL(url, "http://localhost");
    const path = pathname.replace(/^\/api\/v1/, "");
    const name = `${method} ${path}`;
    const one: Asked = {
      name,
      query,
      headers: new Headers(headers),
      body: typeof body === "string" ? JSON.parse(body) : body,
    };
    asked.push(one);
    if (wantsVersion.test(name) && !one.headers.get("If-Match"))
      return Response.json(
        { type: "", title: "If-Match is missing", status: 428, code: "if_match_required" },
        { status: 428 },
      );
    const isPdf = (given: unknown): given is string => typeof given === "string" && given.startsWith("%PDF");
    const say = (given: unknown, status: number) =>
      new Response(given === undefined ? null : isPdf(given) ? given : JSON.stringify(given), {
        status,
        headers: {
          "Content-Type": isPdf(given) ? "application/pdf" : "application/json",
          ...(method === "GET" && { ETag: '"1"', "Openpms-As-Of": "a.1" }),
        },
      });
    try {
      // Who the members of a file are is the question of a page here.
      const usual = one.body?.Members ? undefined : fixed[name]?.(query);
      // What the web server draws.
      const paper = path.startsWith("/app/papers/") ? "%PDF-1.7 made up" : undefined;
      const given =
        usual ?? (await instead?.(one)) ?? paper ?? answer(method, path, query, one.body)?.body ?? undefined;
      return say(given, given === undefined ? 204 : 200);
    } catch (fault) {
      if (fault instanceof Refusal) return say(fault.problem, fault.problem.status);
      throw fault;
    }
  };
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
  Element.prototype.scrollIntoView = () => {};
  history.replaceState(null, "", address);
  act(() => void render(<Frame />));
  return { asked, of: (name) => asked.filter((one) => one.name === name) };
}

const clinics = [
  { ClinicNum: 3, Abbr: "North", Description: "North", ItemOrder: 0, IsHidden: false },
  { ClinicNum: 4, Abbr: "South", Description: "South", ItemOrder: 1, IsHidden: false },
];
const rowsOf = (name: string, prefs: Record<string, string>): readonly object[] => {
  const rows = lists[name] ?? [];
  if (name !== "Prefs") return rows;
  const all = {
    ...Object.fromEntries(rows.map((one) => Object.values(one).slice(1, 3) as [string, string])),
    ...prefs,
  };
  return Object.entries(all).map(([PrefName, ValueString]) => ({ PrefName, ValueString }));
};
