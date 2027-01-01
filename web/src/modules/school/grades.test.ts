// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { faultOfGrade, isOverridden, numberOf, overall, rowsToSend, type Scales, shown } from "./grades";

const scales: Scales = new Map([
  [
    1,
    {
      GradingScaleNum: 1,
      ScaleType: "PickList",
      Items: [
        { GradeNumber: 4, GradeShowing: "A" },
        { GradeNumber: 3, GradeShowing: "B" },
        { GradeNumber: 0, GradeShowing: "F" },
      ],
    },
  ],
  [2, { GradingScaleNum: 2, ScaleType: "Percentage", Items: [] }],
  [3, { GradingScaleNum: 3, ScaleType: "Weighted", Items: [] }],
]);
const row = (GradingScaleNum: number, GradeNumber: number, MaxPointsPoss = 0) => ({
  GradingScaleNum,
  GradeNumber,
  MaxPointsPoss,
});

test("a pick list: the grade nearest to the average", () => {
  expect(overall(1, [row(1, 4), row(1, 4), row(1, 3)], scales)).toEqual({ number: 4, showing: "A" });
  // Halfway the first one of the list counts, as in the program.
  expect(overall(1, [row(1, 4), row(1, 3)], scales)).toEqual({ number: 4, showing: "A" });
  expect(overall(1, [], scales)).toEqual({ number: 0, showing: "F" });
});

test("percent: the average of the rows in percent only", () => {
  expect(overall(2, [row(2, 90), row(2, 85), row(2, 90), row(1, 4)], scales).showing).toBe("88.33333");
});

test("points: the sum, of all there are", () => {
  expect(overall(3, [row(3, 7.5, 10), row(3, 4, 5)], scales)).toEqual({ number: 11.5, showing: "11.5/15" });
});

test("numbers as they are typed and shown", () => {
  expect([numberOf("3.5"), numberOf(" 4 "), numberOf("-1"), numberOf("x"), numberOf("")]).toEqual([
    3.5,
    4,
    -1,
    null,
    null,
  ]);
  expect(shown(11 / 3)).toBe("3.666667");
  expect([isOverridden(3.666667, 11 / 3), isOverridden(3.6, 3.7)]).toEqual([false, true]);
  expect(faultOfGrade("3.5", scales.get(1))).toBe("None of the scale's grades");
  expect([faultOfGrade("3", scales.get(1)), faultOfGrade("88", scales.get(2))]).toEqual([null, null]);
});

test("rows are all named, and of one that is stored only what was changed goes", () => {
  const before = [
    { Num: 1, Name: "a", Note: "" },
    { Num: 2, Name: "b", Note: "" },
  ];
  const mine = [
    { Num: 2, Name: "b", Note: "x" },
    { Num: null, Name: "c", Note: "" },
  ];
  expect(rowsToSend<{ Num: number | null; Name: string; Note: string }, "Num">(before, mine, "Num")).toEqual([
    { Num: 2, Note: "x" },
    { Name: "c", Note: "" },
  ]);
});
