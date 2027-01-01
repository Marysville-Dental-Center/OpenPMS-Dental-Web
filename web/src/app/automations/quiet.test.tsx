// SPDX-License-Identifier: AGPL-3.0-or-later
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { Quiet } from "./steps";
import { quietOf, useQuieted } from "./useAutomations";

afterEach(() => void vi.useRealTimers());

const minute = 60_000;

test("what was said is there for ten minutes, and reading it changes nothing", () => {
  const quiet = new Quiet();
  expect(quiet.all(0)).toEqual([]);
  quiet.take(1, 912, 0);
  quiet.take(2, 913, 4 * minute);
  // It was quiet already: the time stays that of the first.
  quiet.take(1, 912, 5 * minute);
  expect(quiet.all(10 * minute - 1)).toEqual([
    { AutomationNum: 1, PatNum: 912, at: 0 },
    { AutomationNum: 2, PatNum: 913, at: 4 * minute },
  ]);
  expect(quiet.all(10 * minute)).toEqual([{ AutomationNum: 2, PatNum: 913, at: 4 * minute }]);
  expect(quiet.take(1, 912, 10 * minute)).toBe(true);
  expect(quiet.take(2, 913, 14 * minute - 1)).toBe(false);
});

test("a list that is open goes along", () => {
  vi.useFakeTimers();
  const memory = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={memory}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(useQuieted, { wrapper });
  expect(result.current).toEqual([]);
  const at = Date.now();
  quietOf(memory).take(1, 912, at);
  act(() => void vi.advanceTimersByTime(1000));
  const first = result.current;
  expect(first).toEqual([{ AutomationNum: 1, PatNum: 912, at }]);
  act(() => void vi.advanceTimersByTime(8 * minute));
  // Nothing new: the page isn't drawn again for it.
  expect(result.current).toBe(first);
  act(() => void vi.advanceTimersByTime(2 * minute));
  expect(result.current).toEqual([]);
});
