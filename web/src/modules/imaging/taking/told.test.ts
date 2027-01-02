// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { ImageLine, SeriesLine, StateLine } from "../../../api/helper";
import { endWaits, failed, image, ready, state } from "./testing";
import { type Heard, hear, isCutOff, nothingTold, soundOf, type Told } from "./told";
import { incompleteWords, saidOf, whyNotNow } from "./words";

const line = (line: SeriesLine): Heard => ({ is: "line", line });
const opened: Heard = { is: "opened" };
const broken: Heard = { is: "broken" };
const helper = (IsConnected: boolean) => line({ Is: "Helper", IsConnected });
const after = (...all: Heard[]): Told => all.reduce(hear, nothingTold);
const where = { slot: 7, of: 18, isFilled: false };
const said = (told: Told, more = {}) => saidOf(told, { ...where, ...more });
const all = (told: Told, more = {}) => {
  const { first = "", words, more: others } = said(told, more);
  return [first, words, ...others].join(" ").trim();
};
const now = (one: StateLine) => after(opened, helper(true), line(one));

// ---- Every row of the table in docs/helper.md, "What the person sees" ----

test.each([
  ["Opening", state("Opening"), "Starting the sensor's software"],
  ["Ready", ready(), "The sensor's software is open, waiting for the exposure. Slot 7 of 18"],
  ["Ready, as the sensor says", ready(true), "The sensor is ready. Slot 7 of 18"],
  ["Receiving", state("Receiving"), "Receiving the image"],
  ["Storing", state("Storing"), "Saving the image on this computer"],
  ["AllTaken", state("AllTaken"), "Each slot that was asked for is taken"],
  ["Stopping", state("Stopping"), "Waiting for the sensor's software to finish"],
  ["NoSensor", failed("NoSensor"), "The sensor isn't there."],
  ["InUse", failed("InUse"), "Another program uses the sensor."],
  ["NoDriver", failed("NoDriver"), "This computer has no software for this sensor."],
  ["NotOpened", failed("NotOpened", { Code: 3 }), "The sensor's software couldn't be opened. Its number for it: 3."],
  ["SettingsRefused", failed("SettingsRefused"), "The sensor's software didn't take its settings."],
  ["Closed", failed("Closed"), "The window of the sensor's software was closed."],
  ["DiskFull", failed("DiskFull"), "This computer's disk is full."],
])("no alarm: %s", (_, one, words) => {
  expect(all(now(one))).toContain(words);
  expect(said(now(one))).toMatchObject({ kind: "calm" });
  expect(all(now(one))).not.toMatch(/do not expose/i);
});

const exposed = { MayBeExposed: true };
const held = { ...exposed, MayHold: true };
test.each([
  [
    "no image",
    failed("NoImage", { ...exposed, Code: 12 }),
    "Do not expose again until you have looked at it.",
    "The sensor's software ended without an image: no image came (its number for it: 12).",
    ["Try again"],
  ],
  [
    "no image, and it can be asked for",
    failed("NoImage", { ...exposed, CanAskAgain: true }),
    "Do not expose again until you have looked at it.",
    "The sensor's software ended without an image: no image came.",
    ["Ask for the image again", "Try again"],
  ],
  [
    "held, and it can be asked for",
    failed("Broken", { ...held, CanAskAgain: true }),
    "Do not expose.",
    "The sensor's software may still hold an image for slot 7.",
    ["Ask for the image again", "Go on without it"],
  ],
  [
    "held",
    failed("Crashed", held),
    "Do not expose.",
    "The sensor's software may still hold an image for slot 7.",
    ["Go on without it"],
  ],
  ["not stored", failed("NotStored", exposed), "Do not expose.", "The image couldn't be saved.", ["Try again"]],
  [
    "no answer",
    failed("Silent", held),
    "Do not expose.",
    "The sensor's software doesn't answer.",
    ["End it; an image it holds may be lost"],
  ],
  [
    "incomplete, and the source may hold the whole one",
    failed("Incomplete", { ...held, CanAskAgain: true }),
    "Do not expose.",
    "The image is incomplete, and the sensor's software may still hold the whole one.",
    ["Ask for the image again", "Go on"],
  ],
  [
    "handed over again",
    failed("HandedOver", exposed),
    "Do not expose again yet.",
    "The sensor's software has handed earlier images over again.",
    ["Go on without it"],
  ],
  ["over, still on", endWaits(false), "Do not expose.", "This series is over. Press End.", []],
  [
    "End, once",
    endWaits(true),
    "Do not expose.",
    "If an exposure was just taken, wait until it appears. Then press End once more.",
    [],
  ],
  ["a name that came later", failed("Melted", exposed), "Do not expose again until you have looked at it.", "", null],
  ["a state that came later", state("Dreaming" as never), "Do not expose.", "", []],
])("an alarm begins with what not to do: %s", (_, one, first, words, ways) => {
  const it = said(now(one));
  expect(it).toMatchObject({ kind: "danger", first });
  expect(it.words).toContain(words);
  if (ways) expect(it.ways.map((way) => way.words)).toEqual(ways);
  expect(it.ways.filter(({ kind }) => kind === "primary").length).toBeLessThanOrEqual(1);
});

