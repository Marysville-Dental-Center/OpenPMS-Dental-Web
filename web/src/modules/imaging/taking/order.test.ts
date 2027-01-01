// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { became, leaveOut, pendingOf, skip, takeLast, takeNext, targetOf } from "./order";
import { failed, image, ready, slot, state } from "./testing";

const nobody = () => false;

test("what comes next, in the order that somebody gives", () => {
  expect(takeNext(ready(), 712).given).toEqual({ Take: 7, Next: [712, 708, 709], AtOnce: false });
  expect(takeNext(ready(), 709).given.Next).toEqual([709, 708]);
  expect(takeLast(ready(), [702]).given.Next).toEqual([708, 709, 702]);
  expect(takeLast(ready(), [708, 702]).given.Next).toEqual([709, 708, 702]);
  expect(leaveOut(ready(), 708).given.Next).toEqual([709]);
  expect(skip(ready()).given).toEqual({ Take: 7, Next: [708, 709], AtOnce: true });
});

test("the slot that the sensor is for", () => {
  expect(targetOf(ready(), nobody)).toEqual(slot(7));
  // Between two images the last one is still named.
  expect(targetOf(state("Opening"), (number) => number === 707)).toEqual(slot(8));
  expect(targetOf(state("AllTaken"), nobody)).toBeNull();
  expect(targetOf(failed("NoSensor"), nobody)).toBeNull();
  expect(targetOf(ready(false, { Slot: null, Next: [] }), nobody)).toBeNull();
});

test("an image that waits keeps its slot from looking empty, whatever else came for it", () => {
  const images = [image(3, "Filed", "a"), image(3, "Waits", "b"), image(4, "Arrived"), image(5, "Filed")];
  expect([3, 4, 5, 6].map((one) => pendingOf(images, 700 + one))).toEqual(["Waits", "Arrived", "Filed", null]);
});

test("the helper's word says what became of an order", () => {
  const next = takeNext(ready(), 712);
  expect(became(next, ready())).toBeNull();
  expect(became(next, ready(false, { Next: [slot(12), slot(8), slot(9)] }))).toBe("done");
  // Its time has come already.
  expect(became(next, ready(false, { Take: 8, Slot: slot(12) }))).toBe("done");
  // The helper was at the next one before it heard of it.
  expect(became(next, ready(false, { Take: 8, Slot: slot(8), Next: [slot(9)] }))).toBe("passed");
  expect(became(skip(ready()), ready())).toBeNull();
  expect(became(skip(ready()), state("Stopping"))).toBe("done");
  expect(became(skip(ready()), ready(false, { Take: 8, Slot: slot(8), Next: [slot(9)] }))).toBe("done");
});
