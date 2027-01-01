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
  expect(viewOf(lists([1, 2, 3]), 0, 2, 1)).toBe(2);
  expect(viewOf(lists([1, 2, 3]), 0, 99, 1)).toBe(1);
  expect(viewOf(lists([1, 2, 3]), 0, undefined, 99)).toBe(3);
  expect(viewOf(lists([1, 2, 3]), 0)).toBe(3);
});

test("none is a choice, except where the practice has taken it out, and all there is without views", () => {
  expect(viewOf(lists([1]), 0, 0)).toBe(0);
  expect(viewOf(lists([1], true), 0, 0)).toBe(1);
  expect(viewOf(lists([], true), 0, 7)).toBe(0);
  expect([hasNone(lists([1])), hasNone(lists([1], true)), hasNone(lists([], true))]).toEqual([true, false, true]);
});

test("with clinics the views are those of the clinic one works in, and no clinic has its own", () => {
  const withClinics = {
    ApptViews: [
      { ApptViewNum: 1, ItemOrder: 0, ClinicNum: null },
      { ApptViewNum: 2, ItemOrder: 1, ClinicNum: 7 },
    ],
    Prefs: [{ PrefName: "EasyNoClinics", ValueString: "0" }],
  } as unknown as BookLists;
  expect(viewOf(withClinics, 7)).toBe(2);
  expect(viewOf(withClinics, 0)).toBe(1);
  // The view of another clinic in the address isn't there.
  expect(viewOf(withClinics, 7, 1)).toBe(2);
});
