// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: the whole app at one address, with the made-up tasks behind it.
import { cleanup, render } from "@testing-library/react";
import { vi } from "vitest";
import { Frame } from "../../app/Frame";
import { makeTasks, referenceData } from "./made-up/tasks.mjs";

const person = (PatNum: number, FName: string, LName: string) => ({
  PatNum,
  Guarantor: PatNum,
  LName,
  FName,
  MiddleI: "",
  Preferred: "",
  PatStatus: "Patient",
  Birthdate: "1979-03-14",
  Age: 47,
});
const patients = [person(912, "Ines", "Demo"), person(440, "Carla", "Model"), person(871, "Gina", "Specimen")];
const all = ["TaskEdit", "TaskDelete", "TaskNoteEdit", "TaskListCreate"];

export interface Asked {
  name: string;
  query: Record<string, string>;
  body: Record<string, unknown> | undefined;
  ifMatch: string | null;
}

/** Opens the app. `asked` has each request that isn't a mere list of the practice. */
export function openAt(
  address: string,
  { has = all, prefs = {} }: { has?: readonly string[]; prefs?: Record<string, string> } = {},
) {
  const own = Object.entries(prefs).map(([PrefName, ValueString]) => ({ PrefName, ValueString }));
  cleanup();
  const made = makeTasks({ today: "2027-01-12", patients });
  const asked: Asked[] = [];
  const User = { UserNum: 1, UserName: "Fran Dummy" };
  /** Signs in beside who is signed in. */
  const second = { UserNum: 6, UserName: "K. Pattern" };
  const plain: Record<string, (body: Record<string, unknown>, query: URLSearchParams) => unknown> = {
    "GET /app/session": () => ({
      SessionId: "s1",
      CsrfToken: "c",
      User,
      EndsAt: "2030-01-01T00:00:00Z",
      IdleMinutes: 20,
      Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
      Version: "0",
    }),
    "GET /app/signin": () => ({ Ways: ["Trial"], IsNameTyped: false, HasSigners: true, Users: [second] }),
    "POST /app/signers/trial": () => ({ SignerId: "k1", User: second }),
    "GET /api/v1/auth/me": () => ({ User, Permissions: has.map((PermType) => ({ PermType })) }),
    "GET /api/v1/capabilities": () => ({ TimeZone: "America/Los_Angeles" }),
    "GET /api/v1/referencedata": (_body, query) => ({
      Items: (referenceData((query.get("Lists") ?? "").split(",")) as { Name: string; Rows: object[] }[]).map((one) =>
        one.Name === "Prefs" ? { ...one, Rows: [...own, ...one.Rows] } : one,
      ),
      ServerDateTime: "2027-01-12T11:59:00-08:00",
    }),
    "POST /api/v1/patients/Search": ({ PatNums, LName }) => ({
      Items: patients.filter((one) =>
        PatNums ? (PatNums as number[]).includes(one.PatNum) : one.LName.startsWith(String(LName)),
      ),
      HasMore: false,
      ServerDateTime: "2027-01-12T11:59:00-08:00",
    }),
  };
  /** What the stream says: `hear("change", { Type: "task.popup", Key: 503 })`. */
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
  const hear = (name: string, data: object) => heard.get(name)?.({ data: JSON.stringify(data), lastEventId: "" });
  vi.stubGlobal("fetch", async (to: string, how: { method?: string; headers?: HeadersInit; body?: string } = {}) => {
    const { method = "GET", body } = how;
    const headers = new Headers(how.headers);
    const { pathname, searchParams } = new URL(to, "http://localhost");
    const number = Number(/\/(\d+)(?=\/|$)/.exec(pathname)?.[1]) || undefined;
    const name = `${method} ${number ? pathname.replace(`/${number}`, "/{}") : pathname}`;
    const sent = body ? JSON.parse(body) : undefined;
    const query = Object.fromEntries(searchParams);
    const say = (answer: unknown, status = 200) => {
      const etag = made.etagOf(name, number);
      return new Response(answer === undefined ? null : JSON.stringify(answer), {
        status: answer === undefined ? 204 : status,
        headers: { "Content-Type": "application/json", ...(etag && { ETag: etag }) },
      });
    };
    const own = plain[name];
    if (own) return say(own(sent ?? {}, searchParams));
    asked.push({ name, query, body: sent, ifMatch: headers.get("If-Match") });
    const route = made.routes[name];
    if (!route)
      return say({ type: "about:blank", title: `No ${name}`, status: 404, code: "operation_not_allowed" }, 404);
    try {
      return say(route(1, sent ?? query, number, headers.get("If-Match")));
    } catch (error) {
      const { status = 500, code = "internal", message } = error as { status?: number; code?: string; message: string };
      return say({ type: "about:blank", title: message, status, code }, status);
    }
  });
  window.history.replaceState(null, "", address);
  render(<Frame />);
  /** The last request of this name. */
  const last = (name: string) => asked.findLast((one) => one.name === name);
  return { ...made, asked, last, hear };
}
