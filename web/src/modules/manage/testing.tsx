// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: the whole app at one address, with a made-up office behind it.
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { expect, vi } from "vitest";
import { Frame } from "../../app/Frame";
import { makeAccounting } from "./made-up/accounting.mjs";
import { makeAlerts } from "./made-up/alerts.mjs";
import { types } from "./made-up/card.mjs";
import { makeCertifications } from "./made-up/certifications.mjs";
import { makeClock } from "./made-up/clock.mjs";
import { makeKiosks } from "./made-up/kiosks.mjs";
import { makeMaintenance } from "./made-up/maintenance.mjs";
import { buttons, elements, makeMessages } from "./made-up/messages.mjs";
import { makePostcards } from "./made-up/postcards.mjs";
import { makeSupplies } from "./made-up/supplies.mjs";

export const today = "2027-01-12";

class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    title: string,
    readonly more: object = {},
  ) {
    super(title);
  }
}
export const refuse = (status: number, code: string, title = code, more: object = {}) =>
  new Refusal(status, code, title, more);

export interface Asked {
  name: string;
  query: Record<string, string>;
  // biome-ignore lint/suspicious/noExplicitAny: what a page sends is looked at member by member
  body: any;
  headers: Headers;
}
export interface Office {
  /** The server's clock: "09:12". */
  time: string;
  has: readonly string[];
  prefs: Record<string, string>;
  EmployeeNum: number | null;
  /** With `prefs.EasyNoClinics` "0". */
  clinics: readonly object[];
  limits: { IsRestricted?: boolean; ClinicNums: readonly number[] };
  /** Whether stock is tracked. */
  isTracking: boolean;
  /** Before the made-up office answers: a body, a refusal thrown, or an answer that is lost (`lose`). */
  instead: (asked: Asked) => unknown;
}
/** What `instead` throws where the connection breaks. `isDone`: the server has done it all the same. */
export class Lost extends Error {
  constructor(readonly isDone = false) {
    super("lost");
  }
}

/** After a save its panel is gone, so that nobody saves the same a second time. */
export const isPanelGone = () =>
  waitFor(() => expect(screen.queryByRole("button", { name: /^Sav(e|ing)$/ })).toBeNull());

