// SPDX-License-Identifier: AGPL-3.0-or-later
// A short sound when an image is in the chart, as whoever takes it looks at the patient then; and two low ones when it is incomplete.
export type Sound = "filed" | "incomplete";

/** In hertz, one after the other. */
const tones: Record<Sound, readonly number[]> = { filed: [880], incomplete: [330, 220] };
/** In seconds. */
const LONG = 0.25;
let audio: AudioContext | undefined;

export function sound(which: Sound): void {
  // A browser without sound, or one that allows none yet, shows the same in words.
  try {
    audio ??= new AudioContext();
    const now = audio.currentTime;
    for (const [at, height] of tones[which].entries()) {
      const tone = audio.createOscillator();
      const loud = audio.createGain();
      const from = now + at * LONG;
      tone.frequency.value = height;
      loud.gain.setValueAtTime(0.15, from);
      loud.gain.exponentialRampToValueAtTime(0.001, from + LONG);
      tone.connect(loud).connect(audio.destination);
      tone.start(from);
      tone.stop(from + LONG);
    }
  } catch {}
}
