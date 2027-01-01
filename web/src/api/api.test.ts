// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, expect, test, vi } from "vitest";
import {
  ApiError,
  addressOf,
  api,
  ask,
  currentSession,
  giveBack,
  readPicture,
  type Session,
  setSession,
  signInWithWindows,
} from "./client";
import { makesOld, openLive } from "./live";

const SESSION: Session = {
  SessionId: "s1",
  CsrfToken: "c1",
  User: { UserNum: 3, UserName: "Fran Dummy" },
  EndsAt: "2026-12-31T22:10:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0.0.0",
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setSession(null);
});

function answers(answer: Response) {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(answer);
  vi.stubGlobal("fetch", fetch);
  return () => {
    const [address, request] = fetch.mock.calls[0] as [string, RequestInit];
    return {
      address,
      method: request.method,
      headers: Object.fromEntries(
        [...(request.headers as Headers)].map(([name, value]) => [name.toLowerCase(), value]),
      ),
      body: request.body,
    };
  };
}

test("numbers and filters stand in the address as the API wants them", () => {
  const Query = { DateFrom: "2026-12-31", DateTo: "2026-12-31", OperatoryNums: [1, 2] };
  expect(addressOf("getAppointmentPeriod", { Query })).toBe(
    "/api/v1/appointments/Period?DateFrom=2026-12-31&DateTo=2026-12-31&OperatoryNums=1,2",
  );
  expect(addressOf("arriveAppointment", { Path: { AptNum: 7 } } as never)).toBe("/api/v1/appointments/7/Arrive");
  expect(() => addressOf("arriveAppointment")).toThrow("AptNum");
});

test("a save carries the session, its secret and its key", async () => {
  setSession(SESSION);
  const sent = answers(Response.json({ AptNum: 7 }, { headers: { ETag: '"2"' } }));
  const answer = await ask(
    "confirmAppointment",
    { Path: { AptNum: 7 }, Body: { Confirmed: 21 } },
    { idempotencyKey: "k1" },
  );
  expect(answer.etag).toBe('"2"');
  const { method, headers, body } = sent();
  expect([method, body]).toEqual(["POST", '{"Confirmed":21}']);
  expect(headers).toMatchObject({ "openpms-session": "s1", "openpms-csrf": "c1", "idempotency-key": "k1" });
});

test("a read carries no secret", async () => {
  setSession(SESSION);
  const sent = answers(Response.json({}));
  await api("getAuthMe");
  expect(sent().headers).not.toHaveProperty("openpms-csrf");
});

test("the sign-in by ticket shows that our own page asks, and names the chosen user", async () => {
  setSession(null);
  const sent = answers(Response.json(SESSION));
  await signInWithWindows(6);
  expect(sent().address).toBe("/app/signin/windows?UserNum=6");
  expect(sent().headers).toMatchObject({ "openpms-csrf": "signin" });
});

test("a closing window gives back what it holds, and nobody waits for the answer", () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockRejectedValue(new TypeError("gone"));
  vi.stubGlobal("fetch", fetch);
  const free = { Path: { PatNum: 912 }, Body: { Holder: "Free" } } as const;
  // Nobody is signed in, or a patient has the page: the server would refuse it.
  giveBack("setOrthoChartLock", free);
  setSession({ ...SESSION, InHand: true });
  giveBack("setOrthoChartLock", free);
  expect(fetch).not.toHaveBeenCalled();

  setSession(SESSION);
  expect(giveBack("setOrthoChartLock", free)).toBeUndefined();
  const [address, request] = fetch.mock.calls[0] as [string, RequestInit];
  expect(address).toBe("/api/v1/patientnotes/912/SetOrthoLock");
  expect(request).toMatchObject({ method: "POST", keepalive: true, body: '{"Holder":"Free"}' });
  expect((request.headers as Headers).get("Openpms-Csrf")).toBe("c1");
  expect((request.headers as Headers).get("Idempotency-Key")).toBeTruthy();
});

test("no other request outlives its page", async () => {
  setSession(SESSION);
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({}));
  vi.stubGlobal("fetch", fetch);
  await ask("setOrthoChartLock", { Path: { PatNum: 912 }, Body: { Holder: "Free" } });
  expect(fetch.mock.calls[0]?.[1]?.keepalive).toBeUndefined();
});

