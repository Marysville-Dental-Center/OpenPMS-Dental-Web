// SPDX-License-Identifier: AGPL-3.0-or-later
// The sound of a task that comes up: two short tones, made here. A browser lets a page be heard only after somebody has used it.
let context: AudioContext | null = null;

export function ring(): void {
  if (typeof AudioContext === "undefined") return;
  try {
    context ??= new AudioContext();
    const start = context.currentTime;
    for (const [at, pitch] of [
      [0, 660],
      [0.16, 880],
    ] as const) {
      const tone = context.createOscillator();
      const volume = context.createGain();
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(0.0001, start + at);
      volume.gain.exponentialRampToValueAtTime(0.15, start + at + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, start + at + 0.3);
      tone.connect(volume).connect(context.destination);
      tone.start(start + at);
      tone.stop(start + at + 0.32);
    }
  } catch {
    // Without a sound the card is there all the same.
  }
}
