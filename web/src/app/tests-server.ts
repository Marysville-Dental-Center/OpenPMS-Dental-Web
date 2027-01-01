// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only. The made-up servers of the modules know nothing of versions that are missing, so a save that the real server can only refuse
// looked fine in every test. So did whatever doesn't fit the specification. Here both are refused as there, whatever server a test puts in.
import { vi } from "vitest";
import { PATHS } from "../api/paths";
import type { Operations } from "../api/types";
import { WANTS_VERSION } from "../api/wants-version";
import { faultsOfRequest } from "./tests-requests";

const addressed = (name: keyof Operations) => {
  const [method, path] = PATHS[name];
  return { method, path: new RegExp(`^(?:/api/v1)?${path.replace(/\{\w+\}/g, "[^/]+")}$`) };
};
/** One operation makes a new one and changes a stored one: only with this number in the body there is a version to send. */
const numbers: Partial<Record<keyof Operations, string>> = { saveOrthoCase: "OrthoCaseNum" };
const wanted = WANTS_VERSION.map((name) => ({ ...addressed(name), number: numbers[name] }));

/** What the server says to a save without `If-Match`, where it wants one. */
export function refusalOf(address: string, { method = "GET", headers, body }: RequestInit = {}): Response | null {
  if (method === "GET" || new Headers(headers).has("If-Match")) return null;
  const { pathname } = new URL(address, "http://localhost");
  const known = wanted.find((one) => one.method === method && one.path.test(pathname));
  if (!known) return null;
  if (known.number && typeof body === "string" && !JSON.parse(body)[known.number]) return null;
  const errors = { "If-Match": [{ code: "required", message: "send the ETag of the object as you read it" }] };
  const problem = { type: "/problems/validation-failed", title: "The request is invalid", status: 400 };
  return Response.json({ ...problem, code: "validation_failed", errors }, { status: 400 });
}

const own = Symbol.for("openpms: what is refused in tests");
/**
 * The files of the unit suite share `vi`, and this module only until one of them resets the modules: those after it have a copy of their own. So
 * what there is once stands at `vi`.
 */
const shared = (): { refused: string[]; stub: typeof vi.stubGlobal } => {
  const at = vi as typeof vi & { [own]?: ReturnType<typeof shared> };
  at[own] ??= { refused: [], stub: vi.stubGlobal.bind(vi) };
  return at[own];
};
/** What was refused since the last test: a test that looks at something else is red by it too, and says which member it was. */
export const takeRefused = (): readonly string[] => shared().refused.splice(0);

/** What the server says to a request that doesn't fit the specification: a member that is missing or unknown, a time without its offset, a text too long. */
export function refusalOfShape(address: string, how: RequestInit = {}): Response | null {
  const errors = faultsOfRequest(address, how).map((one) => ({ ...one, code: "invalid" }));
  if (errors.length === 0) return null;
  const { pathname } = new URL(address, "http://localhost");
  shared().refused.push(
    `The API's specification doesn't allow ${how.method ?? "GET"} ${pathname}: ${errors.map(({ field, message }) => `${field}: ${message}`).join("; ")}`,
  );
  const problem = { type: "/problems/validation-failed", title: "The request is not valid", status: 400 };
  return Response.json({ ...problem, code: "validation_failed", errors }, { status: 400 });
}

/** From now on `vi.stubGlobal("fetch", ...)` puts the refusal before the test's own server, which still hears of every request that isn't refused. */
export function refuseAsTheServer({ hasVersions }: { hasVersions: () => boolean }): void {
  const { stub } = shared();
  vi.stubGlobal = (name, value) => {
    if (name !== "fetch" || typeof value !== "function") return stub(name, value);
    const guarded = new Proxy(value as typeof fetch, {
      apply: (server, self, [address, how]: [string, RequestInit | undefined]) => {
        const refusal =
          typeof address === "string"
            ? ((hasVersions() ? refusalOf(address, how) : null) ?? refusalOfShape(address, how))
            : null;
        return refusal ? Promise.resolve(refusal) : Reflect.apply(server, self, [address, how]);
      },
    });
    return stub(name, guarded);
  };
}
