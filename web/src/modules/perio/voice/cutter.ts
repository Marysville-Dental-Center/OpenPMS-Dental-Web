// SPDX-License-Identifier: AGPL-3.0-or-later
// Derived from the Windows program: PhraseCutter.cs in OpenPmsDentalBusiness/Speech/Readers (see NOTICE).
// Cuts live speech into phrases at each pause. What is quiet is measured against the room, whose suction and handpieces are never silent: the floor is the
// quietest moment of the last seconds, and speech is what stands above it. Where it isn't sure it takes a sound for speech: a phrase sent for nothing is
// heard as nothing, but one that is never sent would be a loss that nobody is told of. The sound is in memory only.
import { rate } from "../../../app/dictation/sound";

/** 20 ms, the step in which loudness is measured. Everything below counts these. */
export const step = 320;
const steps = (milliseconds: number) => Math.round((milliseconds * rate) / 1000 / step);
/** So long quiet ends a phrase. */
const quiet = steps(500);
/** A phrase is cut when it is so long; the API takes no more than 131,072 bytes. */
const most = steps(4000);
/** One that is cut for its length is cut at the quietest moment of its last second. */
const search = steps(1000);
/** Kept before the first sound and after the last. */
export const kept = steps(200);
const floorTime = steps(3000);
/** Less sound than this is a click. */
const leastSound = steps(60);
/** In decibels: so much louder than the floor is speech, and nothing below the least is. */
const margin = 10;
const least = -65;
const floorAtStart = -60;
/** A louder floor from the use before could hide the first word. */
const highestStart = -40;
const silence = -100;

export interface Phrase {
  /** Where its first sound is, in samples since listening began. */
  readonly speechStart: number;
  readonly end: number;
  readonly samples: Int16Array<ArrayBuffer>;
}
interface Step {
  readonly first: number;
  readonly samples: Int16Array<ArrayBuffer>;
  readonly level: number;
  readonly isLoud: boolean;
}

/** In decibels below the loudest there is. A microphone's constant offset is no sound. */
function loudness(samples: Int16Array): number {
  let sum = 0;
  let squares = 0;
  for (const value of samples) {
    sum += value;
    squares += value * value;
  }
  const power = squares / samples.length - (sum / samples.length) ** 2;
  return power <= 0 ? silence : Math.max(silence, 10 * Math.log10(power / 32768 ** 2));
}

export class PhraseCutter {
  #taken = 0;
  #rest = new Int16Array(step);
  #filled = 0;
  #levels: number[] = [];
  #start = floorAtStart;
  /** Of the phrase that goes on, or what may be kept before the next. */
  #steps: Step[] = [];
  #speechStart = 0;
  #isPhrase = false;
  /** The rest of one that was cut for its length: even a little sound in it is speech. */
  #isRest = false;

  get taken(): number {
    return this.#taken;
  }
  /** Somebody speaks, or did just now. */
  get isInPhrase(): boolean {
    return this.#isPhrase;
  }
  get #floor(): number {
    return Math.min(this.#levels.length < floorTime ? this.#start : Number.POSITIVE_INFINITY, ...this.#levels);
  }

  /** The phrases that ended with these samples; mostly none. */
  add(samples: Int16Array): Phrase[] {
    const found: Phrase[] = [];
    for (const value of samples) {
      this.#rest[this.#filled++] = value;
      this.#taken++;
      if (this.#filled < step) continue;
      const phrase = this.#take(this.#rest);
      if (phrase) found.push(phrase);
      this.#rest = new Int16Array(step);
      this.#filled = 0;
    }
    return found;
  }

  #take(samples: Int16Array<ArrayBuffer>): Phrase | null {
    const level = loudness(samples);
    this.#levels.push(level);
    if (this.#levels.length > floorTime) this.#levels.shift();
    const isLoud = level > Math.max(this.#floor + margin, least);
    const first = this.#taken - step;
    this.#steps.push({ first, samples, level, isLoud });
    if (!this.#isPhrase) {
      if (isLoud) this.#begin(first, false);
      else this.#steps = this.#steps.slice(-kept);
      return null;
    }
    const last = this.#steps.findLastIndex((one) => one.isLoud);
    if (this.#steps.length - 1 - last >= quiet) return this.#end(last);
    return this.#steps.length + 1 > most ? this.#cut() : null;
  }
  #begin(speechStart: number, isRest: boolean): void {
    this.#isPhrase = true;
    this.#isRest = isRest;
    this.#speechStart = speechStart;
  }
  #isEnough(): boolean {
    const count = this.#steps.filter((one) => one.isLoud).length;
    return count >= leastSound || (this.#isRest && count > 0);
  }
  /** `last`: the last step with sound. */
  #end(last: number): Phrase | null {
    const phrase = this.#isEnough() ? this.#phraseOf(this.#steps.slice(0, last + 1 + kept)) : null;
    this.#isPhrase = false;
    this.#steps = this.#steps.slice(last + 1 + kept).slice(-kept);
    return phrase;
  }
  /** As long as one may be: it ends at the quietest moment, over three steps, so that this is a pause and not the middle of a vowel. */
  #cut(): Phrase {
    const level = (at: number) => this.#steps[at]?.level ?? 0;
    let at = this.#steps.length - 2;
    for (let one = at; one >= this.#steps.length - search; one--)
      if (level(one - 1) + level(one) + level(one + 1) < level(at - 1) + level(at) + level(at + 1)) at = one;
    const phrase = this.#phraseOf(this.#steps.slice(0, at + 1));
    this.#steps = this.#steps.slice(at + 1);
    if (this.#steps.some((one) => one.isLoud)) this.#begin(this.#steps[0]?.first ?? this.#taken, true);
    else {
      this.#isPhrase = false;
      this.#steps = this.#steps.slice(-kept);
    }
    return phrase;
  }
  #phraseOf(all: readonly Step[]): Phrase {
    const samples = new Int16Array(all.length * step);
    for (const [at, one] of all.entries()) samples.set(one.samples, at * step);
    return { speechStart: this.#speechStart, end: (all.at(-1)?.first ?? 0) + step, samples };
  }

  /** The microphone closes: what is being said is a phrase as it is. Afterwards it goes on as if anew, with the room as it was. */
  finish(): Phrase | null {
    const last = this.#steps.findLastIndex((one) => one.isLoud);
    const phrase = this.#isPhrase && this.#isEnough() ? this.#phraseOf(this.#steps.slice(0, last + 1 + kept)) : null;
    this.#start = Math.max(floorAtStart, Math.min(this.#floor, highestStart));
    this.#levels = [];
    this.#steps = [];
    this.#filled = 0;
    this.#isPhrase = false;
    return phrase;
  }
}

/** A WAV file of 16 kHz, 16 bits, one channel, as base64. */
export function wavOf(samples: Int16Array): string {
  const bytes = samples.length * 2;
  const view = new DataView(new ArrayBuffer(44 + bytes));
  const word = (at: number, text: string) => {
    for (let one = 0; one < text.length; one++) view.setUint8(at + one, text.charCodeAt(one));
  };
  word(0, "RIFF");
  view.setUint32(4, 36 + bytes, true);
  word(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  word(36, "data");
  view.setUint32(40, bytes, true);
  for (const [at, value] of samples.entries()) view.setInt16(44 + at * 2, value, true);
  const all = new Uint8Array(view.buffer);
  let text = "";
  for (let at = 0; at < all.length; at += 0x8000) text += String.fromCharCode(...all.subarray(at, at + 0x8000));
  return btoa(text);
}
