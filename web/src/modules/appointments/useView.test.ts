// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { BookLists } from "./book/answers";
import { hasNone, viewOf } from "./useView";

const lists = (views: readonly number[], withoutNone = false) =>
  ({
    ApptViews: views.map((ApptViewNum, at) => ({ ApptViewNum, ItemOrder: -at })),
    Prefs: [{ PrefName: "EnterpriseNoneApptViewDefaultDisabled", ValueString: withoutNone ? "1" : "0" }],
  }) as unknown as BookLists;

test("the address counts before the last view, and only what there is", () => {
  expect(viewOf(lists([1, 2, 3]), 2, 1)).toBe(2);
  expect(viewOf(lists([1, 2, 3]), 99, 1)).toBe(1);
  expect(viewOf(lists([1, 2, 3]), undefined, 99)).toBe(3);
  expect(viewOf(lists([1, 2, 3]))).toBe(3);
});

test("none is a choice, except where the practice has taken it out, and all there is without views", () => {
  expect(viewOf(lists([1]), 0)).toBe(0);
  expect(viewOf(lists([1], true), 0)).toBe(1);
  expect(viewOf(lists([], true), 7)).toBe(0);
  expect([hasNone(lists([1])), hasNone(lists([1], true)), hasNone(lists([], true))]).toEqual([true, false, true]);
});