test("'ready' stands nowhere but where the sensor itself says so", () => {
  const others = [
    nothingTold,
    now(ready()),
    after(opened, line(ready(true)), broken),
    after(opened, line(ready(true)), broken, opened),
    after(opened, line(ready(true)), helper(false)),
    ...["Opening", "Receiving", "Storing", "AllTaken", "Stopping"].map((one) => now(state(one as "Opening"))),
  ];
  for (const told of others) expect(all(told).replaceAll("The sensor isn't ready", "")).not.toMatch(/ready/i);
});

test("after the last slot it says whether the sensor still waits, and for what", () => {
  const extra = { slot: null, extra: { number: 2, left: [] } };
  const more = { Extras: true, Slot: null, Next: [] };
  const still = said(now(ready(true, more)), extra);
  expect([still.kind, still.mark, still.words]).toEqual([
    "calm",
    "Still ready",
    "Each slot is taken. The sensor is ready for Extra 2",
  ]);
  expect(still.more[0]).toBe("Each further exposure is kept beside the mount, until you press End.");
  // Most sensors don't say it themselves.
  const waits = said(now(ready(false, more)), extra);
  expect(waits.mark).toBe("Still waiting for X-rays");
  expect(`${waits.mark} ${waits.words}`).not.toMatch(/ready/i);
  expect(said(now(ready(true, more)), { slot: null, extra: { number: 1, left: [3] } }).words).toBe(
    "Only slot 3 is still empty. The sensor is ready for Extra 1",
  );
  // Nothing of that where it doesn't wait.
  for (const one of ["Opening", "Receiving", "Storing", "Stopping"] as const) {
    const it = said(now(state(one, more)), extra);
    expect(it.mark).toBeUndefined();
    expect(it.words.replace("The sensor isn't ready", "")).not.toMatch(/ready/i);
  }
  for (const told of [now(endWaits(false)), after(opened, line(ready(true, more)), broken)])
    expect(said(told, extra)).not.toHaveProperty("mark");
  // Another exposure, another sentence: it is read out each time.
  const third = said(now(ready(true, { ...more, Take: 8 })), { slot: null, extra: { number: 3, left: [] } });
  expect(third.key).not.toBe(still.key);
});

test("a helper from before isn't ready after the last slot, and that is said", () => {
  const words = all(now(state("AllTaken", { Slot: null, Next: [] })));
  expect(words).toContain("The sensor isn't ready any more");
  expect(words).toContain("The helper on this computer is an older one: for more X-rays begin a new series.");
});

test("who may still get a held image by another way isn't led on by habit: no button is filled", () => {
  const it = said(now(failed("Crashed", held)));
  expect(it.links).toEqual(["import"]);
  expect(it.ways.every(({ kind }) => kind === undefined)).toBe(true);
  expect(all(now(failed("Crashed", held)))).toContain("slot 7 would have to be exposed again");
});

test("giving up an image that couldn't be saved is for the helper's window only", () => {
  expect(all(now(failed("NotStored", exposed)))).toContain("To give it up, use the helper's window on this computer.");
  expect(said(now(failed("NotStored", exposed))).ways.map(({ does }) => does)).toEqual(["GoOn"]);
});

test("once a person has brought the image into the slot, nobody is told that it is exposed again", () => {
  const words = all(now(failed("Crashed", held)), { isFilled: true });
  expect(words).toContain("Slot 7 has its image now, so it isn't taken again.");
  expect(words).not.toContain("exposed again");
  expect(said(now(failed("Crashed", held)), { isFilled: true }).ways.map((way) => way.words)).toEqual(["Go on"]);
});

test("single images have no slot", () => {
  const single = { slot: null, of: 0 };
  expect(all(now(ready()), single)).toBe("The sensor's software is open, waiting for the exposure.");
  expect(all(now(failed("Crashed", held)), single)).not.toMatch(/slot/i);
});

// ---- When the connection breaks ----

