// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  bodyOf,
  faultOf,
  hiddenFieldFault,
  isOutside,
  type Layout,
  layoutOf,
  movedTo,
  numberOf,
  type Slot,
  sizedTo,
  withNew,
  withOrder,
  withStep,
} from "./slots";

const item = (MountItemNum: number, ItemOrder: number, more: object = {}) => ({
  ...{ MountItemNum, ItemOrder, MountNum: 7, Xpos: 10 * MountItemNum, Ypos: 5, Width: 100, Height: 80 },
  ...{ RotateOnAcquire: 0, ToothNumbers: "", TextShowing: "", FontSize: 0, ...more },
});
/** An image beside the mount, a text, and three slots. */
const layout = layoutOf({
  ...{ MountNum: 7, Width: 400, Height: 200 },
  Items: [
    item(9, -1),
    item(3, 2),
    item(1, 1),
    item(4, 0, { TextShowing: "[NameFL]", FontSize: 20 }),
    item(2, 4, { ToothNumbers: "2,3" }),
  ],
});
const at = (key: number, from: Layout = layout) => from.slots.find((one) => one.key === key) as Slot;
const keys = (slots: readonly Slot[]) => slots.map(({ key }) => key);
const as = (key: number, change: Partial<Slot>): Layout => ({
  ...layout,
  slots: layout.slots.map((one) => (one.key === key ? { ...one, ...change } : one)),
});
const same = (text: string) => text;

test("an image beside the mount is no part of it, and the slots are numbered without gaps", () => {
  expect(keys(layout.slots)).toEqual([4, 1, 3, 2]);
  expect(layout.slots.map((one) => numberOf(layout.slots, one))).toEqual([0, 1, 2, 3]);
  const { Items, ...mount } = bodyOf(7, layout);
  expect(mount).toEqual({ MountNum: 7, Width: 400, Height: 200 });
  expect(Items.map(({ MountItemNum, ItemOrder }) => [MountItemNum, ItemOrder])).toEqual([
    [4, 0],
    [1, 1],
    [3, 2],
    [2, 3],
  ]);
});

test("a slot stays within the mount, and its corner too", () => {
  const { Xpos, Ypos } = movedTo(at(1), 1000, -50, layout);
  expect([Xpos, Ypos]).toEqual([300, 0]);
  // Larger than the mount: at its edge.
  expect(movedTo({ ...at(1), Width: 900 }, 50, 0, layout).Xpos).toBe(0);
  const { Width, Height } = sizedTo(at(1), 9999, -4, layout);
  expect([Width, Height]).toEqual([390, 1]);
});

test("a new one is as large as the last one, comes last, and is saved without a number", () => {
  const { layout: next, key } = withNew(layout);
  expect(at(key, next)).toMatchObject({ Xpos: 16, Ypos: 8, Width: 100, Height: 80 });
  expect(bodyOf(7, next).Items.at(-1)).toMatchObject({ ItemOrder: 4 });
  expect(bodyOf(7, next).Items.at(-1)).not.toHaveProperty("MountItemNum");
  expect(at(-1, withNew({ Width: 400, Height: 200, slots: [] }).layout)).toMatchObject({ Width: 100, Height: 50 });
});

test("the order goes up, down, and by clicks", () => {
  expect(keys(withStep(layout.slots, 3, -1))).toEqual([4, 3, 1, 2]);
  expect(withStep(layout.slots, 1, -1)).toBe(layout.slots);
  expect(withStep(layout.slots, 4, 1)).toBe(layout.slots);
  expect(keys(withOrder(layout.slots, [2, 3, 1]))).toEqual([4, 2, 3, 1]);
  // Stopped before the end: the others keep their order behind.
  expect(keys(withOrder(layout.slots, [2]))).toEqual([4, 2, 1, 3]);
});

test("what can't be saved says which one it is", () => {
  expect(faultOf(layout, layout, same)).toBeNull();
  expect(faultOf(as(3, { Xpos: -1 }), layout, same)).toMatch(/^Slot 2 is above or left of the mount/);
  expect(faultOf(as(3, { Height: 0 }), layout, same)).toMatch(/^Slot 2 is 1 to/);
  expect(faultOf(as(4, { FontSize: 0 }), layout, same)).toBe('The text "[NameFL]": please enter a font size.');
  expect(faultOf({ ...layout, Width: 20_001 }, layout, same)).toMatch(/^A mount is 1 to 20,000 wide/);
  // A text shows as the person may read it.
  expect(faultOf(as(4, { FontSize: 0 }), layout, () => "xx/xx/xxxx")).toContain('"xx/xx/xxxx"');
});

test("what stood outside before keeps nobody from the rest, until it is moved", () => {
  const before = as(3, { Ypos: -30 });
  const named = { ...before, slots: before.slots.map((one) => (one.key === 3 ? { ...one, ToothNumbers: "4" } : one)) };
  expect(faultOf(named, before, same)).toBeNull();
  const moved = { ...before, slots: before.slots.map((one) => (one.key === 3 ? { ...one, Ypos: -20 } : one)) };
  expect(faultOf(moved, before, same)).toMatch(/^Slot 2 is above/);
});

test("the warning counts only what can't be seen at all", () => {
  expect(isOutside(at(1), layout)).toBe(false);
  expect(isOutside({ ...at(1), Xpos: 399 }, layout)).toBe(true);
  expect(isOutside({ ...at(1), Ypos: 199 }, layout)).toBe(true);
});

test("who may not see a birth date can't have it filled in", () => {
  const both = { birthdate: true, ssn: true };
  expect(hiddenFieldFault("Born [birthdate]", both)).toMatch(/^This text names the birth date, which you may not see/);
  expect(hiddenFieldFault("[Birthdate_yyyyMMdd] [SSN]", both)).toContain(
    "the birth date and the Social Security number",
  );
  expect(hiddenFieldFault("Born [Birthdate]", { birthdate: false, ssn: true })).toBeNull();
  expect(hiddenFieldFault("[NameFL]", both)).toBeNull();
});
