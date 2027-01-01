// SPDX-License-Identifier: AGPL-3.0-or-later
// Sound as the transcription takes it: 16,000 samples a second, one channel, 16 bits each, in pieces of ten seconds.

export const rate = 16_000;
export const pieceSeconds = 10;

/** From the browser's numbers, -1 to 1, to whole ones. */
export function toWhole(samples: Float32Array): Int16Array<ArrayBuffer> {
  const whole = new Int16Array(samples.length);
  for (let at = 0; at < samples.length; at++) {
    const value = Math.max(-1, Math.min(1, samples[at] ?? 0));
    whole[at] = Math.round(value < 0 ? value * 0x8000 : value * 0x7fff);
  }
  return whole;
}

/** How loud it is, 0 to 1. Speech is far below the loudest that there is, so the middle of the scale is where one speaks. */
export function levelOf(samples: Float32Array): number {
  let sum = 0;
  for (const value of samples) sum += value * value;
  return samples.length === 0 ? 0 : Math.min(1, Math.sqrt(sum / samples.length) * 6);
}
/** Below it nobody speaks, and a microphone that is off is below it always. */
export const floor = 0.02;

/** Collects what comes and gives it back in whole pieces. What was given back is kept here no more. */
export class Cutter {
  /** So many samples are a piece. */
  #size = rate * pieceSeconds;
  /** The server may take no more at once. */
  set most(samples: number) {
    this.#size = Math.max(rate, Math.min(rate * pieceSeconds, samples));
  }
  #parts: Int16Array<ArrayBuffer>[] = [];
  #length = 0;
  /** So many samples are in no piece yet. */
  get length(): number {
    return this.#length;
  }

  /** The piece that is full now, if one is. */
  add(samples: Int16Array<ArrayBuffer>): Int16Array<ArrayBuffer> | null {
    this.#parts.push(samples);
    this.#length += samples.length;
    return this.#length >= this.#size ? this.rest() : null;
  }

  /** All that is left, at the end. */
  rest(): Int16Array<ArrayBuffer> | null {
    if (this.#length === 0) return null;
    const piece = new Int16Array(this.#length);
    let at = 0;
    for (const part of this.#parts) {
      piece.set(part, at);
      at += part.length;
    }
    this.#parts = [];
    this.#length = 0;
    return piece;
  }
}

/** "0:42", "12:05" */
export const lengthText = (seconds: number): string => {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};
