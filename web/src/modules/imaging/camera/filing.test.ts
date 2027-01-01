// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "../../../api/client";
import { Filing, type ToFile, type Ways } from "./filing";
import { type Photo, upright } from "./jpeg";
import type { Shot } from "./views";

const no = (status: number, code: string, more = {}) =>
  new ApiError({ type: "about:blank", title: "Made up", status, code, ...more }, null);
const lost = () => no(0, "save_in_doubt");
const shot = (label: string, more: Partial<Shot> = {}): Shot => ({
  ...{ label, earlier: null, guide: null, isMirror: false, isAlwaysFlipped: false, turn: 0, category: 103, teeth: "" },
  ...{ slot: null, ...more },
});
const inSlot = (order: number) => shot(`Slot ${order}`, { slot: { layout: 2, order } });
const photo: Photo = { file: new Blob(["x"]), lie: upright, width: 4, height: 3 };
const taken = { at: "2027-01-01T18:00:00.000Z", about: "Photo taken in the web app with Made up." };

let asked: string[];
let filed: ToFile[];
let mounts: string[];
/** The photos that left their slot: mount, slot, photo. */
let left: number[][];
let refusals: { what: string; error: unknown }[];
let user: number | null;
let number: number;
let filing: Filing;
/** The next time this is asked, it says no. */
const refuse = (what: string, error: unknown) => refusals.push({ what, error });

beforeEach(() => {
  vi.useFakeTimers();
  asked = [];
  filed = [];
  mounts = [];
  left = [];
  number = 900;
  refusals = [];
  user = 1;
  const say = async <T>(what: string, data: T) => {
    asked.push(what);
    const at = refusals.findIndex((one) => one.what === what);
    return at < 0 ? { ok: true as const, data } : { ok: false as const, error: refusals.splice(at, 1)[0]?.error };
  };
  const ways: Ways = {
    makeMount: ({ MountKey }) => {
      mounts.push(MountKey);
      return say("mount", 50);
    },
    slotsOf: () =>
      say(
        "slots",
        new Map([
          [1, 501],
          [2, 502],
        ]),
      ),
    makeRoom: (...about) => {
      left.push(about);
      return say("room", null);
    },
    upload: () => say("upload", null),
    file: (capture) => {
      filed.push(capture);
      number += 1;
      return say("file", number);
    },
    formOf: async (_, patNum, key) => {
      const form = new FormData();
      form.append("key", `${patNum} ${key}`);
      return form;
    },
    userNow: () => user,
  };
  filing = new Filing(912, ways);
});
afterEach(() => {
  filing.stop();
  vi.useRealTimers();
});
const states = () => filing.entries().map(({ state }) => state);
const pass = (time = 0) => vi.advanceTimersByTimeAsync(time);

test("a photo is filed at once, with what belongs to it", async () => {
  filing.add(shot("Front", { earlier: { docNum: 7, turn: 0, day: "" }, teeth: "8" }), photo, taken);
  await pass();
  expect(states()).toEqual(["filed"]);
  expect(filed[0]).toMatchObject({
    ...{ PatNum: 912, ImgType: "Photo", DateCreated: taken.at, DegreesRotated: 0, IsFlipped: false },
    ...{ Description: "Front", ToothNumbers: "8", ViewOfDocNum: 7, LogText: taken.about },
  });
  expect(filed[0]).not.toHaveProperty("MountNum");
});

test("photos of one layout go into one mount, each into its slot; the next set gets another", async () => {
  filing.add(inSlot(1), photo, taken);
  filing.add(inSlot(2), photo, taken);
  await pass();
  expect(asked).toEqual(["mount", "slots", "upload", "file", "upload", "file"]);
  expect(filed.map(({ MountNum, MountItemNum }) => [MountNum, MountItemNum])).toEqual([
    [50, 501],
    [50, 502],
  ]);
  filing.newSet();
  filing.add(inSlot(1), photo, taken);
  await pass();
  expect(new Set(mounts).size).toBe(2);
});

test("a lost answer: the same goes again by itself with the same keys, and nothing is done twice", async () => {
  refuse("mount", lost());
  refuse("upload", no(503, "store_unavailable"));
  refuse("file", lost());
  filing.add(inSlot(1), photo, taken);
  await pass();
  expect(states()).toEqual(["waits"]);
  expect(filing.entries()[0]?.trouble).toMatch("by itself");
  await pass(60_000);
  expect(states()).toEqual(["filed"]);
  expect(asked).toEqual(["mount", "mount", "slots", "upload", "upload", "file", "file"]);
  expect(new Set(mounts).size).toBe(1);
  expect(filed[1]).toEqual(filed[0]);
});

