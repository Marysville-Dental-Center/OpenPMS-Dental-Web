// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only. The made-up servers of the modules know nothing of versions that are missing, so a save that the real server can only refuse
// looked fine in every test. Here it is refused as there, whatever server a test puts in.
import { vi } from "vitest";
import { PATHS } from "../api/types";
import { WANTS_VERSION } from "../api/wants-version";

const wanted = WANTS_VERSION.map((name) => {
  const [method, path] = PATHS[name];
  return { method, path: new RegExp(`^(?:/api/v1)?${path.replace(/\{\w+\}/g, "[^/]+")}$`) };
});

/** What the server says to a save without `If-Match`, where it wants one. */
export function refusalOf(address: string, { method = "GET", headers }: RequestInit = {}): Response | null {
  if (method === "GET" || new Headers(headers).has("If-Match")) return null;
  const { pathname } = new URL(address, "http://localhost");
  if (!wanted.some((one) => one.method === method && one.path.test(pathname))) return null;
  const errors = { "If-Match": [{ code: "required", message: "send the ETag of the object as you read it" }] };
  const problem = { type: "/problems/validation-failed", title: "The request is invalid", status: 400 };
  return Response.json({ ...problem, code: "validation_failed", errors }, { status: 400 });
}

/** From now on `vi.stubGlobal("fetch", ...)` puts the refusal before the test's own server, which still hears of every request that isn't refused. */
export function refuseWithoutVersion(isOn: () => boolean): void {
  const stub = vi.stubGlobal.bind(vi);
  vi.stubGlobal = (name, value) => {
    if (name !== "fetch" || typeof value !== "function") return stub(name, value);
    const guarded = new Proxy(value as typeof fetch, {
      apply: (server, self, [address, how]: [string, RequestInit | undefined]) => {
        const refusal = isOn() && typeof address === "string" ? refusalOf(address, how) : null;
        return refusal ? Promise.resolve(refusal) : Reflect.apply(server, self, [address, how]);
      },
    });
    return stub(name, guarded);
  };
}
