// SPDX-License-Identifier: AGPL-3.0-or-later
// The sounds that a practice has recorded for its messages. A browser lets a page be heard only after somebody has used it.
let context: AudioContext | null = null;

const bytesOf = (base64: string): ArrayBuffer => Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0)).buffer;

/** One after the other. What can't be played is passed over: the light is on all the same. */
async function play(sounds: readonly string[]): Promise<void> {
  context ??= new AudioContext();
  for (const sound of sounds) {
    try {
      const buffer = await context.decodeAudioData(bytesOf(sound));
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      await new Promise<void>((done) => {
        source.onended = () => done();
        source.start();
        // Where the browser holds sounds back there is no end to wait for.
        setTimeout(done, (buffer.duration + 1) * 1000);
      });
    } catch {
      // The next one.
    }
  }
}

/** Of all tabs of this browser one is heard. */
export async function playOnce(name: string, sounds: readonly string[]): Promise<void> {
  if (sounds.length === 0 || typeof AudioContext === "undefined") return;
  const locks = (navigator as { locks?: LockManager }).locks;
  if (!locks) return play(sounds);
  await locks.request(`sound of ${name}`, { ifAvailable: true }, async (lock) => {
    if (!lock) return;
    await play(sounds);
    // Another tab may hear of it a little later.
    await new Promise((done) => setTimeout(done, 3000));
  });
}
