// SPDX-License-Identifier: AGPL-3.0-or-later
// A short sound when an image is in the chart: whoever takes it looks at the patient then.
let audio: AudioContext | undefined;

export function sound(): void {
  // A browser without sound, or one that allows none yet, shows the same in words.
  try {
    audio ??= new AudioContext();
    const tone = audio.createOscillator();
    const loud = audio.createGain();
    const now = audio.currentTime;
    tone.frequency.value = 880;
    loud.gain.setValueAtTime(0.15, now);
    loud.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    tone.connect(loud).connect(audio.destination);
    tone.start(now);
    tone.stop(now + 0.25);
  } catch {}
}
