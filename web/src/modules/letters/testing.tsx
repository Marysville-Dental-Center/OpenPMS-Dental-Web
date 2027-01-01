// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: a panel as another module opens it, with the made-up letters of made-up/, and what it asked them.
import { type QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, render } from "@testing-library/react";
import { type ReactNode, useEffect, useRef } from "react";
import { vi } from "vitest";
import { PracticeTime } from "../../app/clock";
import { newMemory, takeChange } from "../../app/data";
import { NoticeProvider } from "../../app/notice";
import { SidePanelProvider, useSidePanel } from "../../app/panel";
import { SessionGate } from "../../app/session";
import { AskProvider } from "../../ui/Dialog";
import { lists, makeLetters, routeOf } from "./made-up/letters.mjs";

export const today = "2026-12-31";
export interface Asked {
  name: string;
  query: URLSearchParams;
  headers: Headers;
  // biome-ignore lint/suspicious/noExplicitAny: what a page sends is looked at member by member
  body: any;
}
/** The same record saved by somebody else, with the version that is stored now. */
export async function savedByColleague(read: string, save: string, body: object, method = "PUT"): Promise<void> {
  const stored = await fetch(`/api/v1${read}`);
  const headers = { "If-Match": stored.headers.get("ETag") ?? "" };
  const { ok } = await fetch(`/api/v1${save}`, { method, headers, body: JSON.stringify(body) });
  if (!ok) throw new Error("The colleague's save was refused");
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

/** A file and what is said of it, each by its name. */
async function partsOf(form: FormData): Promise<object> {
  const parts = [...form].map(async ([name, part]) => {
    if (!(part instanceof Blob)) return [name, part];
    return [name, name === "File" ? new Uint8Array(await part.arrayBuffer()) : JSON.parse(await part.text())];
  });
  return Object.fromEntries(await Promise.all(parts));
}

export const rights = ["ProcComplCreate", "ProcCompleteNote", "ChartModule"];
type Show = (sidePanel: ReturnType<typeof useSidePanel>) => void;
/** Of the person who is signed in. */
let own: QueryClient | undefined;
function Page({ show }: { show: Show }) {
  own = useQueryClient();
  const sidePanel = useSidePanel();
  const first = useRef(show);
  // biome-ignore lint/correctness/useExhaustiveDependencies: it is opened once
  useEffect(() => first.current(sidePanel), []);
  return <main>{sidePanel.panel}</main>;
}
/** `instead` may answer before the made-up practice does: a body, or a refusal thrown. */
export async function open(
  show: Show,
  {
    has = rights,
    more = {},
    instead,
  }: {
    has?: readonly string[];
    more?: Record<string, object[]>;
    instead?: (asked: Asked) => object | undefined;
  } = {},
) {
  cleanup();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${today}T09:08:00-08:00`));
  const routes = makeLetters({ today, refuse, change: () => {} });
  const asked: Asked[] = [];
  const User = { UserNum: 1, UserName: "Front Desk", EmployeeNum: 5, ProvNum: null };
  const rows: Record<string, object[]> = {
    Providers: [{ ProvNum: 1, Abbr: "EXAM", FName: "Erin", LName: "Example" }],
    Userods: [{ UserNum: 1, UserName: "Front Desk" }],
  };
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
      Items: [{ PatNum: 912, LName: "Demo", FName: "Ines", MiddleI: "", Preferred: "", PriProv: 1 }].filter((one) =>
        body?.PatNums?.includes(one.PatNum),
      ),
      HasMore: false,
      ServerDateTime: `${today}T09:08:00-08:00`,
    }),
    "GET /capabilities": () => ({ TimeZone: "America/Los_Angeles" }),
    "GET /referencedata": ({ query }) => ({
      Items: (query.get("Lists") ?? "").split(",").map((Name) => ({
        Name,
        Version: "1",
        Rows: [...(more[Name] ?? []), ...(rows[Name] ?? []), ...(lists[Name] ?? [])],
      })),
      ServerDateTime: `${today}T09:08:00-08:00`,
    }),
    "POST /audit/trail/Printing": () => ({}),
    "POST /commlogs/Batch": () => ({ Items: [] }),
    "POST /documents/Files": ({ body }) => ({
      PatNum: body.Document.PatNum,
      FileName: "DemoInes1.docx",
      FileKey: body.Document.FileKey,
      Size: body.File.length,
      Sha256: body.Document.Sha256,
    }),
    "POST /documents": () => ({ DocNum: 7900 }),
    "POST /sheets/SaveNew": () => ({ SheetNums: [1] }),
  };
  const serve = async (url: string, { method = "GET", headers, body }: RequestInit = {}) => {
    const { pathname, searchParams: query } = new URL(url, "http://localhost");
    const path = pathname.replace(/^\/api\/v1/, "");
    const given = body instanceof FormData ? await partsOf(body) : body ? JSON.parse(String(body)) : undefined;
    const one: Asked = { name: `${method} ${path}`, query, headers: new Headers(headers), body: given };
    asked.push(one);
    const say = (answer: unknown, status: number, etag?: string) =>
      new Response(answer === undefined ? null : JSON.stringify(answer), {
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
      const made = found?.route({ query, body: given, request, number: found.number });
      if (!made) return say({ type: "", title: "Not found", status: 404, code: "not_found" }, 404);
      if ("bytes" in made) return new Response(made.bytes, { status: 200, headers: { "Content-Type": made.type } });
      return say(made.body, made.body === undefined ? 204 : 200, made.etag);
    } catch (fault) {
      if (!(fault instanceof Refusal)) throw fault;
      return say({ type: "", title: fault.message, status: fault.status, code: fault.code }, fault.status);
    }
  };
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      close() {}
    },
  );
  const within = (page: ReactNode) => (
    <SessionGate>
      <PracticeTime>
        <AskProvider>
          <NoticeProvider>
            <SidePanelProvider>{page}</SidePanelProvider>
          </NoticeProvider>
        </AskProvider>
      </PracticeTime>
    </SessionGate>
  );
  const memory = newMemory();
  const root = createRootRoute({
    component: () => <QueryClientProvider client={memory}>{within(<Page show={show} />)}</QueryClientProvider>,
    notFoundComponent: () => null,
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ["/one"] }) });
  await act(async () => void render(<RouterProvider router={router as never} />));
  /** A colleague has changed something, and the page reads it again in the background. */
  const colleague = (Type: string) =>
    act(
      async () => own && takeChange(own, { EventNum: 1, Type, PatNum: 912, ServerDateTime: `${today}T09:08:00-08:00` }),
    );
  return { asked, router, colleague, of: (name: string) => asked.filter((one) => one.name === name) };
}
