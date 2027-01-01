// SPDX-License-Identifier: AGPL-3.0-or-later
import { QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { newMemory } from "./data";
import { troubleOf } from "./problems";
import { isInDoubt, type Saved, useSave } from "./saving";

/** What comes to each try, one after the other. */
let answers: ("lost" | [status: number, code?: string])[];
let sent: (string | null)[][];
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  sent = [];
  vi.stubGlobal("fetch", async (_: string, { headers }: { headers: Headers }) => {
    sent.push(["Idempotency-Key", "If-Match"].map((name) => new Headers(headers).get(name)));
    const [status, code] = ((answer) => {
      if (!answer || answer === "lost") throw new TypeError("Failed to fetch");
      return answer;
    })(answers.shift());
    return status === 204
      ? new Response(null, { status })
      : Response.json({ type: "about:blank", title: "No", status, code }, { status });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function drop(gone?: string): Promise<Saved<"deleteTaskNote">> {
  const { result } = renderHook(() => useSave("deleteTaskNote", gone ? { gone } : {}), {
    wrapper: ({ children }) => <QueryClientProvider client={newMemory()}>{children}</QueryClientProvider>,
  });
  let saved: Saved<"deleteTaskNote"> | undefined;
  void result.current.save({ Path: { TaskNoteNum: 7 } }, { etag: '"1"' }).then((one) => {
    saved = one;
  });
  await vi.advanceTimersByTimeAsync(5000);
  await waitFor(() => expect(saved).toBeDefined());
  return saved as Saved<"deleteTaskNote">;
}

test("after a lost answer the page finds out whether it is deleted, by the very same request", async () => {
  for (const found of [[204], [404, "not_found"]] as [number, string?][]) {
    answers = ["lost", found];
    sent = [];
    expect((await drop()).ok).toBe(true);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
    expect(sent[0]?.[1]).toBe('"1"');
  }
});

test("refused then, it surely wasn't deleted, and the reason is said", async () => {
  answers = ["lost", [412, "precondition_failed"]];
  const saved = await drop();
  expect(saved.ok).toBe(false);
  expect(!saved.ok && isInDoubt(saved.error)).toBe(false);
  expect(!saved.ok && troubleOf(saved.error).title).toContain("changed");
});

test("without any answer it says that it may be deleted, and nothing about saving", async () => {
  answers = ["lost", "lost", [503, "api_unreachable"]];
  const saved = await drop();
  if (saved.ok) throw new Error("Nobody can know that");
  expect(isInDoubt(saved.error)).toBe(true);
  const { title, text } = troubleOf(saved.error);
  expect(title).toBe("It may be deleted already");
  expect(text).not.toContain("save");
  expect(sent).toHaveLength(3);
});

test("where the button says Drop, so do the words", async () => {
  answers = ["lost", "lost", [503, "api_unreachable"]];
  const saved = await drop("dropped");
  expect(!saved.ok && troubleOf(saved.error).title).toBe("It may be dropped already");
});
