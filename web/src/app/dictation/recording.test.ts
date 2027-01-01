// SPDX-License-Identifier: AGPL-3.0-or-later
// A recording from the microphone to the server, and every way in which nothing of it is kept.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError, setSession, signOut } from "../../api/client";
import { type Aim, Recording } from "./recording";
import type { Server, SpeechRecording } from "./sending";
import { lengthText, pieceSeconds, rate, toWhole } from "./sound";

const session = {
  ...{ SessionId: "s1", CsrfToken: "c", User: { UserNum: 1, UserName: "Fran Dummy" }, EndsAt: "", IdleMinutes: 20 },
  ...{ Workstation: { Name: "", IsShared: false, HasHelper: false }, Version: "0" },
};
const aim: Aim = {
  ending: { Kind: "Note", PatNum: 912, Place: { Window: "FormProcGroup", Field: "Note", Keys: { ProcNum: 7 } } },
  where: "Group note",
  patient: "Demo, Ines",
};
const visit: Aim = {
  ending: { Kind: "Ambient", PatNum: 912, AptNum: 800, Place: { Window: "Visit" } },
  ...{ where: "Recorded visit", patient: "Demo, Ines" },
  visit: { agreeSeconds: 120, maxSeconds: 3600, resumeLine: "We're recording again." },
};
const begun = (more: Partial<SpeechRecording> = {}): SpeechRecording => ({
  ...{ RecordingNum: 5, Kind: "Note", PatNum: 912, AptNum: null, MaxSeconds: 1800, MaxPieceBytes: 400_000 },
  ...{ NextPiece: 0, Seconds: 0, DateTimeBegun: "", DateTimeExpires: new Date(Date.now() + 7_200_000).toISOString() },
  ...more,
});
const fault = (status: number, code: string) => new ApiError({ type: "", title: "No", status, code }, null);

let sound: (samples: Float32Array) => void;
let lose: () => void;
let isOn = false;
const listen = vi.fn(async (onSound: typeof sound, onLost: () => void) => {
  sound = onSound;
  lose = onLost;
  isOn = true;
  return {
    stop: () => {
      isOn = false;
    },
  };
});
const server = {
  begin: vi.fn<Server["begin"]>(),
  sendPiece: vi.fn<Server["sendPiece"]>(),
  finish: vi.fn<Server["finish"]>(),
  discard: vi.fn<Server["discard"]>(),
  unfinished: vi.fn<Server["unfinished"]>(),
};
let recording: Recording;
let hide: () => void;
const asked: string[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  setSession(session);
  listen.mockClear();
  for (const one of Object.values(server)) one.mockReset();
  server.begin.mockResolvedValue(begun());
  server.sendPiece.mockImplementation(async (_, at) => begun({ NextPiece: at + 1 }));
  server.finish.mockResolvedValue({ JobNum: 77 } as never);
  server.discard.mockResolvedValue(undefined);
  recording = new Recording({ listen, server });
  hide = recording.showSign();
  asked.length = 0;
  vi.stubGlobal("fetch", async (address: string) => {
    asked.push(address);
    return new Response(null, { status: 204 });
  });
});
afterEach(() => {
  recording.cancel();
  setSession(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Object.defineProperty(document, "hidden", { value: false, configurable: true });
});
/** So many seconds of somebody who speaks, or of nobody. */
const speak = async (seconds: number, loud = 0.2) => {
  for (let at = 0; at < seconds; at++) {
    sound(new Float32Array(rate).fill(loud));
    await vi.advanceTimersByTimeAsync(1000);
  }
};
const kept = () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]);

test("pieces of ten seconds go out while one speaks, the rest at the end, and it becomes a job", async () => {
  await recording.start(aim);
  expect(server.begin).toHaveBeenCalledWith({ Kind: "Note", PatNum: 912 }, expect.any(String));
  await speak(23);
  expect(recording.now()).toMatchObject({ phase: "on", seconds: 23, isSilent: false });
  expect(server.sendPiece.mock.calls.map(([number, at, piece]) => [number, at, piece.length])).toEqual([
    [5, 0, rate * pieceSeconds],
    [5, 1, rate * pieceSeconds],
  ]);
  await recording.stop();
  expect(isOn).toBe(false);
  expect(server.sendPiece.mock.calls[2]?.[2]).toHaveLength(3 * rate);
  expect(server.finish).toHaveBeenCalledWith(5, 3, aim.ending, expect.any(String));
  expect(recording.now()).toMatchObject({ phase: "sent", JobNum: 77 });
  expect(server.discard).not.toHaveBeenCalled();
  expect(kept()).toBe("[{},{}]");
  expect(JSON.stringify(server.begin.mock.calls)).not.toContain("Ines");
});