test("without a connection the last word is the past, and an alarm stays", () => {
  const was = after(opened, helper(true), line(ready()), broken);
  expect(isCutOff(was)).toBe(true);
  expect(all(was)).toMatch(/^No connection\./);
  expect(all(was)).toContain("Last heard of slot 7: it was waiting for the exposure.");
  expect(whyNotNow(was)).toMatch(/No connection/);
  for (const one of [failed("Crashed", held), endWaits(true), state("Receiving")]) {
    const alarm = said(after(opened, line(one), broken));
    expect(alarm).toMatchObject({ kind: "danger", words: "No connection.", first: "Do not expose." });
  }
  expect(all(after(opened, line(failed("Crashed", held)), broken))).toContain("may still hold an image for slot 7");
});

test("after it is open anew nothing from before holds, until the first state", () => {
  const was = after(opened, line(ready()), broken, opened);
  expect(was.isNow).toBe(false);
  expect(all(was)).toMatch(/^Asking the helper how things stand/);
  expect(whyNotNow(was)).toBeDefined();
  const is = hear(was, line(state("Receiving")));
  expect(is.isNow).toBe(true);
  expect(whyNotNow(is)).toBeUndefined();
});

test("the same when it is the helper that was away; what the web server kept of it holds no more", () => {
  const away = after(opened, helper(false), line(ready()));
  expect(away.isNow).toBe(false);
  expect(isCutOff(away)).toBe(true);
  const back = hear(away, helper(true));
  expect(back.isNow).toBe(false);
  expect(hear(back, line(ready())).isNow).toBe(true);
});

test("the end is the end, also without a connection; but a state that follows counts", () => {
  const over = after(opened, line(ready()), line({ Is: "Over" }), broken);
  expect(isCutOff(over)).toBe(false);
  expect(all(over)).toBe("The series is over. The sensor isn't ready any more");
  expect(all(after(opened, line({ Is: "Over" }), { is: "gone" }))).toBe(
    "The series is over. The sensor isn't ready any more",
  );
  expect(all(after(opened, line({ Is: "Over" }), line(ready())))).toContain("waiting for the exposure");
  expect(all(after(opened, line({ Is: "NotBegun", Why: "DiskFull" })))).toMatch(/Nothing was exposed.*nearly full/);
});

test("a series that the web server doesn't know any more may still be on at the helper", () => {
  const gone = after(opened, line(ready()), { is: "gone" });
  expect(said(gone)).toMatchObject({ kind: "danger", first: "Do not expose." });
  expect(all(gone)).toContain("press End there");
});

// ---- Images ----

test("of each image the last word counts", () => {
  const told = after(opened, line(image(1, "Arrived")), line(image(2, "Arrived")), line(image(1, "Filed")));
  expect(told.images.map(({ Image, State }) => `${Image} ${State}`)).toEqual(["image 1 Filed", "image 2 Arrived"]);
});

test("a sound only for one that has just been filed, and another one where rows are missing", () => {
  const told = after(opened, line(ready()), line(image(1, "Arrived")));
  expect(soundOf(told, line(image(1, "Filed")))).toBe("filed");
  expect(soundOf(hear(told, line(image(1, "Filed"))), line(image(1, "Filed")))).toBeNull();
  expect(soundOf(told, line(image(1, "Waits")))).toBeNull();
  for (const missing of [210, null]) {
    const part = (State: ImageLine["State"]) => line(image(1, State, undefined, missing));
    expect(soundOf(told, part("Arrived"))).toBeNull();
    expect(soundOf(told, part("Filed"))).toBe("incomplete");
    expect(soundOf(told, part("Waits"))).toBe("incomplete");
    expect(soundOf(hear(told, part("Filed")), part("Filed"))).toBeNull();
  }
  // All is told once more when the stream opens, the images before the state.
  expect(soundOf(after(opened), line(image(1, "Filed")))).toBeNull();
});

test("what an incomplete image says", () => {
  const of = (missing: number | null) =>
    Object.values(incompleteWords(image(3, "Filed", undefined, missing))).join(" ");
  expect(of(210)).toBe(
    "Do not expose slot 3 again before the dentist has looked at it. The image is incomplete: 210 rows are missing.",
  );
  expect(of(1)).toContain("1 row is missing.");
  expect(of(null)).toContain("nobody knows how many rows are missing.");
  expect(incompleteWords({ ...image(3, "Filed"), Slot: null }).first).toBe(
    "Do not expose again before the dentist has looked at it.",
  );
});

test("a slot says that an image may be held for it until one has come, also after somebody has gone on", () => {
  const on = after(opened, line(image(7, "Filed", "old")), line(failed("Crashed", held)), line(ready()));
  expect(on.held).toEqual([707]);
  // The one from before, told once more.
  expect(hear(on, line(image(7, "Filed", "old"))).held).toEqual([707]);
  expect(hear(on, line(image(7, "Arrived", "new"))).held).toEqual([]);
});
