// SPDX-License-Identifier: AGPL-3.0-or-later
// The made-up practice as the server of a test: the same answers that `npm run pretend` gives (made-up/answers.mjs).
import { act } from "@testing-library/react";
import { begin, lists } from "./made-up/answers.mjs";
import { referenceData } from "./made-up/day.mjs";

export interface Asked {
  name: string;
  query: URLSearchParams;
  // biome-ignore lint/suspicious/noExplicitAny: whatever the page sends
  body: any;
  headers: Headers;
}

export const patients = Array.from({ length: 300 }, (_, index) => ({
  PatNum: 900 + index,
  Guarantor: 900 + index,
  LName: `Sample${index}`,
  FName: "Anna",
  MiddleI: "",
  Preferred: "",
  Age: 40,
  HmPhone: "(503)555-0101",
  WkPhone: "",
  WirelessPhone: "",
}));

export class Practice {
  readonly asked: Asked[] = [];
  has: string[];
  /** What an address answers instead, by its end: "/Break". */
  readonly instead = new Map<string, (asked: Asked) => { status: number; body: unknown } | undefined>();
  readonly #answer: ReturnType<typeof begin>;
  readonly #prefs = lists.Prefs.slice();
  readonly #given = new Map<string, { Version: string; Rows: readonly object[] }>();

  constructor(has: string[]) {
    this.has = has;
    this.#answer = begin({
      patients,
      change: () => {},
      screen: (request: { headers: Record<string, string> }, operation: string, read: (query: object) => object) => {
        const [name, query] = (request.headers["openpms-screen"] ?? "").split("?");
        if (name !== operation) return {};
        const Body = read(Object.fromEntries(new URLSearchParams(query)));
        return { Screen: { Operation: operation, Result: "There", Body, AsOf: "a.2" } };
      },
    });
  }

  /** A list of this practice alone, in place of the made-up one. */
  give = (list: string, rows: readonly object[]) =>
    void this.#given.set(list, { Version: crypto.randomUUID(), Rows: rows });

  /** Until `end()`. */
  set(prefs: Record<string, string>): void {
    for (const [PrefName, ValueString] of Object.entries(prefs)) {
      const at = lists.Prefs.findIndex((one) => one.PrefName === PrefName);
      if (at >= 0) lists.Prefs.splice(at, 1);
      lists.Prefs.push({ PrefName, ValueString });
    }
  }
  end(): void {
    lists.Prefs.splice(0, lists.Prefs.length, ...this.#prefs);
  }

  saves = (end: string): Asked[] => this.asked.filter((one) => !one.name.startsWith("GET") && one.name.endsWith(end));

  readonly fetch = async (
    address: string,
    { method = "GET", headers, body }: { method?: string; headers: Headers; body?: string },
  ): Promise<Response> => {
    const { pathname, searchParams: query } = new URL(address, "http://localhost");
    const path = pathname.replace("/api/v1", "");
    const asked: Asked = { name: `${method} ${path}`, query, body: body && JSON.parse(body), headers };
    this.asked.push(asked);
    const say = (answer: unknown, status = 200) =>
      new Response(JSON.stringify(answer), { status, headers: { "Content-Type": "application/json" } });
    const User = { UserNum: 1, UserName: "Fran Dummy" };
    const special = [...this.instead].find(([end]) => path.endsWith(end))?.[1](asked);
    if (special) return say(special.body, special.status);
    if (path === "/app/session")
      return say({
        SessionId: "s1",
        CsrfToken: "c",
        User,
        EndsAt: "2030-01-01T00:00:00Z",
        IdleMinutes: 20,
        Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
        Version: "0",
      });
    if (path === "/auth/me") return say({ User, Permissions: this.has.map((PermType) => ({ PermType })) });
    if (path === "/capabilities")
      return say({
        TimeZone: "America/Los_Angeles",
        Parts: [{ Resources: [{ Path: "/procedurelogs", Features: ["NewProcedureDefaults"] }] }],
      });
    if (path === "/referencedata")
      return say({
        Items: (query.get("Lists") ?? "")
          .split(",")
          .flatMap((Name) => (this.#given.has(Name) ? { Name, ...this.#given.get(Name) } : referenceData([Name]))),

        ServerDateTime: new Date().toISOString(),
      });
    if (path === "/patients/Search")
      return say({
        Items: patients.filter((one) => asked.body.PatNums?.includes(one.PatNum)),
        HasMore: false,
        ServerDateTime: new Date().toISOString(),
      });
    if (path === "/popups/ByFamily") return say({ Items: [] });
    // Those of today whose outcome isn't known: none, unless a test says so.
    if (path === "/comm/texts" && method === "GET")
      return say({ Items: [], Next: null, ServerDateTime: new Date().toISOString() });
    const given = method === "GET" ? Object.fromEntries(query) : asked.body;
    const request = {
      headers: Object.fromEntries([...headers.entries()].map(([name, value]) => [name.toLowerCase(), value])),
    };
    const session = { user: { UserNum: 1, has: this.has } };
    try {
      const result = await this.#answer({ ...asked, method, path, given, session, request });
      return result?.body === undefined ? new Response(null, { status: 204 }) : say(result.body);
    } catch (error) {
      // As dev/world.mjs refuses.
      const { problem } = error as { problem?: { status: number } };
      if (problem) return say(problem, problem.status);
      throw error;
    }
  };
}

export class Stream extends EventTarget {
  static last: Stream | undefined;
  constructor() {
    super();
    Stream.last = this;
  }
  close() {}
  say(name: string, data: unknown) {
    act(() => void this.dispatchEvent(new MessageEvent(name, { data: JSON.stringify(data) })));
  }
}

/** All that is on its way has come. */
export const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 20))));