test("an error has its code, and the end of the session is known everywhere", async () => {
  setSession(SESSION);
  const problem = { type: "about:blank", title: "Ended", status: 401, code: "session_ended", EndedReason: "Idle" };
  answers(Response.json(problem, { status: 401, headers: { "Openpms-Request": "r9" } }));
  const error = await api("getAuthMe").catch((e) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect([error.code, error.request, error.problem.EndedReason]).toEqual(["session_ended", "r9", "Idle"]);
  expect(currentSession()).toBeNull();
});

test("an answer that is no problem of ours is still an error", async () => {
  answers(new Response("<html>", { status: 502 }));
  expect(await api("getAuthMe").catch((e) => [e.status, e.code])).toEqual([502, "no_problem"]);
});

test("only what the web server itself wants to be sent again is sent again", async () => {
  vi.useFakeTimers();
  setSession(SESSION);
  const refused = (status: number, code: string, after?: string) =>
    Response.json(
      { type: "about:blank", title: "", status, code },
      { status, headers: after ? { "Retry-After": after } : {} },
    );
  const fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal("fetch", fetch);

  fetch.mockResolvedValueOnce(refused(503, "busy", "2")).mockResolvedValueOnce(new Response("OPX1"));
  const picture = readPicture(7, { SheetNum: 4 });
  await vi.advanceTimersByTimeAsync(1900);
  expect(fetch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(200);
  expect(new TextDecoder().decode((await picture).data)).toBe("OPX1");
  expect(fetch.mock.calls[1]?.[0]).toBe("/app/images/7/Full?SheetNum=4");

  const size = { "Content-Type": "image/jpeg", "Openpms-Image-Width": "6000", "Openpms-Image-Height": "4000" };
  fetch.mockResolvedValueOnce(new Response("JPEG", { headers: { ...size, ETag: '"c~4096"' } }));
  const color = await readPicture(7, { Colors: 4096 });
  expect(fetch.mock.lastCall?.[0]).toBe("/app/images/7/Full?Colors=4096");
  expect(color).toMatchObject({ type: "image/jpeg", width: 6000, height: 4000, etag: '"c~4096"', notModified: false });

  fetch.mockReset().mockImplementation(async () => refused(503, "send_again", "1"));
  const file = expect(api("uploadDocumentFile", { Body: new FormData() })).rejects.toMatchObject({
    code: "send_again",
  });
  await vi.advanceTimersByTimeAsync(10_000);
  await file;
  expect(fetch).toHaveBeenCalledTimes(2);

  // A save is never repeated here, whoever says what.
  for (const [status, code] of [
    [502, "save_in_doubt"],
    [503, "busy"],
    [503, "send_again"],
  ] as const) {
    fetch.mockReset().mockImplementation(async () => refused(status, code, "30"));
    const save = api("arriveAppointment", { Path: { AptNum: 7 }, Body: {} });
    await expect(save).rejects.toMatchObject({ code, after: 30 });
    expect(fetch).toHaveBeenCalledTimes(1);
  }
});

test("nothing is sent again in the name of somebody else", async () => {
  vi.useFakeTimers();
  setSession(SESSION);
  const problem = { type: "about:blank", title: "", status: 503, code: "send_again" };
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockImplementation(async () => Response.json(problem, { status: 503, headers: { "Retry-After": "1" } }));
  vi.stubGlobal("fetch", fetch);
  const file = expect(api("uploadDocumentFile", { Body: new FormData() })).rejects.toMatchObject({
    code: "send_again",
  });
  await vi.advanceTimersByTimeAsync(500);
  setSession({ ...SESSION, SessionId: "s2", User: { UserNum: 4, UserName: "Anna" } });
  await vi.advanceTimersByTimeAsync(10_000);
  await file;
  expect(fetch).toHaveBeenCalledTimes(1);
});

test("an event makes old what it touches, and in doubt everything", () => {
  const event = { EventNum: 1, Type: "appointment.updated", ServerDateTime: "2026-12-31T09:00:00-08:00" };
  const day = (d: string): [string, string] => [d, d];
  const other = { Days: day("2027-01-04"), PatNums: [5] };
  expect(
    makesOld(
      "getAppointmentPeriod",
      { ...event, Days: ["2026-12-31"], PatNum: 9 },
      { Days: day("2026-12-31"), PatNums: [5] },
    ),
  ).toBe(true);
  expect(makesOld("getAppointmentPeriod", { ...event, Days: ["2026-12-31"], PatNum: 9 }, other)).toBe(false);
  expect(makesOld("getAppointmentPeriod", event, other)).toBe(true);
  expect(makesOld("getAppointmentPeriod", { ...event, Type: "wikipage.updated" })).toBe(false);
});

class Stream extends EventTarget {
  static all: Stream[] = [];
  closed = false;
  constructor(readonly url: string) {
    super();
    Stream.all.push(this);
  }
  close() {
    this.closed = true;
  }
  say(type: string, data: unknown, lastEventId = "") {
    this.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(data), lastEventId }));
  }
}

test("the stream ends when a patient gets the session, and isn't opened again", () => {
  vi.useFakeTimers();
  vi.stubGlobal("EventSource", Stream);
  Stream.all = [];
  setSession(SESSION);
  const session = vi.fn();
  openLive({ session });
  Stream.all[0]?.say("session", { Is: "InHand" });
  expect(session).not.toHaveBeenCalled();
  expect(currentSession()).toEqual({ ...SESSION, InHand: true });
  openLive({});
  vi.advanceTimersByTime(60_000);
  expect(Stream.all.map((one) => one.closed)).toEqual([true]);
});

test("a stream that falls silent is opened again where it stopped", () => {
  vi.useFakeTimers();
  vi.stubGlobal("EventSource", Stream);
  Stream.all = [];
  setSession(SESSION);
  const change = vi.fn();
  const connected = vi.fn();
  const close = openLive({ change, connected });
  Stream.all[0]?.say("change", { EventNum: 12 }, "12");
  expect(change).toHaveBeenCalledWith({ EventNum: 12 });
  vi.advanceTimersByTime(15_000);
  expect(connected).toHaveBeenLastCalledWith(false);
  expect(Stream.all.map((s) => [s.url, s.closed])).toEqual([
    ["/app/events?Session=s1", true],
    ["/app/events?Session=s1&After=12", false],
  ]);
  close();
  expect(Stream.all[1]?.closed).toBe(true);
});

test("who asks before the tables of the operations are there waits for them, and the address is right", async () => {
  vi.resetModules();
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (address: string) => {
    asked.push(address);
    return new Response(JSON.stringify({ Items: [] }), { headers: { "Content-Type": "application/json" } });
  });
  const { ask: first } = await import("./client");
  const { tables } = await import("./tables");
  expect(tables()).toBeUndefined();
  await first("listSchedulingReleases", { Query: { PlannedAptNum: 5 } });
  expect(asked.at(-1)).toContain("/api/v1/scheduling/releases?PlannedAptNum=5");
  expect(tables()).toBeDefined();
});
