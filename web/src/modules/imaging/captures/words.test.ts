// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Capture, CapturePlan } from "../../../api/captures";
import { ApiError } from "../../../api/client";
import { waiting } from "./made-up/answers.mjs";
import { aboutPerson, daysBetween, partWords, placeWords, refusalWords, takenFor } from "./words";

const image: Capture = { ...(waiting()[0] as Capture), MountNum: 911, SlotNumber: 3 };
const plan = (To: CapturePlan["To"], Why: CapturePlan["Why"]): CapturePlan => ({
  To,
  Why,
  PatNum: 912,
  MountNum: 911,
  MountItemNum: 13,
  DocCategory: 102,
});

test.each([
  [plan("Slot", null), 'Into slot 3 of the mount "Bitewings". It is still empty.'],
  [plan("Beside", "SlotTaken"), 'Beside the mount "Bitewings", not in a slot: slot 3 has an image by now.'],
  [plan("Beside", "SlotGone"), 'Beside the mount "Bitewings", not in a slot: slot 3 isn\'t in it any more.'],
  [plan("Single", "MountGone"), "A single image, as its mount isn't there any more."],
  [plan("Single", "MountOfOtherPatient"), "A single image, as its mount is another patient's now."],
  [plan("Single", null), "A single image."],
  // An answer was lost. What is in its slot is the image itself.
  [plan("Slot", "InChart"), "It is in the chart already. Assign makes no second one, and it waits no more."],
  [plan("Beside", "InChart"), "It is in the chart already. Assign makes no second one, and it waits no more."],
  // A reason that came later with the web server.
  [plan("Beside", "SomethingNew"), 'Beside the mount "Bitewings", not in a slot.'],
])("where it goes: %o", (where, words) => {
  expect(placeWords(where, image, "Bitewings")).toBe(words);
});

test("the mount's name may still be on its way, and the slot unknown", () => {
  expect(placeWords(plan("Beside", "SlotUnknown"), { ...image, SlotNumber: null }, undefined)).toBe(
    "Beside its mount, not in a slot: nobody knows for which slot it was taken.",
  );
  expect(takenFor({ MountNum: 911, SlotNumber: null })).toBe("Mount, slot unknown");
  expect(takenFor({ MountNum: null, SlotNumber: null })).toBe("Single image");
  const extra = { ...image, SlotNumber: null, IsAfterLastSlot: true };
  expect(takenFor(extra)).toBe("Beside a mount, as an extra");
  expect(placeWords(plan("Beside", "AfterLastSlot"), extra, undefined)).toBe(
    "Beside its mount, not in a slot: it is an extra, taken after the last slot.",
  );
});

test("missing rows, and nobody knows, are two things", () => {
  expect(partWords({ ...image, MissingRows: 1 })).toMatch(/1 row is missing/);
  expect(partWords({ ...image, MissingRows: 210 })).toMatch(/210 rows are missing/);
  expect(partWords({ ...image, MissingRows: null })).toMatch(/Nobody knows/);
});

test("a person is told apart by birth date and number, and an archived one is named so", () => {
  const row = { PatNum: 912, Birthdate: "1979-03-14", Age: 47, PatStatus: "Archived" } as never;
  expect(aboutPerson(row)).toBe("Born 03/14/1979 · 47 years · #912 · Archived");
  expect(aboutPerson({ PatNum: 912, Birthdate: null, Age: 0, PatStatus: "Patient" } as never)).toBe(
    "No birth date · #912",
  );
});

test("days, also over the change of the clocks", () => {
  expect(daysBetween("2026-12-23", "2027-01-01")).toBe(9);
  expect(daysBetween("2026-10-31", "2026-11-02")).toBe(2);
});

test("each refusal says what one can do", () => {
  const no = (code: string, more = {}) =>
    refusalWords(new ApiError({ type: "", title: "Made up", status: 409, code, ...more }, null));
  expect(no("plan_changed")).toMatch(/another place now/);
  expect(no("no_file", { Why: "More than 8 bits." })).toBe(
    "No file can be made of this image, so it still waits. More than 8 bits.",
  );
  expect(no("something_new")).toBe("The image still waits. Made up.");
});
