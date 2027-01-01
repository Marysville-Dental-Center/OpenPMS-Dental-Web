// SPDX-License-Identifier: AGPL-3.0-or-later
// The saves of the hardware when the answer is lost or the first try is still running: the same once more has the same key.
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { newMemory } from "../../../app/data";
import { NoticeProvider } from "../../../app/notice";
import { PatNum } from "../testing";
import { type HardwareActs, useHardware } from "./useHardware";

const pieces = [{ OrthoHardwareNum: 1 }, { OrthoHardwareNum: 2 }];
const saves: readonly (readonly [string, (to: HardwareActs) => Promise<unknown>])[] = [
  ["Add Single", (to) => to.add({ Teeth: ["3", "4"], OrthoHardwareSpecNums: [21] })],
  ["Prescriptions", (to) => to.add({ OrthoRxNums: [31] })],
  ["Copy to Today", (to) => to.add({ CopyFrom: [1, 2] })],
  ["Hide", (to) => to.setHidden(pieces, true)],
  ["Delete", (to) => to.remove(pieces)],
  ["Edit", (to) => to.update(1, { Note: "New" }, '"v1"')],
];

let memory: QueryClient;
let keys: (string | null)[];
let how: "lost" | "running";
beforeEach(() => {
  memory = newMemory();
  keys = [];
  setSession({ CsrfToken: "secret" } as never);
  vi.stubGlobal("fetch", async (_: string, { method = "GET", headers }: RequestInit = {}) => {
    const json = { headers: { "Content-Type": "application/json" } };
    if (method === "GET") return new Response(JSON.stringify({ PatNum, OrthoHardwares: [] }), json);
    keys.push(new Headers(headers).get("Idempotency-Key"));
    if (keys.length > 1) return new Response(JSON.stringify({ Items: [] }), json);
    if (how === "lost") throw new TypeError("no answer");
    const code = "idempotency_in_progress";
    return new Response(JSON.stringify({ type: "about:blank", title: "", status: 409, code }), {
      ...json,
      status: 409,
    });
  });
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
});

const Around = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={memory}>
    <NoticeProvider>{children}</NoticeProvider>
  </QueryClientProvider>
);

describe.each(saves)("%s", (_, save) => {
  test.each(["lost", "running"] as const)("%s", async (one) => {
    how = one;
    const { result } = renderHook(() => useHardware(PatNum), { wrapper: Around });
    await act(async () => void (await save(result.current)));
    await waitFor(() => expect(screen.getByRole("status").textContent).not.toBe(""));
    expect(screen.getByRole("status").textContent).not.toMatch(/nothing was saved/i);
    await act(async () => void (await save(result.current)));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });
});
