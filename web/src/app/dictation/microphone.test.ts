// SPDX-License-Identifier: AGPL-3.0-or-later
// The microphone against an invented browser: when it is taken away the page hears of it once, and nothing stays on behind.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { listen } from "./microphone";

const track = { stop: vi.fn(), onended: () => {}, onmute: () => {} };
const lock = { release: vi.fn(async () => {}) };
const wakeLock = { request: vi.fn(async () => lock) };
let context: { state: string; onstatechange: () => void };

beforeEach(() => {
  for (const one of [track.stop, lock.release, wakeLock.request]) one.mockClear();
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [track] }) }, wakeLock });
  vi.stubGlobal(
    "AudioContext",
    class {
      state = "running";
      onstatechange = () => {};
      audioWorklet = { addModule: async () => {} };
      constructor() {
        context = this;
      }
      createMediaStreamSource = () => ({ connect: () => {} });
      resume = async () => {};
      close = async () => {
        this.state = "closed";
        this.onstatechange();
      };
    },
  );
  vi.stubGlobal(
    "AudioWorkletNode",
    class {
      port = {};
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

const lost = vi.fn();
beforeEach(() => lost.mockClear());

test.each([
  ["it is pulled out", () => track.onended()],
  ["the system mutes it, as for a call", () => track.onmute()],
  [
    "the sound of the page is interrupted",
    () => {
      context.state = "interrupted";
      context.onstatechange();
    },
  ],
])("when %s, the page hears of it, once", async (_, happens) => {
  const { stop } = await listen(() => {}, lost);
  expect(lost).not.toHaveBeenCalled();
  happens();
  happens();
  expect(lost).toHaveBeenCalledTimes(1);
  stop();
  expect(track.stop).toHaveBeenCalled();
});

test("stopped by a person it is off, the screen may go dark again, and nobody hears that it was lost", async () => {
  const { stop } = await listen(() => {}, lost);
  expect(wakeLock.request).toHaveBeenCalledWith("screen");
  expect(lock.release).not.toHaveBeenCalled();
  stop();
  await vi.waitFor(() => expect(lock.release).toHaveBeenCalled());
  track.onmute();
  expect(track.stop).toHaveBeenCalledTimes(1);
  expect(lost).not.toHaveBeenCalled();
});

test("a browser that can't keep the screen on records all the same", async () => {
  wakeLock.request.mockRejectedValueOnce(new Error("low battery"));
  (await listen(() => {}, lost)).stop();
  vi.stubGlobal("navigator", { mediaDevices: navigator.mediaDevices });
  (await listen(() => {}, lost)).stop();
  expect(track.stop).toHaveBeenCalledTimes(2);
});
