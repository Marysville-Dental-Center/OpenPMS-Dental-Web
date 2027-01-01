// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: exams with invented numbers.

import type { Reading } from "./chart";
import type { Exam } from "./exams";

/** Six values of a tooth in the order MB, B, DB, ML, L, DL. */
export const reading = (
  SequenceType: Reading["SequenceType"],
  IntTooth: number,
  ...[MBvalue = -1, Bvalue = -1, DBvalue = -1, MLvalue = -1, Lvalue = -1, DLvalue = -1]: number[]
): Reading => ({ SequenceType, IntTooth, ToothValue: -1, MBvalue, Bvalue, DBvalue, MLvalue, Lvalue, DLvalue });
export const mobility = (IntTooth: number, ToothValue: number): Reading => ({
  ...reading("Mobility", IntTooth),
  ToothValue,
});

export const exam = (
  PerioExamNum: number,
  ExamDate: string,
  Measures: Reading[] = [],
  more: Partial<Exam> = {},
): Exam => ({
  PerioExamNum,
  PatNum: 912,
  ExamDate,
  ProvNum: 7,
  DateTMeasureEdit: `${ExamDate}T09:00:00-08:00`,
  Note: "",
  Measures,
  SkippedTeeth: [],
  ETag: `"${PerioExamNum}.1"`,
  ...more,
});