test("the server is asked before the microphone; when it says no, nobody is listened to", async () => {
  server.begin.mockRejectedValue(fault(403, "permission_denied"));
  await recording.start(aim);
  expect(listen).not.toHaveBeenCalled();
  expect(recording.now().phase).toBe("over");
  listen.mockRejectedValueOnce(new DOMException("", "NotAllowedError"));
  server.begin.mockResolvedValue(begun({ RecordingNum: 6 }));
  await recording.start(aim);
  expect(recording.now().says).toContain("Allow it at the lock");
  expect(server.discard).toHaveBeenCalledWith(6, false);
});

test("a pause lets go of the microphone, and what was said stays", async () => {
  await recording.start(aim);
  await speak(4);
  recording.pause();
  expect(isOn).toBe(false);
  sound(new Float32Array(rate).fill(1));
  await vi.advanceTimersByTimeAsync(5000);
  expect(recording.now()).toMatchObject({ phase: "paused", pause: "person", seconds: 4 });
  await recording.resume();
  expect(isOn).toBe(true);
  await speak(2);
  await recording.stop();
  // What was said before the pause isn't kept here through it.
  expect(server.sendPiece.mock.calls.map(([, , piece]) => piece.length / rate)).toEqual([4, 2]);
});

test("Cancel, the end of the session and leaving the page: nothing is kept, here or there", async () => {
  await recording.start(aim);
  await speak(12);
  recording.cancel();
  expect(isOn).toBe(false);
  expect(recording.now().phase).toBe("off");
  expect(server.discard).toHaveBeenLastCalledWith(5, false);

  await recording.start(aim);
  setSession(null);
  expect(isOn).toBe(false);
  expect(recording.now()).toMatchObject({ phase: "over", says: expect.stringContaining("session ended") });

  setSession(session);
  await recording.start(aim);
  setSession({ ...session, InHand: true });
  expect(recording.now().phase).toBe("over");

  setSession(session);
  await recording.start(aim);
  const leaving = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(leaving);
  expect(leaving.defaultPrevented).toBe(true);
  window.dispatchEvent(new Event("pagehide"));
  expect(isOn).toBe(false);
  expect(server.discard).toHaveBeenLastCalledWith(5, true);
  const after = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(after);
  expect(after.defaultPrevented).toBe(false);
  expect(server.finish).not.toHaveBeenCalled();
});

