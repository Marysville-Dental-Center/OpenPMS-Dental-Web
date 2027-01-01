// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only. The made-up servers of the modules know nothing of versions that are missing, so a save that the real server can only refuse
// looked fine in every test. So did a time without its offset. Here both are refused as there, whatever server a test puts in.
import { appendFileSync } from "node:fs";
import { vi } from "vitest";
import { PATHS } from "../api/paths";
import { TIMES } from "../api/times";
import type { Operations } from "../api/types";
import { WANTS_VERSION } from "../api/wants-version";

const addressed = (name: keyof Operations) => {
  const [method, path] = PATHS[name];
  return { method, path: new RegExp(`^(?:/api/v1)?${path.replace(/\{\w+\}/g, "[^/]+")}$`) };
};
/** One operation makes a new one and changes a stored one: only with this number in the body there is a version to send. */
const numbers: Partial<Record<keyof Operations, string>> = { saveOrthoCase: "OrthoCaseNum" };
const wanted = WANTS_VERSION.map((name) => ({ ...addressed(name), number: numbers[name] }));
const timed = Object.entries(TIMES).map(([name, places]) => ({ ...addressed(name as keyof Operations), name, places }));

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

/** What stands at a place of a body, as "Rows[].DateTimeService": with the place itself, as the server names it. */
function at(
  value: unknown,
  steps: readonly string[],
  place = "",
): readonly (readonly [place: string, value: unknown])[] {
  const [step, ...others] = steps;
  if (step === undefined) return [[place, value]];
  if (typeof value !== "object" || value === null) return [];
  if (step === "[]")
    return Array.isArray(value) ? value.flatMap((one, index) => at(one, others, `${place}[${index}]`)) : [];
  const names = step === "*" ? Object.keys(value) : Object.hasOwn(value, step) ? [step] : [];
  return names.flatMap((name) =>
    at((value as Record<string, unknown>)[name], others, place ? `${place}.${name}` : name),
  );
}
const isTime = (value: unknown): boolean =>
  typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/i.test(value);

/**
 * `TIMES_SEEN=<file> npx vitest run` writes down which times the tests send at all: the guard says nothing of one that no test sends. Compare it with
 * `TIMES`. In an ordinary run nothing is written.
 */
function note(name: string, place: string): void {
  const file = process.env.TIMES_SEEN;
  if (file) appendFileSync(file, `${name} ${place}\n`);
}

/** What the server says to a time without its offset: the same hour is another moment in another zone. Nothing at all is no time, and no fault. */
export function refusalOfTimes(address: string, { method = "GET", body }: RequestInit = {}): Response | null {
  const { pathname, searchParams } = new URL(address, "http://localhost");
  // An address with a word in it is another operation than the one with a number there: "/appointments/SaveEdit".
  const places = timed.filter((one) => one.method === method && one.path.test(pathname));
  const exact = places.filter(({ path }) => !path.source.includes("[^/]+"));
  const [known] = exact.length > 0 ? exact : places;
  if (!known) return null;
  const sent: unknown = typeof body === "string" ? JSON.parse(body) : undefined;
  const wrong = known.places.flatMap((place) => {
    const given = (
      place.startsWith("?")
        ? searchParams.getAll(place.slice(1)).map((value) => [place.slice(1), value] as const)
        : at(sent, place.replaceAll("[]", ".[]").split(".").filter(Boolean))
    ).filter(([, value]) => value !== null && value !== undefined);
    if (given.length > 0) note(known.name, place);
    return given.filter(([, value]) => !isTime(value)).map(([field]) => field);
  });
  if (wrong.length === 0) return null;
  const message = "a date-time with an offset (RFC 3339), or null";
  const errors = wrong.map((field) => ({ field, code: "invalid", message }));
  const problem = { type: "/problems/validation-failed", title: "The request is not valid", status: 400 };
  return Response.json({ ...problem, code: "validation_failed", errors }, { status: 400 });
}

/** From now on `vi.stubGlobal("fetch", ...)` puts the refusal before the test's own server, which still hears of every request that isn't refused. */
export function refuseAsTheServer({ hasVersions }: { hasVersions: () => boolean }): void {
  const stub = vi.stubGlobal.bind(vi);
  vi.stubGlobal = (name, value) => {
    if (name !== "fetch" || typeof value !== "function") return stub(name, value);
    const guarded = new Proxy(value as typeof fetch, {
      apply: (server, self, [address, how]: [string, RequestInit | undefined]) => {
        const refusal =
          typeof address === "string"
            ? ((hasVersions() ? refusalOf(address, how) : null) ?? refusalOfTimes(address, how))
            : null;
        return refusal ? Promise.resolve(refusal) : Reflect.apply(server, self, [address, how]);
      },
    });
    return stub(name, guarded);
  };
}
