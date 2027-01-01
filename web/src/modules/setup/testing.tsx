// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: the whole app at one address, with the made-up settings behind it.
import { cleanup, act as reactAct, render } from "@testing-library/react";
import { vi } from "vitest";
import { Frame } from "../../app/Frame";
import { makeSetup } from "./made-up/setup.mjs";

// The whole app stands behind each of these tests, and the computer has much to do meanwhile.
vi.setConfig({ testTimeout: 20_000 });

export interface Asked {
  name: string;
  query: Record<string, string>;
  body: Record<string, unknown> | undefined;
  ifMatch: string | null;
}

/** `lists`: rows of other lists that a page needs beside the made-up ones. */
export function openAt(
  address: string,
  {
    has = ["Setup", "DefEdit"],
    lists = {},
    features = [],
    answers = {},
    clinics: Clinics = { Enabled: false, ClinicNums: [] },
  }: {
    has?: readonly string[];
    lists?: Record<string, readonly object[]>;
    /** What this server can beside what every one can: `["/hl7msgs", "Hl7Interface"]`. */
    features?: readonly (readonly [path: string, feature: string])[];
    /** What other modules' operations answer that a page here reads. */
    answers?: Record<string, object>;
    clinics?: { Enabled: boolean; IsRestricted?: boolean; ClinicNums: readonly number[] };
  } = {},
) {
  cleanup();
  const made = makeSetup();
  const asked: Asked[] = [];
  const User = { UserNum: 1, UserName: "Fran Dummy" };
  const now = "2027-01-12T11:59:00-08:00";
  const plain: Record<string, (query: URLSearchParams) => unknown> = {
    "GET /app/session": () => ({
      SessionId: "s1",
      CsrfToken: "c",
      User,
      EndsAt: "2030-01-01T00:00:00Z",
      IdleMinutes: 20,
      Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
      Version: "0",
    }),
    "GET /api/v1/auth/me": () => ({ User, Clinics, Permissions: has.map((PermType) => ({ PermType })) }),
    "GET /api/v1/capabilities": () => ({
      TimeZone: "America/Los_Angeles",
      Parts: [{ Name: "core", Resources: features.map(([Path, one]) => ({ Path, Since: "1.0", Features: [one] })) }],
    }),
    "GET /api/v1/tasks/Mine": () => ({ Items: [], TaskListNums: [], BlockedMakesSound: false, ServerDateTime: now }),
    "GET /api/v1/referencedata": (query) => ({
      Items: (query.get("Lists") ?? "").split(",").map((Name) => ({
        Name,
        // Another one each time, as a list that hasn't changed comes without its rows.
        Version: crypto.randomUUID(),
        // Of a preference the first row counts: the one that the test gives.
        Rows:
          Name === "Prefs"
            ? [...(lists.Prefs ?? []), ...(made.lists.Prefs ?? [])]
            : [...(made.lists[Name] ?? []), ...(lists[Name] ?? [])],
      })),
      ServerDateTime: now,
    }),
  };
  const streams = new Set<EventTarget>();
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
  let events = 0;
  const put = (name: string, given: Record<string, unknown>, number?: number, query: Record<string, string> = {}) =>
    made.routes[name]?.(2, given, number, made.etagOf(name, number), query);
  /** A colleague has changed something: `act` does it, and the stream says that there was an event of this type. */
  const theySave = async (Type: string, act: (save: typeof put) => unknown) => {
    act(put);
    events += 1;
    const data = JSON.stringify({ EventNum: events, Type, ServerDateTime: now });
    await vi.waitFor(() => {
      if (streams.size === 0) throw new Error("Nobody listens.");
    });
    await reactAct(async () => {
      for (const one of streams) one.dispatchEvent(new MessageEvent("change", { data }));
      // Changes that come close together are one read.
      await new Promise((done) => setTimeout(done, 300));
    });
  };
  vi.stubGlobal(
    "fetch",
    async (to: string, how: { method?: string; headers?: HeadersInit; body?: string | FormData } = {}) => {
      const { method = "GET", body } = how;
      const { pathname, searchParams } = new URL(to, "http://localhost");
      const number = Number(/\/(\d+)(?=\/|$)/.exec(pathname)?.[1]) || undefined;
      const name = `${method} ${number ? pathname.replace(`/${number}`, "/{}") : pathname}`;
      // A file goes as a form, and its parts stay as they are.
      const sent = typeof body === "string" ? JSON.parse(body) : body;
      const query = Object.fromEntries(searchParams);
      const ifMatch = new Headers(how.headers).get("If-Match");
      const say = (answer: unknown, status = 200) => {
        const etag = made.etagOf(name, number);
        if (answer instanceof Blob) return new Response(answer, { headers: { "Content-Type": answer.type } });
        return new Response(answer === undefined ? null : JSON.stringify(answer), {
          status: answer === undefined ? 204 : status,
          headers: { "Content-Type": "application/json", ...(etag && { ETag: etag }) },
        });
      };
      const own = plain[name];
      if (own) return say(own(searchParams));
      asked.push({ name, query, body: sent, ifMatch });
      if (answers[name]) return say(answers[name]);
      const route = made.routes[name];
      if (!route)
        return say({ type: "about:blank", title: `No ${name}`, status: 404, code: "operation_not_allowed" }, 404);
      try {
        return say(route(1, sent ?? query, number, ifMatch, query));
      } catch (error) {
        const {
          status = 500,
          code = "internal",
          message,
          more,
        } = error as { status?: number; code?: string; message: string; more?: object };
        return say({ type: "about:blank", title: message, status, code, ...more }, status);
      }
    },
  );
  window.history.replaceState(null, "", address);
  render(<Frame />);
  return { ...made, asked, theySave, last: (name: string) => asked.findLast((one) => one.name === name) };
}

/** A frame has no document in the tests' browser. */
export function giveFrames() {
  const inside = new WeakMap<Element, Document>();
  Object.defineProperty(HTMLIFrameElement.prototype, "contentDocument", {
    configurable: true,
    get(this: HTMLIFrameElement) {
      const doc = inside.get(this) ?? document.implementation.createHTMLDocument("");
      inside.set(this, doc);
      return doc;
    },
  });
}
