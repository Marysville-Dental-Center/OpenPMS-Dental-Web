// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: a made-up web server behind `fetch`, that notes what is asked and answers what a test has set.
import { act, cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { vi } from "vitest";
import { setSession } from "../../api/client";
import type { Schemas } from "../../api/types";
import { Frame } from "../../app/Frame";
import type { Chart } from "./rows";
import { makeChart, makeReference, PatNum, today } from "./testing";

export interface Request {
  method: string;
  /** Without /api/v1. */
  path: string;
  query: URLSearchParams;
  body: unknown;
  headers: Headers;
}
export type Reply = { status?: number; body?: unknown; etag?: string } | "lost";

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Front Desk" },
  EndsAt: "2027-01-12T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "MADE-UP", IsShared: false, HasHelper: false },
  Version: "0",
};

export class TestServer {
  readonly asked: Request[] = [];
  chart: Chart = makeChart();
  lists: Parameters<typeof makeReference>[0] = {};
  permissions: readonly Partial<Schemas["AuthPermission"]>[] = [];
  features: readonly string[] = ["ProcedurePicks"];
  /** "POST /procedurelogs/Batch": the answers one after the other; the last one stays. */
  readonly replies = new Map<string, Reply[]>();

  /** What the page listens to. */
  stream: EventTarget | undefined;
  /** Somebody else has changed something of the patient: "procedure.updated". */
  tells(Type: string): void {
    this.#events += 1;
    const change = { EventNum: this.#events, Type, PatNum, ServerDateTime: `${today}T09:00:00` };
    act(() => void this.stream?.dispatchEvent(new MessageEvent("change", { data: JSON.stringify(change) })));
  }
  #events = 10;

  answer(what: string, ...replies: Reply[]): void {
    this.replies.set(what, replies);
  }
  /** What is asked so is noted at once and answered only after the function that comes back is called. */
  holds(what: string): () => void {
    let go = () => {};
    this.#held.set(what, new Promise<void>((resolve) => (go = resolve)));
    return () => {
      this.#held.delete(what);
      go();
    };
  }
  readonly #held = new Map<string, Promise<void>>();
  refuse = (code: string, more: object = {}, status = 409): Reply => ({
    status,
    body: { type: "about:blank", title: "Refused", status, code, ...more },
  });
  /** What was sent that writes. */
  get saves(): readonly Request[] {
    return this.asked.filter(
      ({ method, path }) => method !== "GET" && !path.startsWith("/app/") && path !== "/patients/Search",
    );
  }

  readonly fetch = async (address: string, init: RequestInit & { headers: Headers }): Promise<Response> => {
    const { pathname, searchParams: query } = new URL(address, "http://localhost");
    const path = pathname.replace("/api/v1", "");
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    this.asked.push({ method, path, query, body, headers: init.headers });
    const say = ({ status = 200, body, etag }: Exclude<Reply, "lost">) =>
      new Response(body === undefined ? null : JSON.stringify(body), {
        status: body === undefined && status === 200 ? 204 : status,
        headers: { "Content-Type": "application/json", ...(etag && { ETag: etag }) },
      });
    await this.#held.get(`${method} ${path}`);
    const own = this.replies.get(`${method} ${path}`);
    const reply = own && own.length > 1 ? own.shift() : own?.[0];
    if (reply === "lost") throw new TypeError("no answer");
    if (reply) return say(reply);
    if (path === "/app/session") return say({ body: session });
    if (path === "/referencedata") return say({ body: makeReference(this.lists) });
    if (path === "/auth/me")
      return say({ body: { UserNum: 1, UserName: "Front Desk", Permissions: this.permissions } });
    if (path === "/capabilities")
      return say({
        body: {
          TimeZone: "America/Los_Angeles",
          Parts: [
            {
              Name: "patient",
              Resources: [
                { Path: "/procedurelogs", Since: "1.0", Features: this.features },
                { Path: "/eforms", Since: "1.0", Features: this.features },
              ],
            },
          ],
        },
      });
    if (path === "/patients/Search") return say({ body: { Items: [], HasMore: false, ServerDateTime: "" } });
    if (path.startsWith("/chartmodules/")) return say({ body: this.chart });
    return say({});
  };
}

/** Opens the Chart of the made-up patient, at the made-up day. */
export async function openChart(server: TestServer, page = "chart"): Promise<void> {
  vi.stubGlobal("fetch", server.fetch);
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      constructor() {
        super();
        server.stream = this;
      }
      close() {}
    },
  );
  history.replaceState(null, "", `/patients/${PatNum}/${page}`);
  render(createElement(Frame));
  await screen.findByRole("treegrid", { name: "Progress Notes" });
}

export function closeChart(): void {
  cleanup();
  setSession(null);
  localStorage.clear();
  vi.unstubAllGlobals();
}

export { PatNum, today };
