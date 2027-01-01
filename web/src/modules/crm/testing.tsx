// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests of the CRM's pages: a made-up web server with somebody signed in.
import { render } from "@testing-library/react";
import { vi } from "vitest";
import { Frame } from "../../app/Frame";
import { makeCrm } from "./made-up/crm.mjs";

export interface Asked {
  name: string;
  given: Record<string, unknown>;
}

const say = (body: unknown, status = 200) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status: body === undefined ? 204 : status,
    headers: { "Content-Type": "application/json" },
  });

/** jsdom's own Blob has no `text`. */
const textIn = (blob: Blob) =>
  new Promise<string>((done) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.readAsText(blob);
  });

/** December 31, 2026, 9:12 AM in the practice. */
export const now = new Date("2026-12-31T17:12:00Z");

/** What the page asked, and a place for other answers: `own["GET /comm/inbox"] = () => ...`; a `Response` goes out as it is. */
export function serve(granted: readonly string[] = ["CommContacts"]) {
  const asked: Asked[] = [];
  const own: Record<string, (given: Record<string, unknown>) => unknown> = {};
  const User = { UserNum: 1, UserName: "Fran" };
  const lists: Record<string, object[]> = {
    Defs: [
      { DefNum: 601, Category: "ImageCats", ItemName: "Photos", ItemValue: "", ItemOrder: 0, IsHidden: false },
      { DefNum: 602, Category: "ImageCats", ItemName: "Letters", ItemValue: "", ItemOrder: 1, IsHidden: false },
      { DefNum: 603, Category: "ImageCats", ItemName: "Old", ItemValue: "", ItemOrder: 2, IsHidden: true },
    ],
    Userods: [
      { UserNum: 1, UserName: "Fran" },
      { UserNum: 2, UserName: "Lena" },
    ],
  };
  vi.useFakeTimers({ toFake: ["Date"], now });
  const refuse = (status: number, code: string, title: string, more = {}) =>
    say({ type: "about:blank", title, status, code, ...more }, status);
  const { routes } = makeCrm({
    start: now.getTime(),
    refuse,
    sound: () => new Response("sound", { headers: { "Content-Type": "audio/wav" } }),
  });
  const frame: Record<string, () => unknown> = {
    "GET /app/session": () => ({
      SessionId: "s1",
      CsrfToken: "c",
      User,
      EndsAt: "2030-01-01T00:00:00Z",
      IdleMinutes: 20,
      Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
      Version: "0",
    }),
    "GET /auth/me": () => ({ User, Permissions: granted.map((PermType) => ({ PermType })) }),
    "GET /capabilities": () => ({ TimeZone: "America/Los_Angeles" }),
  };
  vi.stubGlobal(
    "fetch",
    async (address: string, { method = "GET", body }: { method?: string; body?: string | FormData }) => {
      const { pathname, searchParams } = new URL(address, "http://localhost");
      const name = `${method} ${pathname.replace("/api/v1", "")}`;
      if (name === "GET /referencedata")
        return say({
          Items: (searchParams.get("Lists") ?? "")
            .split(",")
            .map((Name) => ({ Name, Version: "1", Rows: lists[Name] ?? [] })),
          ServerDateTime: now.toISOString(),
        });
      const parts = body instanceof FormData ? body : null;
      // Of one with a file: what is said of it, and the file under "file".
      const given: Record<string, unknown> = parts
        ? {
            ...JSON.parse(await textIn((parts.get("Text") ?? parts.get("Document")) as Blob)),
            file: parts.get("Picture") ?? parts.get("File"),
          }
        : body
          ? JSON.parse(body as string)
          : Object.fromEntries(searchParams);
      const nums = [...name.matchAll(/\/(\d+)/g)].map(([, number]) => Number(number));
      const route = name.replace(/\/\d+/g, "/{}");
      if (name in frame) return say(own[name] ? await own[name](given) : frame[name]?.());
      asked.push({ name, given });
      try {
        const answer = own[name] ? own[name](given) : routes[route]?.({ nums, given, user: 1 });
        return answer instanceof Response ? answer : say(answer);
      } catch (refused) {
        if (refused instanceof Response) return refused;
        throw refused;
      }
    },
  );
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      close() {}
    },
  );
  const saves = () => asked.filter(({ name }) => /^\w+ \/comm/.test(name) && !/^GET|\/Search$/.test(name));
  return { asked, own, refuse, saves };
}

export function open(address: string) {
  history.replaceState(null, "", address);
  render(<Frame />);
}
