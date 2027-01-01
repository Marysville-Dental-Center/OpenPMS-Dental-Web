// SPDX-License-Identifier: AGPL-3.0-or-later
// The exams of a patient: which stand beside the one that is shown, what shows of them in gray, and what the list says.
import type { Schemas } from "../../api/types";
import { shortDate } from "../../ui/dates";
import { type Chart, chartOf, noChart, placesOf, withNumber } from "./chart";

export type Exam = Schemas["PerioChart"]["Exams"][number];

/** For what is read later, when another patient may be on the screen. */
export const whichExam = ({ ExamDate }: Pick<Exam, "ExamDate">, PatNum: number): string =>
  `${shortDate(ExamDate)} of patient #${PatNum}`;
export const numberOf = (exam: Exam): number => exam.PerioExamNum ?? 0;

/** Show previous exams, Show previous probing values. Without the first there is nothing for the second to show. */
export interface Previous {
  readonly exams: boolean;
  readonly probing: boolean;
}
/** So many rows of probing the chart has on each side, the exam that is shown among them. */
export const mostRows = 6;

/** The exams before the one that is shown, the oldest first. */
export function examsBefore(exams: readonly Exam[], shown: Exam): readonly Exam[] {
  const at = exams.findIndex((exam) => numberOf(exam) === numberOf(shown));
  return at < 0 ? [] : exams.slice(0, at);
}

export interface ProbingRow {
  readonly exam: Exam;
  /** Of the exam that is shown there is none: its numbers are the ones being typed. */
  readonly chart: Chart | null;
}
/** The rows of probing from the teeth outward: the earlier exams, the oldest first, then the one that is shown. */
export function probingRows(exams: readonly Exam[], shown: Exam, previous: Previous, rows = mostRows): ProbingRow[] {
  const before = previous.exams && previous.probing ? examsBefore(exams, shown).slice(-(rows - 1)) : [];
  return [...before.map((exam) => ({ exam, chart: chartOf(exam.Measures) })), { exam: shown, chart: null }];
}

/**
 * What stands in gray where the exam that is shown has no number yet, in all rows but probing: what the last exam with such a reading of the
 * tooth has there. A later exam counts as a whole reading, also where one of its sites is empty.
 */
export function grayOf(exams: readonly Exam[], shown: Exam, previous: Previous): Chart {
  if (!previous.exams) return noChart;
  let chart = noChart;
  for (const { Measures } of examsBefore(exams, shown))
    for (const reading of Measures) {
      if (reading.SequenceType === "Probing" || reading.SequenceType === "BleedSupPlaqCalc") continue;
      for (const { cell, value } of placesOf(reading)) chart = withNumber(chart, cell, value);
    }
  return chart;
}

/** Of several exams of a day the one made last is the last. That one opens. */
export const lastOf = (exams: readonly Exam[]): Exam | undefined => exams.at(-1);

/** After deleting: what now stands in its place, or the last one. */
export const afterDeleting = (exams: readonly Exam[], at: number): Exam | undefined => exams[at] ?? exams.at(-1);

const longest = 90;
/** The note in the list: five lines at most and 90 letters. The whole note stands in Exam Notes. */
export function shortNote(note: string): string {
  const lines = note.split("\n");
  if (note.length <= longest && lines.length <= 5) return note;
  const end = Math.min(longest, lines.length > 5 ? lines.slice(0, 5).join("\n").length : longest);
  return `${note.slice(0, end)}(...)`;
}

// ---- Date, provider and note --------------------------------------------------------------------------------------------------------

export type Described = Schemas["PerioExamUpdate"];
const describedBy = ["ExamDate", "ProvNum", "Note"] as const;

/** As a form begins with it. */
export const describedOf = ({ ExamDate, ProvNum, Note }: Exam) => ({
  ExamDate: ExamDate ?? null,
  ProvNum: ProvNum ?? null,
  Note: Note ?? "",
});

/** What is sent: only what somebody changed. Nothing changed, nothing is sent. */
export function changesOf(before: Described, now: Described): Described | null {
  const changed = describedBy.filter((field) => now[field] !== before[field]);
  return changed.length > 0 ? Object.fromEntries(changed.map((field) => [field, now[field]])) : null;
}
/** All of it is in the exam already. */
export const isIn = (changes: Described, exam: Exam): boolean => {
  const stored = describedOf(exam);
  return describedBy.every((field) => !(field in changes) || changes[field] === stored[field]);
};
/** What both have changed: then a person chooses. Where there is none, one's own changes can go again beside theirs. */
export const clashes = (before: Described, mine: Described, theirs: Described): readonly (keyof Described)[] =>
  describedBy.filter(
    (field) => mine[field] !== before[field] && theirs[field] !== before[field] && theirs[field] !== mine[field],
  );
