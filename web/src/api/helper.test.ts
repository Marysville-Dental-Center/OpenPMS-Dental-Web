// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "./client";
import { openSeries, order } from "./helper";

class Source {
  static all: Source[] = [];
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  isClosed = false;
  hear: (event: { data: string }) => void = () => {};
  constructor(readonly address: string) {
    Source.all.push(this);
  }
  addEventListener(_: string, hear: Source["hear"]) {
    this.hear = hear;
  }
  close() {
    this.isClosed = true;
  }
  say(line: object) {
    this.hear({ data: JSON.stringify(line) });
  }
}
const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Fran Dummy" },
  EndsAt: "2099-01-12T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "ROOM-2", IsShared: false, HasHelper: true },
  Version: "0",
};
let told: string[];
let beside: () => Response | Promise<Response>;
const asked: string[] = [];
const stream = {
  opened: () => told.push("opened"),
  broken: () => told.push("broken"),
  gone: () => told.push("gone"),
  line: (line: { Is: string }) => told.push(line.Is),
};
const sources = () => Source.all;
const last = () => sources().at(-1) as Source;

beforeEach(() => {
  vi.useFakeTimers();
  Source.all = [];
  told = [];
  asked.length = 0;
  beside = () => Response.json({ Helper: null, Series: "one" });
  vi.stubGlobal("EventSource", Source);
  vi.stubGlobal("fetch", async (address: string, { method }: RequestInit) => {
    asked.push(`${method} ${address}`);
    return beside();
  });
  setSession(session);
});
afterEach(() => {
  setSession(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("it names the session, and hears each line", () => {
  const close = openSeries("one", stream);
  expect(last().address).toBe("/app/helper/series/one/events?Session=s1");
  last().onopen?.();
  last().say({ Is: "Over" });
  close();
  expect(told).toEqual(["opened", "Over"]);
  expect(last().isClosed).toBe(true);
});

test("after a break it asks whether the series is still there, and opens anew", async () => {
  const close = openSeries("one", stream);
  last().onopen?.();
  last().onerror?.();
  // The browser doesn't try by itself beside this.
  expect(last().isClosed).toBe(true);
  expect(told).toEqual(["opened", "broken"]);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(asked).toEqual(["GET /app/helper"]);
  expect(sources()).toHaveLength(2);
  close();
});

test("a series that isn't there any more: it says so, and never tries again", async () => {
  beside = () => Response.json({ Helper: null, Series: null });
  openSeries("one", stream);
  last().onerror?.();
  await vi.advanceTimersByTimeAsync(120_000);
  expect(told).toEqual(["broken", "gone"]);
  expect(asked).toHaveLength(1);
  expect(sources()).toHaveLength(1);
});

test("the end of the session ends it too, also between two tries", async () => {
  beside = () => Response.json({ type: "", title: "", status: 401, code: "session_ended" }, { status: 401 });
  openSeries("one", stream);
  last().onerror?.();
  await vi.advanceTimersByTimeAsync(120_000);
  expect(asked).toHaveLength(1);
  expect(sources()).toHaveLength(1);

  setSession(session);
  openSeries("one", stream);
  setSession(null);
  expect(last().isClosed).toBe(true);
  last().onerror?.();
  await vi.advanceTimersByTimeAsync(120_000);
  expect(asked).toHaveLength(1);
});

test("the web server away: again and again, more and more slowly", async () => {
  beside = () => Promise.reject(new TypeError("Failed to fetch"));
  const close = openSeries("one", stream);
  last().onerror?.();
  await vi.advanceTimersByTimeAsync(31_000);
  expect(asked).toHaveLength(5);
  expect(told).toEqual(["broken"]);
  close();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(asked).toHaveLength(5);
});

test("silence is a break, once the web server has shown that it says when it is there", async () => {
  const close = openSeries("one", stream);
  last().onopen?.();
  last().say({ Is: "Over" });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(told).toEqual(["opened", "Over"]);
  last().say({ Is: "Alive" });
  await vi.advanceTimersByTimeAsync(14_000);
  last().say({ Is: "Over" });
  await vi.advanceTimersByTimeAsync(14_000);
  expect(told).not.toContain("broken");
  await vi.advanceTimersByTimeAsync(2_000);
  expect(told).toEqual(["opened", "Over", "Over", "broken"]);
  close();
});

test("a connection that never comes about is none", async () => {
  const close = openSeries("one", stream);
  await vi.advanceTimersByTimeAsync(15_000);
  expect(told).toEqual(["broken"]);
  close();
});

test("an order is sent once, and no more when its answer is lost", async () => {
  beside = () => Promise.reject(new TypeError("Failed to fetch"));
  await expect(order("one", { does: "stop" })).rejects.toThrow();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(asked).toEqual(["POST /app/helper/series/one/stop"]);
});

test("the end of the session is the end of the series: the page is told so, and nothing is asked", async () => {
  openSeries("one", stream);
  last().onopen?.();
  last().say({ Is: "State" });
  setSession(null);
  expect(told).toEqual(["opened", "State", "gone"]);
  // The same person signs in again, and the page is still there.
  setSession({ ...session, SessionId: "s2" });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(told).toEqual(["opened", "State", "gone"]);
  expect([asked, sources().length]).toEqual([[], 1]);
});