const twice = async () => {
  filing.add(inSlot(1), photo, taken);
  await pass();
  asked.length = 0;
  filing.add(inSlot(1), photo, taken);
  await pass(60_000);
};

test("a view taken again: its file is there first, then the photo before leaves the slot, and the new one goes in", async () => {
  await twice();
  expect(asked).toEqual(["upload", "room", "file"]);
  expect(left).toEqual([[50, 501, 901]]);
  expect(filed[1]).toMatchObject({ MountNum: 50, MountItemNum: 501 });
  expect(filed[1]?.CaptureKey).not.toBe(filed[0]?.CaptureKey);
  // Once more: now it is the second one that leaves.
  filing.add(inSlot(1), photo, taken);
  await pass();
  expect(left[1]).toEqual([50, 501, 902]);
  // Another view, and another set, move nothing.
  filing.add(inSlot(2), photo, taken);
  filing.newSet();
  filing.add(inSlot(1), photo, taken);
  await pass();
  expect(left).toHaveLength(2);
});

test("taken again, and an answer is lost or the slot has changed: it is looked at anew, and nothing is sent twice", async () => {
  refuse("room", lost());
  refuse("room", no(412, "changed"));
  await twice();
  expect(states()).toEqual(["filed", "filed"]);
  expect(asked).toEqual(["upload", "room", "room", "room", "file"]);
  expect(filed).toHaveLength(2);
  expect(filing.entries().some(({ isBeside }) => isBeside)).toBe(false);
});

test("taken again, but the photo before may not leave its slot: the new one goes beside it, and that is said", async () => {
  refuse("room", no(403, "permission_denied"));
  await twice();
  expect(filed[1]).toMatchObject({ MountNum: 50, Extra: true });
  expect(filing.entries().map(({ isBeside }) => isBeside)).toEqual([false, true]);
});

test("a slot that somebody has filled: the photo comes beside it in the same mount", async () => {
  refuse("file", no(409, "slot_taken"));
  filing.add(inSlot(1), photo, taken);
  await pass();
  expect(states()).toEqual(["filed"]);
  expect(filed[1]).toMatchObject({ MountNum: 50, Extra: true, Description: "Slot 1" });
  expect(filed[1]).not.toHaveProperty("MountItemNum");
  expect(filed[1]?.CaptureKey).toBe(filed[0]?.CaptureKey);
});

test("no mount, or one that was deleted: the photo is filed all the same", async () => {
  refuse("mount", no(404, "not_found"));
  filing.add(inSlot(1), photo, taken);
  filing.add(inSlot(2), photo, taken);
  await pass();
  expect(asked.filter((one) => one === "mount")).toHaveLength(1);
  expect(filed.every((one) => !("MountNum" in one))).toBe(true);
  filing.newSet();
  refuse("file", no(404, "not_found"));
  filing.add(inSlot(1), photo, taken);
  await pass();
  expect(states()).toEqual(["filed", "filed", "filed"]);
  expect(filed.at(-1)).not.toHaveProperty("MountNum");
});

test("a merged patient: the file is given anew for the one that was kept", async () => {
  refuse("file", no(409, "patient_merged", { references: [{ kind: "Patient", num: 913 }] }));
  filing.add(inSlot(1), photo, taken);
  await pass();
  expect(states()).toEqual(["filed"]);
  expect(filed[1]).toMatchObject({ PatNum: 913, CaptureKey: filed[0]?.CaptureKey });
  expect(filed[1]?.Images[0]?.FileKey).not.toBe(filed[0]?.Images[0]?.FileKey);
  expect(filed[1]).not.toHaveProperty("MountNum");
});

test("what is refused a person decides, and the others go on", async () => {
  refuse("file", no(422, "category_invalid"));
  filing.add(shot("Front"), photo, taken);
  filing.add(shot("Left"), photo, taken);
  await pass(60_000);
  expect(states()).toEqual(["refused", "filed"]);
  const id = filing.entries()[0]?.id ?? "";
  filing.again(id);
  await pass();
  expect(states()).toEqual(["filed", "filed"]);
  refuse("file", no(422, "category_invalid"));
  filing.add(shot("Right"), photo, taken);
  await pass();
  filing.throwAway(filing.entries()[2]?.id ?? "");
  expect(states()).toEqual(["filed", "filed"]);
});

test("nobody sends another's photos: they wait until the same person is back", async () => {
  user = null;
  filing.add(shot("Front"), photo, taken);
  await pass(30_000);
  user = 2;
  await pass(30_000);
  expect(asked).toEqual([]);
  user = 1;
  await pass(6_000);
  expect(states()).toEqual(["filed"]);
});
