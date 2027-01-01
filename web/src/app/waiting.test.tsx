// SPDX-License-Identifier: AGPL-3.0-or-later
// What changes while a save of one's own is on its way is read late, and never lost: whatever becomes of the save, and whoever changed it.
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { newMemory, takeChange, takePosition, useApi } from "./data";
import { useSave } from "./saving";

const json = (body: unknown, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
const no = (status: number, code: string) => json({ type: "", title: "", status, code }, status);

/** The record as the server has it, and the number of its last change. */
let stored = { text: "first", number: 7 };
/** How new a read says that it is. Null: it says nothing. */
let asOf: () => string | null = () => `s.${stored.number}`;
const reads: string[] = [];
const saves: { answer: (answer: Response) => void; lose: () => void }[] = [];
let memory: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={memory}>{children}</QueryClientProvider>
);
/** How long a read takes, in milliseconds. */
let takes = 0;

beforeEach(() => {
  vi.useFakeTimers();
  stored = { text: "first", number: 7 };
  asOf = () => `s.${stored.number}`;
  takes = 0;
  reads.length = 0;
  saves.length = 0;
  memory = newMemory();
  takePosition(memory, { Series: "s", EventNum: 7 });
  vi.stubGlobal("fetch", async (address: string, { method = "GET", signal }: RequestInit) => {
    if (method !== "GET")
      return new Promise<Response>((answer, fail) => {
        saves.push({ answer, lose: () => fail(new TypeError("Failed to fetch")) });
      });
    reads.push(address);
    const now = asOf();
    const answer = json({ DateFrom: stored.text }, 200, now ? { "Openpms-As-Of": now } : {});
    if (takes > 0)
      await new Promise((go, stop) => {
        setTimeout(go, takes);
        signal?.addEventListener("abort", () => stop(signal.reason));
      });
    return answer;
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const period = { Query: { DateFrom: "2027-01-12", DateTo: "2027-01-12", OperatoryNums: [1] } };
const screens = [{ name: "getAppointmentPeriod", inputs: period }] as const;
const visit = (AptNum: number) => ({ Path: { AptNum }, Body: { Confirmed: 21 } });
const pass = (milliseconds: number) => act(() => vi.advanceTimersByTimeAsync(milliseconds));

/** The page, which shows the record, and beside it what saves. */
async function open() {
  const page = renderHook(
    () => useApi("getAppointmentPeriod", period, { shown: { Days: ["2027-01-12", "2027-01-12"] } }).data?.data.DateFrom,
    { wrapper },
  );
  const beside = renderHook(() => useSave("confirmAppointment"), { wrapper });
  await pass(10);
  expect(page.result.current).toBe("first");
  const save = (AptNum = 55) => {
    let done: unknown;
    act(() => {
      void beside.result.current.save(visit(AptNum), { screens }).then((saved) => {
        done = saved.ok;
      });
    });
    return () => done;
  };
  return { shown: () => page.result.current, save, leave: beside.unmount };
}
/** Somebody has changed the record: the server has it, and tells it. */
const changed = (text: string, { isTold = true } = {}) => {
  stored = { text, number: stored.number + 1 };
  const event = {
    EventNum: stored.number,
    Type: "appointment.updated",
    Key: 55,
    Days: ["2027-01-12"],
    ServerDateTime: "",
  };
  const tell = () => act(() => takeChange(memory, event));
  if (isTold) tell();
  return tell;
};
const screenOf = (text: string, number: number | null) =>
  json({
    Screen: {
      ...{ Operation: "getAppointmentPeriod", Result: "There", Body: { DateFrom: text } },
      ...(number !== null && { AsOf: `s.${number}` }),
    },
  });

test.each([
  ["is refused", () => saves[0]?.answer(no(422, "not_now"))],
  ["finds another version", () => saves[0]?.answer(no(412, "changed"))],
  ["fails", () => saves[0]?.answer(no(500, "internal"))],
  ["gets no answer", () => saves[0]?.lose()],
] as const)("when the save %s, what waited for it is read all the same, once", async (_, end) => {
  const { shown, save } = await open();
  const done = save();
  changed("by somebody else");
  await pass(600);
  expect(reads).toHaveLength(1);
  end();
  await pass(600);
  expect(done()).toBe(false);
  expect(shown()).toBe("by somebody else");
  expect(reads).toHaveLength(2);
});

test("a save that never comes back holds up a change for five seconds and no longer", async () => {
  const { shown, save } = await open();
  save();
  changed("by somebody else");
  await pass(4_900);
  expect(reads).toHaveLength(1);
  await pass(200);
  expect(shown()).toBe("by somebody else");
  // The next one as well.
  changed("again");
  await pass(5_100);
  expect(shown()).toBe("again");
});

test("with two saves at once the read waits for both, and runs when one of them failed", async () => {
  const { shown, save } = await open();
  save(55);
  save(56);
  changed("by somebody else");
  saves[0]?.answer(no(422, "not_now"));
  await pass(1_000);
  expect(reads).toHaveLength(1);
  saves[1]?.lose();
  await pass(300);
  expect(shown()).toBe("by somebody else");
  expect(reads).toHaveLength(2);
});

test("when who saves is gone meanwhile, the pages that stay are read all the same", async () => {
  const { shown, save, leave } = await open();
  save();
  changed("by somebody else");
  leave();
  saves[0]?.answer(no(422, "not_now"));
  await pass(300);
  expect(shown()).toBe("by somebody else");
});

test("somebody else's change of the same record is in the save's answer, and isn't read once more", async () => {
  const { shown, save } = await open();
  save();
  changed("by somebody else");
  changed("by both");
  saves[0]?.answer(screenOf("by both", 9));
  await pass(1_000);
  expect(shown()).toBe("by both");
  expect(reads).toHaveLength(1);
});

test.each([
  ["before the answer", 0],
  ["after it", 50],
])("a save's answer that is older than somebody else's change doesn't hide it, told %s", async (_, wait) => {
  const { shown, save } = await open();
  save();
  changed("by me");
  const tell = changed("then by somebody else", { isTold: false });
  if (wait === 0) tell();
  saves[0]?.answer(screenOf("by me", 8));
  await pass(wait);
  if (wait > 0) {
    expect(shown()).toBe("by me");
    tell();
  }
  await pass(1_000);
  expect(shown()).toBe("then by somebody else");
  expect(reads).toHaveLength(2);
});

test("an answer that doesn't say how new it is proves nothing: what was told is read", async () => {
  const { shown, save } = await open();
  save();
  changed("by somebody else");
  saves[0]?.answer(screenOf("by me", null));
  await pass(1_000);
  expect(shown()).toBe("by somebody else");
});

test("a save that took long doesn't bring back what was before", async () => {
  const { shown, save } = await open();
  save();
  await pass(1_000);
  changed("by somebody else");
  // Read without waiting any longer, and by now nobody remembers the change.
  await pass(20_000);
  expect(shown()).toBe("by somebody else");
  saves[0]?.answer(screenOf("by me, before it", 7));
  await pass(1_000);
  expect(shown()).toBe("by somebody else");
});

test("a change that is told while a read is on its way is read once more, if that one doesn't have it", async () => {
  const { shown } = await open();
  takes = 1_000;
  changed("second");
  await pass(300);
  expect(reads).toHaveLength(2);
  // That read was asked before this, and answers without it.
  changed("third");
  await pass(1_000);
  expect(shown()).toBe("second");
  await pass(2_000);
  expect(shown()).toBe("third");
  expect(reads).toHaveLength(3);
});

test("the same when that read doesn't say how new it is", async () => {
  const { shown } = await open();
  takes = 1_000;
  changed("second");
  asOf = () => null;
  await pass(300);
  changed("third");
  await pass(1_000);
  expect(shown()).toBe("second");
  await pass(2_000);
  expect(shown()).toBe("third");
  expect(reads).toHaveLength(3);
});

test("what one wanted to delete and couldn't is read, when somebody else has changed it meanwhile", async () => {
  const { shown } = await open();
  const { result } = renderHook(() => useSave("deleteTreatPlan"), { wrapper });
  act(() => void result.current.save({ Path: { TreatPlanNum: 4 } }, { etag: '"1"', deletes: screens }));
  changed("by somebody else");
  // Longer than a change waits for a save.
  await pass(6_000);
  expect(reads).toHaveLength(1);
  saves[0]?.answer(no(412, "changed"));
  await pass(300);
  expect(shown()).toBe("by somebody else");
});

test("a hidden tab reads nothing, and what it missed is read when somebody looks at it", async () => {
  const { shown, save } = await open();
  const look = (isHidden: boolean) => {
    vi.spyOn(document, "hidden", "get").mockReturnValue(isHidden);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue(isHidden ? "hidden" : "visible");
    act(() => void window.dispatchEvent(new Event("visibilitychange")));
  };
  save();
  look(true);
  changed("by me");
  changed("then by somebody else");
  // It is older than the second change, and counts as fresh all the same.
  saves[0]?.answer(screenOf("by me", 8));
  await pass(2_000);
  expect(reads).toHaveLength(1);
  look(false);
  await pass(300);
  expect(shown()).toBe("then by somebody else");
  vi.restoreAllMocks();
});
