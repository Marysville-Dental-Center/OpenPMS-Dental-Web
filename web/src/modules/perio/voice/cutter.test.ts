// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { rate } from "../../../app/dictation/sound";
import { PhraseCutter, wavOf } from "./cutter";

/** A tone so loud, in parts of the loudest; 0 is a quiet room with a little noise. */
const sound = (milliseconds: number, loud: number) =>
  Int16Array.from({ length: (milliseconds * rate) / 1000 }, (_, at) =>
    Math.round(32767 * (loud || 0.0005) * Math.sin((2 * Math.PI * 220 * at) / rate)),
  );
/** Speech has syllables. What goes on without any is taken for suction. */
const speech = (milliseconds: number) =>
  Array.from({ length: milliseconds / 220 }, () => [sound(180, 0.2), sound(40, 0.02)]).flat();
const inBlocks = (cutter: PhraseCutter, parts: readonly Int16Array[], size = 128) =>
  parts.flatMap((part) =>
    Array.from({ length: Math.ceil(part.length / size) }, (_, at) => part.subarray(at * size, (at + 1) * size)).flatMap(
      (block) => cutter.add(block),
    ),
  );
const milliseconds = (samples: number) => (samples * 1000) / rate;

test("a pause ends a phrase, which keeps a little quiet on both sides, whatever blocks the sound comes in", () => {
  const spoken = [sound(1000, 0), sound(600, 0.2), sound(700, 0), sound(400, 0.2), sound(700, 0)];
  for (const size of [128, 1000, 7]) {
    const found = inBlocks(new PhraseCutter(), spoken, size);
    expect(found).toHaveLength(2);
    expect(milliseconds(found[0]?.speechStart ?? 0)).toBeCloseTo(1000, -2);
    expect(milliseconds(found[0]?.samples.length ?? 0)).toBeCloseTo(1000, -2);
    expect(found[1]?.speechStart).toBeGreaterThan(found[0]?.end ?? 0);
  }
});

test("a short pause between numbers ends nothing, a click is no phrase, and steady suction is the room", () => {
  expect(
    inBlocks(new PhraseCutter(), [sound(500, 0), sound(300, 0.2), sound(300, 0), sound(300, 0.2), sound(700, 0)]),
  ).toHaveLength(1);
  expect(inBlocks(new PhraseCutter(), [sound(500, 0), sound(20, 0.2), sound(900, 0)])).toHaveLength(0);
  const cutter = new PhraseCutter();
  inBlocks(cutter, [sound(8000, 0.02)]);
  // Used to it by now: what is louder than the suction is speech again.
  const found = inBlocks(cutter, [sound(500, 0.3), sound(700, 0.02)]);
  expect(found.length).toBeGreaterThan(0);
  expect(cutter.isInPhrase).toBe(false);
});

test("who speaks without a pause is cut before the API's limit, at the quietest moment, and no sound is lost", () => {
  const cutter = new PhraseCutter();
  const found = inBlocks(cutter, [sound(500, 0), ...speech(3300), sound(200, 0), ...speech(3080), sound(700, 0)]);
  expect(found).toHaveLength(2);
  for (const { samples } of found) expect(44 + samples.length * 2).toBeLessThan(131_072);
  // The cut is in the short pause.
  expect(milliseconds(found[0]?.end ?? 0)).toBeGreaterThan(3750);
  expect(milliseconds(found[0]?.end ?? 0)).toBeLessThan(4050);
  expect(found[1] && found[1].end - found[1].samples.length).toBe(found[0]?.end);
});

test("as the microphone closes, what is being said is a phrase, and the count of samples goes on", () => {
  const cutter = new PhraseCutter();
  inBlocks(cutter, [sound(500, 0), sound(400, 0.2)]);
  expect(cutter.isInPhrase).toBe(true);
  expect(cutter.finish()?.samples.length).toBeGreaterThan(0);
  expect(cutter.finish()).toBeNull();
  const before = cutter.taken;
  const [next] = inBlocks(cutter, [sound(500, 0), sound(400, 0.2), sound(700, 0)]);
  expect(next?.speechStart).toBeGreaterThan(before);
});

test("the file says what it is: WAV, 16 kHz, 16 bits, one channel", () => {
  const bytes = Uint8Array.from(atob(wavOf(Int16Array.of(1, -2, 300))), (letter) => letter.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  expect(String.fromCharCode(...bytes.subarray(0, 4), ...bytes.subarray(8, 12))).toBe("RIFFWAVE");
  expect([
    view.getUint32(4, true),
    view.getUint16(22, true),
    view.getUint32(24, true),
    view.getUint16(34, true),
  ]).toEqual([bytes.length - 8, 1, 16_000, 16]);
  expect([44, 46, 48].map((at) => view.getInt16(at, true))).toEqual([1, -2, 300]);
});
