// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { below, orderOf } from "./dictated";

const today = "2026-12-31";
const draft = (more = {}) => ({
  ...{ Restoration: "Crown", Teeth: ["14"], Material: "zirconia", Shade: "A2", DueDate: null, Instructions: null },
  ...{ Quotes: [], Verified: true, Questions: [] },
  ...more,
});

test("what was said stands line by line, and only what was said", () => {
  expect(orderOf(draft({ Instructions: "Light contacts please." }), today).instructions).toBe(
    "Restoration: Crown\nTeeth: 14\nMaterial: zirconia\nShade: A2\nLight contacts please.",
  );
  expect(orderOf(draft({ Restoration: null, Teeth: [], Shade: " " }), today).instructions).toBe("Material: zirconia");
});

test.each([
  ["2027-01-12", "2027-01-12", false],
  ["January 12, 2027", "2027-01-12", false],
  // Which Friday, nobody knows.
  ["next Friday", null, false],
  ["in two weeks", null, false],
  // Without a year it would be the one that is over.
  ["January 12", null, true],
  ["2026-12-01", null, true],
  [null, null, false],
])("due %s", (DueDate, due, hasPassed) => {
  expect(orderOf(draft({ DueDate }), today)).toMatchObject({ due, hasPassed, dueSaid: DueDate ?? "" });
});

test("what was not found in what was said is marked", () => {
  expect(orderOf(draft({ Verified: false }), today).rests.mark).toBe("notFound");
  expect(orderOf(draft(), today).rests.mark).toBeNull();
});

test("the dictated words come below those that stand there", () => {
  expect(below("Call before sending.\n", "Shade: A2")).toBe("Call before sending.\nShade: A2");
  expect(below("", "Shade: A2")).toBe("Shade: A2");
});
