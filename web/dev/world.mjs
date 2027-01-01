// SPDX-License-Identifier: AGPL-3.0-or-later
// What the made-up answers of all modules share. Each module has `src/modules/<module>/made-up/answers.mjs`, which dev/pretend.mjs and
// tools/look.mjs find by themselves, so that no two modules change the same file. A part of a module that somebody else builds may have its own,
// in `src/modules/<module>/<part>/made-up/answers.mjs`. It may export, each of these if it needs it:
//
//   rights       permissions that the made-up users have, by their names in the API: ["AccountModule", ...]
//   without      those that one of them lacks, so that one sees what is said then: { "Fran Dummy": ["ArchivedPatientSelect"] }
//   lists        rows for getReferenceData, { Defs: [...], Prefs: [...] }, or a function that gives them as they are now
//   owns         the names of the lists whose rows come first: ["Providers"]. Of two rows with the same key the first counts. Each list
//                has one owner; the others add to it
//   features     what the server can beside what every one can: [["/procedurelogs", "ProcedurePicks"], ...]
//   begin(world) called once at the start; gives back `(asked) => result | undefined`: routes({ ... }), patterns([...]), or one's own
//   opened       what opens on a page, for the same look: [{ name, address, steps }]. Each step is an expression that does one thing in the
//                page and is true when it could: it is tried until then
//   looks        addresses that `npm run look` opens in each size: ["/patients/912/chart"]
//
//   world:  { patients, today, change(event), screen(request, name, read) }
//   asked:  { name: "GET /patients/912/x", method, path, query: URLSearchParams, body, bytes, given, session, request, answer }
//           `given` is the body of a save and the query of a read, as an object
//   result: { body, etag? } as JSON, or { bytes, type, headers? }: a picture, a file
import { readdirSync } from "node:fs";

/** Where a made-up answer says no. */
export class Problem extends Error {
  constructor(status, code, title, more) {
    super(title);
    this.problem = { type: "about:blank", title, status, code, ...more };
  }
}
export const refuse = (status, code, title, more) => new Problem(status, code, title, more);

/** Any one of them is enough. */
export const needs = (session, ...permissions) => {
  if (!permissions.some((one) => session.user.has.includes(one)))
    throw refuse(403, "permission_denied", "Not permitted", { Permissions: permissions });
};

/** What a route gives back when the address is its own, but not this record: the next route is asked, then the next module. */
export const pass = Symbol("pass");

/** What a route gives back where it is no JSON. */
export class File {
  constructor(type, bytes) {
    this.type = type;
    this.bytes = bytes;
  }
}
const resultOf = (body, etag) => {
  if (body === pass) return undefined;
  if (body instanceof File) return { type: body.type, bytes: body.bytes };
  return Buffer.isBuffer(body) ? { type: "image/png", bytes: body } : { body, etag };
};

/** `routes({ "GET /patients/{}/Recalls": ({ nums: [PatNum], query, given, session }) => ({ Items: [] }) })`. {} is a number. */
export function routes(map) {
  const all = Object.entries(map).map(([name, give]) => [
    new RegExp(`^${name.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replaceAll("{}", "(\\d+)")}$`),
    give,
  ]);
  return async (asked) => {
    for (const [pattern, give] of all) {
      const found = pattern.exec(asked.name);
      if (found) return resultOf(await give({ ...asked, nums: found.slice(1).map(Number) }));
    }
    return undefined;
  };
}

/**
 * For lists of `[/^GET \/api\/v1\/patients\/(\d+)$/, (session, query, number) => body]`. A save gets its body in the place of the query, and
 * `{ given, answer, request }` stands at the end and with the session.
 */
export const patterns = (list) => async (asked) => {
  const { method, path, query, given, answer, request, session } = asked;
  for (const [pattern, give] of list) {
    const found = pattern.exec(`${method} /api/v1${path}`);
    if (!found) continue;
    const more = { given, answer, request };
    const body = await give({ ...session, ...more }, method === "GET" ? query : given, ...found.slice(1), more);
    if (body !== pass) return resultOf(body);
  }
  return undefined;
};

/**
 * For a map `"PUT /api/v1/tasks/{}"` to a route that is called in a way of its own: `call(route, asked, number, key)`. What it throws with a
 * `code` is a refusal.
 */
export const byNumber = (map, call) => async (asked) => {
  const number = /\/(\d+)(?=\/|$)/.exec(asked.path)?.[1];
  const path = number ? asked.path.replace(`/${number}`, "/{}") : asked.path;
  const key = `${asked.method} /api/v1${path}`;
  const route = map[key];
  if (!route) return undefined;
  try {
    return await call(route, asked, number && Number(number), key);
  } catch (error) {
    throw error.code && !error.problem ? refuse(error.status, error.code, error.message, error.more) : error;
  }
};

const isBook = (file) => Number(file.startsWith("appointments/"));

/** The made-up parts of all modules that have any, in the order of their names, but the appointment book first: its lists count before others. */
export async function collect() {
  // For tools/reached.py, which otherwise takes every file of the folder for one that is read here.
  // Reads only: src/modules/**/made-up/answers.mjs
  const modules = new URL("../src/modules/", import.meta.url);
  const files = readdirSync(modules, { recursive: true })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => /^[^/]+(\/[^/]+)?\/made-up\/answers\.mjs$/.test(file))
    .sort((one, other) => isBook(other) - isBook(one) || (one < other ? -1 : 1));
  return Promise.all(files.map((file) => import(new URL(file, modules))));
}
