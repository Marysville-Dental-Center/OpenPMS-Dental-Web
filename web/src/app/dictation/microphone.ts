// SPDX-License-Identifier: AGPL-3.0-or-later
// The microphone of this computer or tablet. The browser asks the person whether the page may listen, and shows itself that it does.
import { rate } from "./sound";
import takeSound from "./take-sound.js?url";

export interface Listening {
  /** The microphone is off at once, and the browser's own sign goes. */
  stop: () => void;
}

/** `onSound` gets what it hears, in short parts. `onLost`: it was pulled out, or taken away, as by a call that comes in on a tablet. Throws when the person or the browser says no. */
export type Listen = (onSound: (samples: Float32Array) => void, onLost: () => void) => Promise<Listening>;

/**
 * The screen of a tablet stays on while somebody speaks: when it goes dark the page can't be seen, and the recording is paused. Where a browser doesn't
 * know it, or the battery is low, it goes dark as always.
 */
function keepScreenOn(): () => void {
  let isOver = false;
  const lock = navigator.wakeLock?.request("screen").catch(() => null);
  void lock?.then((one) => isOver && void one?.release());
  return () => {
    isOver = true;
    void lock?.then((one) => void one?.release().catch(() => {}));
  };
}

export const listen: Listen = async (onSound, onLost) => {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
  const darken = keepScreenOn();
  let isOver = false;
  const end = () => {
    isOver = true;
    darken();
    for (const track of stream.getTracks()) track.stop();
  };
  /** Once. Whoever goes on asks for the microphone anew, as one that was taken away doesn't always come back by itself. */
  const lose = () => {
    if (isOver) return;
    isOver = true;
    onLost();
  };
  try {
    const context = new AudioContext({ sampleRate: rate });
    const stop = () => {
      end();
      void context.close().catch(() => {});
    };
    await context.audioWorklet.addModule(takeSound);
    const taking = new AudioWorkletNode(context, "take-sound");
    taking.port.onmessage = ({ data }: MessageEvent<Float32Array>) => onSound(data);
    context.createMediaStreamSource(stream).connect(taking);
    await context.resume();
    // Muted by the system, not by the page: without this one would speak on into nothing.
    for (const track of stream.getTracks()) Object.assign(track, { onended: lose, onmute: lose });
    context.onstatechange = () => context.state !== "running" && lose();
    return { stop };
  } catch (error) {
    end();
    throw error;
  }
};

/** Why there is no sound, in words for the person who pressed the button. */
export function microphoneTrouble(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "The browser may not use the microphone for this page. Allow it at the lock beside the address, then press Dictate again.";
  if (name === "NotFoundError" || name === "OverconstrainedError")
    return "No microphone was found. Connect one, then try again.";
  if (name === "NotReadableError") return "Another program uses the microphone. Close it there, then try again.";
  return "The microphone could not be started. Try again.";
}