/** Opens the app. What is changed in `office` afterwards counts from then on. */
export function openAt(address: string, given: Partial<Office> = {}) {
  cleanup();
  const office: Office = {
    time: "09:12",
    has: ["ManageModule", "TimecardsEditAll"],
    prefs: { ClockEventAllowBreak: "1", TimecardSecurityEnabled: "1", EasyHidePublicHealth: "1" },
    EmployeeNum: 1,
    clinics: [],
    limits: { ClinicNums: [] },
    isTracking: true,
    instead: () => undefined,
    ...given,
  };
  const now = () => `${today}T${office.time}:04-08:00`;
  // The page learns the server's time with the first list; before that it goes by the computer's.
  vi.setSystemTime(new Date(now()));
  const made = makeClock({ now, refuse });
  const messages = makeMessages({ now, refuse });
  const store = makeSupplies({ now, refuse, isTracking: office.isTracking });
  const alerts = makeAlerts({ now, refuse });
  const certifications = makeCertifications({ now, refuse });
  const kiosks = makeKiosks({ now, refuse });
  const postcards = makePostcards({ now, refuse });
  const accounting = makeAccounting({ now, refuse });
  const maintenance = makeMaintenance({ now, refuse });
  const routes = Object.entries({
    ...made.routes,
    ...messages.routes,
    ...store.routes,
    ...alerts.routes,
    ...maintenance.routes,
    ...maintenance.settings,
    ...accounting.routes,
    ...accounting.shared,
    ...postcards.routes,
    ...certifications.routes,
    ...kiosks.routes,
  }).map(([name, give]) => [new RegExp(`^${name.replaceAll("{}", "(\\d+)")}$`), give] as const);
  const asked: Asked[] = [];
  const users = [
    { UserNum: 1, UserName: "Fran Dummy" },
    { UserNum: 2, UserName: "Ira Example" },
  ];
  const User = { UserNum: 1, UserName: "Fran Dummy" };
  const rowsOf: Record<string, () => readonly object[]> = {
    Employees: () => made.rows.map((one) => ({ ...one })),
    Prefs: () => Object.entries(office.prefs).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
    PayPeriods: () => made.cards.periods,
    Defs: () => [...types, ...store.lists.Defs, ...accounting.lists.Defs, ...certifications.lists.Defs],
    ForkSettings: () => store.lists.ForkSettings,
    SigElementDefs: () => elements,
    SigButDefs: () => buttons,
    Programs: () => [{ ProgName: "PostcardMania", Enabled: true }],
    Userods: () => users,
    Providers: () => [{ ProvNum: 3, Abbr: "DrExample" }],
    Clinics: () => office.clinics,
  };
  const plain: Record<string, (one: Asked) => unknown> = {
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
      User: { ...User, EmployeeNum: office.EmployeeNum, ProvNum: 3 },
      Permissions: office.has.map((PermType) => ({ PermType })),
      Clinics: { Enabled: office.clinics.length > 0, ...office.limits },
      Locks: { AccountingLockDate: accounting.lock() },
    }),
    "POST /audit/trail/Printing": () => null,
    "GET /capabilities": () => ({ TimeZone: "America/Los_Angeles" }),
    "GET /referencedata": ({ query }) => ({
      Items: (query.Lists ?? "").split(",").map((Name) => ({
        Name,
        Version: "1",
        Rows: rowsOf[Name]?.() ?? [],
      })),
      ServerDateTime: now(),
    }),
  };
  const answerTo = (one: Asked) => {
    const own = plain[one.name];
    if (own) return own(one);
    for (const [pattern, give] of routes) {
      const found = pattern.exec(one.name);
      if (found)
        return give({
          body: one.body,
          given: one.body ?? one.query,
          nums: found.slice(1).map(Number),
          ifMatch: one.headers.get("If-Match") ?? undefined,
        });
    }
    throw refuse(404, "operation_not_allowed");
  };
  const heard = new Map<string, (event: { data: string; lastEventId: string }) => void>();
  vi.stubGlobal(
    "EventSource",
    class {
      addEventListener(name: string, run: (event: { data: string; lastEventId: string }) => void) {
        heard.set(name, run);
      }
      close() {}
    },
  );
  let eventNum = 100;
  const hear = (Type: string, more: object = {}) =>
    act(() => {
      eventNum += 1;
      heard.get("change")?.({
        data: JSON.stringify({ EventNum: eventNum, ServerDateTime: now(), Type, ...more }),
        lastEventId: String(eventNum),
      });
    });
  vi.stubGlobal("fetch", async (to: string, { method = "GET", headers, body }: RequestInit = {}) => {
    const { pathname, searchParams } = new URL(to, "http://localhost");
    const one: Asked = {
      name: `${method} ${pathname.replace(/^\/api\/v1/, "")}`,
      query: Object.fromEntries(searchParams),
      body: body instanceof FormData ? body : body ? JSON.parse(String(body)) : undefined,
      headers: new Headers(headers),
    };
    asked.push(one);
    // What the web server draws.
    if (one.name.startsWith("GET /app/papers/"))
      return new Response("%PDF-1.7 made up", { headers: { "Content-Type": "application/pdf" } });
    try {
      const first = await office.instead(one);
      const answer = first === undefined ? answerTo(one) : first;
      if (answer instanceof Object && "bytes" in answer)
        return new Response(answer.bytes as BlobPart, { headers: { "Content-Type": "image/png" } });
      const etag = [store, maintenance, accounting, certifications]
        .map((part) => part.etagFor(one.name, answer))
        .find(Boolean);
      return new Response(JSON.stringify(answer), {
        headers: { "Content-Type": "application/json", ...(etag && { ETag: etag }) },
      });
    } catch (error) {
      if (error instanceof Lost) {
        if (error.isDone) answerTo(one);
        throw new TypeError("Failed to fetch");
      }
      if (!(error instanceof Refusal)) throw error;
      const { status, code, message: title, more } = error;
      return new Response(JSON.stringify({ type: "about:blank", title, status, code, ...more }), {
        status,
        headers: { "Content-Type": "application/problem+json" },
      });
    }
  });
  window.history.replaceState(null, "", address);
  render(<Frame />);
  return {
    ...made,
    messages: messages.all,
    store,
    alerts,
    maintenance,
    accounting,
    postcards,
    certifications,
    kiosks,
    office,
    asked,
    hear,
    of: (name: string) => asked.filter((one) => one.name === name),
  };
}