test("it listens only while its sign can be seen", async () => {
  await recording.start(aim);
  await speak(2);
  hide();
  await speak(3);
  expect(recording.now()).toMatchObject({ phase: "paused", pause: "unseen" });
  expect(isOn).toBe(false);
  hide = recording.showSign();
  await recording.resume();
  Object.defineProperty(document, "hidden", { value: true, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
  expect(recording.now()).toMatchObject({ phase: "paused", pause: "unseen" });
});

test("a broken line is waited for, and nothing is lost; for too long, and it is thrown away", async () => {
  await recording.start(aim);
  server.sendPiece.mockRejectedValue(new TypeError("no line"));
  await speak(15);
  expect(recording.now()).toMatchObject({ phase: "on", isOffline: true });
  server.sendPiece.mockImplementation(async (_, at) => begun({ NextPiece: at + 1 }));
  await speak(5);
  expect(recording.now().isOffline).toBe(false);
  const numbers = server.sendPiece.mock.calls.map(([, at]) => at);
  expect(numbers.filter((one) => one === 0).length).toBeGreaterThan(1);
  expect(numbers.at(-1)).toBe(1);
  server.sendPiece.mockRejectedValue(new TypeError("no line"));
  await speak(10);
  await vi.advanceTimersByTimeAsync(5 * 60_000 + 1000);
  expect(recording.now()).toMatchObject({ phase: "over", says: expect.stringContaining("could not be reached") });
  expect(isOn).toBe(false);
});

test("it goes on from the piece that the server names, and sends nothing larger than it takes", async () => {
  server.begin.mockResolvedValue(begun({ MaxPieceBytes: 4 * rate }));
  await recording.start(aim);
  server.sendPiece.mockRejectedValue(new TypeError("no line"));
  await speak(6);
  expect(server.sendPiece.mock.calls[0]?.[2]).toHaveLength(2 * rate);
  // The first two had arrived after all; only the answers were lost.
  server.sendPiece.mockReset();
  server.sendPiece.mockImplementation(async (_, at) => begun({ NextPiece: Math.max(2, at + 1) }));
  await vi.advanceTimersByTimeAsync(4000);
  expect(server.sendPiece.mock.calls.map(([, at]) => at)).toEqual([0, 2]);
  await recording.stop();
  expect(server.finish.mock.calls[0]?.[1]).toBe(3);
});

test("too long for the server: what came before is sent, and other bytes under one number are no recording", async () => {
  await recording.start(aim);
  await speak(10);
  server.sendPiece.mockRejectedValue(fault(422, "too_long"));
  await speak(11);
  expect(server.finish.mock.calls[0]?.[1]).toBe(1);
  expect(recording.now()).toMatchObject({ phase: "sent", says: expect.stringContaining("as long as it may be") });
  recording.clear();
  await recording.start(aim);
  server.sendPiece.mockRejectedValue(fault(409, "piece_differs"));
  await speak(11);
  expect(recording.now()).toMatchObject({ phase: "over", says: expect.stringContaining("not the same") });
});

test("while it runs or is paused nobody is signed out; a pause is asked about and ends", async () => {
  await recording.start(aim);
  await speak(125, 0);
  expect(asked).toEqual(["/app/active", "/app/active"]);
  recording.pause();
  await vi.advanceTimersByTimeAsync(8 * 60_000);
  expect(recording.now()).toMatchObject({ phase: "paused", isLong: false });
  await vi.advanceTimersByTimeAsync(61_000);
  expect(recording.now().isLong).toBe(true);
  recording.stay();
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  expect(recording.now()).toMatchObject({ phase: "paused", isLong: false });
  await vi.advanceTimersByTimeAsync(5 * 60_000 + 1000);
  expect(recording.now()).toMatchObject({ phase: "sent", says: expect.stringContaining("paused for 10 minutes") });
  const count = asked.length;
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  expect(asked.length).toBe(count);
});

test("when nobody knows whether the end arrived, only a press sends it again, with the same key", async () => {
  await recording.start(aim);
  await speak(3);
  server.finish.mockRejectedValueOnce(new TypeError("no answer"));
  await recording.stop();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(recording.now()).toMatchObject({ phase: "ending", canRetry: true });
  expect(server.finish).toHaveBeenCalledTimes(1);
  await recording.retry();
  expect(recording.now().phase).toBe("sent");
  expect(server.finish.mock.calls[1]).toEqual(server.finish.mock.calls[0]);
});

test("while the end is still being taken in nobody knows, and a later no for one try alone throws nothing away", async () => {
  await recording.start(aim);
  await speak(4);
  server.finish.mockRejectedValueOnce(fault(409, "idempotency_in_progress"));
  await recording.stop();
  expect(recording.now()).toMatchObject({ phase: "ending", canRetry: true });
  server.finish.mockRejectedValueOnce(fault(403, "not_granted"));
  await recording.retry();
  expect(recording.now()).toMatchObject({ phase: "ending", canRetry: true });
  expect(server.discard).not.toHaveBeenCalled();
  await recording.retry();
  expect(recording.now()).toMatchObject({ phase: "sent", JobNum: 77 });
  const [first, ...others] = server.finish.mock.calls;
  expect(others).toEqual([first, first]);
});

test("at its longest it is stopped and sent; a lost microphone keeps what was said", async () => {
  server.begin.mockResolvedValue(begun({ MaxSeconds: 20 }));
  await recording.start(aim);
  await speak(21);
  expect(recording.now()).toMatchObject({ phase: "sent", says: expect.stringContaining("stopped and sent") });
  recording.clear();
  await recording.start(aim);
  await speak(2);
  lose();
  expect(recording.now()).toMatchObject({ phase: "paused", pause: "lost" });
  await recording.stop();
  expect(recording.now().phase).toBe("sent");
});

test("nobody heard for five seconds is said", async () => {
  await recording.start(aim);
  await speak(6, 0);
  expect(recording.now().isSilent).toBe(true);
  await speak(1);
  expect(recording.now().isSilent).toBe(false);
});

test("a visit: not one piece and no word goes out before everybody agreed", async () => {
  await recording.start(visit);
  await speak(25);
  expect(server.begin).not.toHaveBeenCalled();
  expect(server.sendPiece).not.toHaveBeenCalled();
  await recording.answer(true);
  await vi.advanceTimersByTimeAsync(1000);
  expect(server.begin).toHaveBeenCalledWith(
    { Kind: "Ambient", PatNum: 912, AptNum: 800, EveryoneAgreed: true },
    expect.any(String),
  );
  // With the announcement, which was said before.
  expect(server.sendPiece).toHaveBeenCalledTimes(2);
  await recording.stop();
  expect(recording.now().phase).toBe("sent");
});

test.each([
  ["a no", async () => recording.answer(false)],
  ["no answer in time", async () => vi.advanceTimersByTimeAsync(121_000)],
  ["Stop", async () => recording.stop()],
  ["a hidden page", async () => recording.pause("unseen")],
])("a visit ends before the answer with %s: it is gone, and the server never heard of it", async (_, end) => {
  await recording.start(visit);
  await speak(12);
  await end();
  expect(recording.now().phase).toBe("over");
  expect(isOn).toBe(false);
  for (const one of Object.values(server)) expect(one).not.toHaveBeenCalled();
});

// ---- Interrupted, where the server keeps it ------------------------------------------------------------------------------------------------

const again = { ...session, SessionId: "s2" };
const holdsSound = (held: unknown): boolean =>
  held instanceof Int16Array ||
  (typeof held === "object" && held !== null && Object.values(held).some((one) => holdsSound(one)));
const pieces = () => server.sendPiece.mock.calls.map(([number, at, piece]) => [number, at, piece.length / rate]);

test("locked: the piece that is no full one yet goes out before the session ends, and nothing of it stays; then it goes on", async () => {
  recording.keeps(true);
  await recording.start(aim);
  await speak(23);
  const order: string[] = [];
  server.sendPiece.mockImplementation(async (_, at) => {
    order.push(`piece ${at}`);
    return begun({ NextPiece: at + 1 });
  });
  vi.stubGlobal("fetch", async (address: string) => {
    order.push(address);
    return new Response(null, { status: 204 });
  });
  const over = signOut();
  expect(isOn).toBe(false);
  // Nothing that the cover could show.
  expect(recording.now()).toMatchObject({ phase: "kept", says: null });
  await over;
  expect(order).toEqual(["piece 2", "/app/signout"]);
  expect(recording.held()).toEqual([]);
  expect(server.discard).not.toHaveBeenCalled();
  setSession(again);
  expect(recording.held()).toMatchObject([{ RecordingNum: 5, seconds: 23, aim }]);
  expect(holdsSound(recording.held())).toBe(false);
  server.begin.mockResolvedValue(begun({ NextPiece: 3, Seconds: 23 }));
  await recording.goOn(5, aim);
  expect(server.begin).toHaveBeenLastCalledWith({ Kind: "Note", PatNum: 912, RecordingNum: 5 }, expect.any(String));
  expect(recording.now()).toMatchObject({ phase: "on", seconds: 23 });
  await speak(9);
  await recording.stop();
  expect(pieces()).toEqual([
    [5, 0, 10],
    [5, 1, 10],
    [5, 2, 3],
    [5, 3, 9],
  ]);
  expect(recording.now()).toMatchObject({ phase: "sent", JobNum: 77, seconds: 32 });
  expect(recording.missingIn(77)).toEqual([]);
  expect(recording.held()).toEqual([]);
  expect(kept()).toBe("[{},{}]");
});

test("what the server doesn't take within three seconds is let go of, and its place is marked", async () => {
  recording.keeps(true);
  await recording.start(aim);
  await speak(13);
  server.sendPiece.mockImplementation(() => new Promise(() => {}));
  let isOut = false;
  void signOut().then(() => {
    isOut = true;
  });
  await vi.advanceTimersByTimeAsync(2500);
  expect(isOut).toBe(false);
  await vi.advanceTimersByTimeAsync(600);
  expect(isOut).toBe(true);
  setSession(again);
  expect(holdsSound(recording.held())).toBe(false);
  server.sendPiece.mockReset();
  server.sendPiece.mockImplementation(async (_, at) => begun({ NextPiece: at + 1 }));
  server.begin.mockResolvedValue(begun({ NextPiece: 1, Seconds: 10 }));
  await recording.goOn(5, aim);
  await speak(2);
  await recording.stop();
  expect(pieces()).toEqual([[5, 1, 2]]);
  expect(recording.missingIn(77)).toEqual([10]);
});

test("loaded anew: it goes on where the server has the last piece, and the place is known where something may be missing", async () => {
  recording.keeps(true);
  server.begin.mockResolvedValue(begun({ NextPiece: 2, Seconds: 20 }));
  await recording.goOn(5, { ...aim, after: "It waits." });
  await speak(12);
  await recording.stop();
  expect(pieces()).toEqual([
    [5, 2, 10],
    [5, 3, 2],
  ]);
  expect(recording.now()).toMatchObject({ phase: "sent", says: "It waits.", seconds: 32 });
  expect(recording.missingIn(77)).toEqual([20]);
});

test("the page goes away: what the server has stays there", async () => {
  recording.keeps(true);
  await recording.start(aim);
  await speak(12);
  // While the browser asks whether to leave, what was said last is on its way.
  window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
  await vi.advanceTimersByTimeAsync(0);
  expect(pieces().at(-1)).toEqual([5, 1, 2]);
  await speak(4);
  window.dispatchEvent(new Event("pagehide"));
  expect(isOn).toBe(false);
  expect(server.discard).not.toHaveBeenCalled();
  // And of the rest as much as a browser takes along.
  const [, at, piece, how] = server.sendPiece.mock.calls.at(-1) ?? [];
  expect([at, piece?.byteLength, how]).toEqual([2, 60_000, { isLeaving: true }]);
});

test("somebody else signs in here: what the page held is gone from it, and so it is after half an hour", async () => {
  recording.keeps(true);
  await recording.start(aim);
  await speak(4);
  setSession(null);
  setSession({ ...again, User: { UserNum: 2, UserName: "Gale Dummy" } });
  expect(recording.held()).toEqual([]);
  setSession(null);
  setSession(again);
  expect(recording.held()).toEqual([]);

  recording.clear();
  await recording.start(aim);
  await speak(4);
  setSession(null);
  setSession(again);
  await vi.advanceTimersByTimeAsync(29 * 60_000);
  expect(recording.held()).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(2 * 60_000);
  expect(recording.held()).toEqual([]);
});

test("a line that stays broken interrupts it, and only Throw Away deletes it", async () => {
  recording.keeps(true);
  await recording.start(aim);
  server.sendPiece.mockRejectedValue(new TypeError("no line"));
  await speak(11);
  recording.pause();
  await vi.advanceTimersByTimeAsync(5 * 60_000 + 5000);
  expect(recording.now()).toMatchObject({
    phase: "kept",
    says: expect.stringContaining("the recording was stopped"),
  });
  expect(server.discard).not.toHaveBeenCalled();
  await recording.throwAway(5);
  expect(server.discard).toHaveBeenCalledTimes(1);
  expect(recording.now().phase).toBe("off");
  expect(recording.held()).toEqual([]);
});

test("a visit: nothing is kept before everybody agreed, and to go on says that they agreed again", async () => {
  recording.keeps(true);
  await recording.start(visit);
  await speak(12);
  setSession(null);
  expect(recording.now().phase).toBe("over");
  expect(server.begin).not.toHaveBeenCalled();
  setSession(session);
  recording.clear();
  await recording.start(visit);
  await recording.answer(true);
  await speak(14);
  setSession(null);
  setSession(again);
  const found = begun({ Kind: "Ambient", AptNum: 800, NextPiece: 1, Seconds: 10 });
  await recording.finishKept(found, visit);
  expect(server.begin).toHaveBeenCalledTimes(1);
  // The last four seconds were tried, and the server didn't have them.
  expect(pieces()).toEqual([
    [5, 0, 10],
    [5, 1, 4],
  ]);
  expect(server.finish.mock.calls[0]?.slice(0, 2)).toEqual([5, 1]);
  expect(recording.missingIn(77)).toEqual([10]);
  recording.clear();
  server.begin.mockResolvedValue(found);
  await recording.goOn(5, visit);
  expect(server.begin).toHaveBeenLastCalledWith(
    { Kind: "Ambient", PatNum: 912, AptNum: 800, RecordingNum: 5, EveryoneAgreed: true },
    expect.any(String),
  );
  expect(recording.now()).toMatchObject({ phase: "on", hasAgreed: true });
});

test("when another page has gone on with it, this one stops and deletes nothing", async () => {
  recording.keeps(true);
  await recording.start(aim);
  server.sendPiece.mockRejectedValue(fault(409, "piece_differs"));
  await speak(11);
  expect(recording.now()).toMatchObject({ phase: "over", says: expect.stringContaining("in another page") });
  expect(server.discard).not.toHaveBeenCalled();
});

test("numbers become whole without leaping over, and lengths read as on a watch", () => {
  expect([...toWhole(new Float32Array([0, 1, -1, 2, -2, 0.5]))]).toEqual([0, 32767, -32768, 32767, -32768, 16384]);
  expect([lengthText(42.9), lengthText(725), lengthText(3601)]).toEqual(["0:42", "12:05", "60:01"]);
});
