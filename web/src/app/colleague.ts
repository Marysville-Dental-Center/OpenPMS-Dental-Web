// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: a colleague saves something while one types, in front of whatever test server the module has. Import it before the page is
// opened, as it finds the page's memory then.
import { QueryClient } from "@tanstack/react-query";
import { act, waitFor } from "@testing-library/react";
import { expect, vi } from "vitest";

let memory: QueryClient | undefined;
const mount = QueryClient.prototype.mount;
QueryClient.prototype.mount = function () {
  memory = this;
  mount.call(this);
};

/** What a live change does (data.ts): everything that shows is read again. Wait for what it shows then. */
export async function renew(): Promise<void> {
  if (!memory) throw new Error("No page is open.");
  const now = memory;
  // What a panel has opened for itself isn't renewed.
  await act(async () => void now.invalidateQueries({ predicate: ({ meta }) => meta !== undefined }));
}

/** The version of what the colleague has saved. */
export const newer = '"newer"';

// biome-ignore lint/suspicious/noExplicitAny: the answer of the module's own test server
type Body = any;

/**
 * Somebody has typed something (that is done before). A colleague saves; the page is told and shows it. Then one saves: it goes with the version
 * one began with, and is refused. Theirs was seen, so the next save puts one's own in its place. Gives the body of that save: it has only what one
 * has typed, so let `change` change something else of the record too.
 */
export async function savesMeanwhile({
  read,
  write,
  change,
  seen,
  save,
}: {
  /** "GET /comm/contacts/83": the read of the page. */
  read: RegExp;
  /** "PUT /comm/contacts/83" */
  write: RegExp;
  /** What the read answers from now on, with `newer` as the record's `ETag` where that stands in the answer. */
  change: (body: Body) => Body;
  /** What the page says about it while one still types. */
  seen: () => unknown;
  save: () => unknown;
}): Promise<Body> {
  const usual = globalThis.fetch;
  const sent: (string | null)[] = [];
  let body: Body;
  vi.stubGlobal("fetch", async (address: string, init: RequestInit = {}) => {
    const name = `${init.method ?? "GET"} ${new URL(address, "http://localhost").pathname.replace("/api/v1", "")}`;
    const headers = new Headers(init.headers);
    if (read.test(name)) {
      headers.delete("If-None-Match");
      const answer = await usual(address, { ...init, headers });
      const given = new Headers(answer.headers);
      given.set("ETag", newer);
      return new Response(JSON.stringify(change(await answer.json())), { status: answer.status, headers: given });
    }
    if (!write.test(name)) return usual(address, init);
    sent.push(headers.get("If-Match"));
    body = JSON.parse(String(init.body ?? "null"));
    if (sent.at(-1) !== newer)
      return Response.json(
        { type: "about:blank", title: "Changed", status: 412, code: "changed_elsewhere" },
        { status: 412 },
      );
    // The test server knows nothing of the colleague.
    if (sent[0]) headers.set("If-Match", sent[0]);
    return usual(address, { ...init, headers });
  });
  await renew();
  await waitFor(seen);
  await save();
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toBeTruthy();
  expect(sent[0]).not.toBe(newer);
  // The refusal is there, and the page goes on from theirs.
  await act(async () => void (await new Promise((done) => setTimeout(done, 50))));
  await save();
  await waitFor(() => expect(sent.at(-1)).toBe(newer));
  expect(sent).toHaveLength(2);
  return body;
}
