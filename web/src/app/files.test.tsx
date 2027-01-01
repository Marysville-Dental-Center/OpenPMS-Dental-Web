// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ApiError } from "../api/client";
import { useFile, usePaper } from "./files";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("a file is read, again on demand, and never stands under another one's name", async () => {
  const signals: AbortSignal[] = [];
  let isGone = true;
  vi.stubGlobal("fetch", async (address: string, { signal }: { signal: AbortSignal }) => {
    signals.push(signal);
    if (isGone)
      return new Response(JSON.stringify({ code: "file_missing", title: "Gone", status: 404 }), {
        status: 404,
        headers: { "Content-Type": "application/problem+json" },
      });
    return new Response(`%PDF ${address}`, { headers: { "Content-Type": "application/pdf" } });
  });
  const { result, rerender, unmount } = renderHook(
    ({ DocNum }) => useFile("getDocumentFile", DocNum === null ? null : { Path: { DocNum } }),
    { initialProps: { DocNum: null as number | null } },
  );
  expect(result.current).toMatchObject({ file: null, isReading: false });
  expect(signals).toHaveLength(0);
  rerender({ DocNum: 5 });
  expect(result.current.isReading).toBe(true);
  await waitFor(() => expect(result.current.error).toBeInstanceOf(ApiError));
  isGone = false;
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.file).not.toBeNull());
  expect(await result.current.file?.text()).toContain("/documents/5/File");
  rerender({ DocNum: 6 });
  expect(result.current.file).toBeNull();
  await waitFor(() => expect(result.current.file).not.toBeNull());
  rerender({ DocNum: 7 });
  unmount();
  expect(signals.at(-1)?.aborted).toBe(true);
});

test("a paper is asked for with what fills it, once for the same", async () => {
  const asked: [string, unknown][] = [];
  vi.stubGlobal("fetch", async (address: string, { method, body }: { method: string; body: string }) => {
    asked.push([`${method} ${address}`, JSON.parse(body)]);
    return new Response("%PDF", { headers: { "Content-Type": "application/pdf" } });
  });
  const { result, rerender } = renderHook(({ PatNum }) => usePaper({ Sheet: { PatNum } }), {
    initialProps: { PatNum: 9 },
  });
  await waitFor(() => expect(result.current.file).not.toBeNull());
  rerender({ PatNum: 9 });
  expect(asked).toEqual([["POST /app/papers/Sheets", { PatNum: 9 }]]);
});
