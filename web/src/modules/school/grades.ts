// SPDX-License-Identifier: AGPL-3.0-or-later
// The names of classes and courses, and how the grades of an evaluation become one (FormEvaluationEdit:RecalculateGrades).
import type { Schemas } from "../../api/types";

export type Scale = Schemas["GradingScale"];
export type Grade = Schemas["GradingScaleItem"];
type ScaleType = NonNullable<Scale["ScaleType"]>;

export const classText = ({ GradYear, Descript }: Schemas["SchoolClass"]): string =>
  [GradYear, Descript].filter(Boolean).join(" - ");
export const courseText = ({ CourseID, Descript }: Schemas["SchoolCourse"]): string =>
  [CourseID, Descript].filter(Boolean).join(" ");

export const scaleWords: Readonly<Record<ScaleType, string>> = {
  PickList: "Pick list",
  Percentage: "Percentage",
  Weighted: "Weighted",
};

/** The program counts with 7 digits, so 11 / 3 is 3.666667 here too. */
export const shown = (number: number): string => String(Number(number.toPrecision(7)));
/** Nothing when it is no number. */
export function numberOf(text: string): number | null {
  const typed = text.trim();
  return /^-?(\d+\.?\d*|\.\d+)$/.test(typed) ? Number(typed) : null;
}

export interface Graded {
  GradingScaleNum: number | null;
  GradeNumber: number;
  MaxPointsPoss: number;
}
/** With their grades, by number. */
export type Scales = ReadonlyMap<number, Scale & { Items: readonly Grade[] }>;

/**
 * Of the rows whose scale is of the same kind as the evaluation's own. An average, for a pick list then the grade nearest to it; for points the
 * sum, of the points that there are. Rows that are a category count as the program counts them: each has the scale of its form, and the grade 0.
 */
export function overall(
  own: number | null,
  rows: readonly Graded[],
  scales: Scales,
): { number: number; showing: string } {
  const scale = scales.get(own ?? 0);
  const kind = scale?.ScaleType ?? "PickList";
  const counted = rows.filter((row) => scales.get(row.GradingScaleNum ?? 0)?.ScaleType === kind);
  const sum = counted.reduce((all, { GradeNumber }) => all + GradeNumber, 0);
  if (kind === "Weighted") {
    const most = counted.reduce((all, { MaxPointsPoss }) => all + MaxPointsPoss, 0);
    return { number: sum, showing: `${shown(sum)}/${shown(most)}` };
  }
  const average = counted.length > 0 ? sum / counted.length : 0;
  if (kind === "Percentage") return { number: average, showing: shown(average) };
  const [nearest] = (scale?.Items ?? []).toSorted(
    (one, other) => Math.abs((one.GradeNumber ?? 0) - average) - Math.abs((other.GradeNumber ?? 0) - average),
  );
  return { number: nearest?.GradeNumber ?? 0, showing: nearest?.GradeShowing ?? "" };
}

/** Whether somebody typed a number over it. */
export const isOverridden = (counted: number, stored: number): boolean =>
  Math.abs(counted - stored) > 0.00002 * Math.max(1, Math.abs(counted));

/** What is wrong with a grade that is typed. */
export function faultOfGrade(text: string, scale: (Scale & { Items: readonly Grade[] }) | undefined): string | null {
  const number = numberOf(text);
  if (number === null) return "A number";
  if (scale?.ScaleType === "PickList" && !scale.Items.some(({ GradeNumber }) => GradeNumber === number))
    return "None of the scale's grades";
  return null;
}

/**
 * Rows as a save takes them: all of them, as a row that isn't named is deleted, and of a stored one only what was changed. `key` is null for a
 * new one.
 */
export function rowsToSend<Row extends object, Key extends keyof Row>(
  before: readonly Row[],
  mine: readonly Row[],
  key: Key,
): Partial<Row>[] {
  return mine.map((row) => {
    const { [key]: number, ...rest } = row;
    const old = number ? before.find((one) => one[key] === number) : undefined;
    if (!old) return rest as unknown as Partial<Row>;
    const changed = (Object.keys(rest) as (keyof Row)[]).filter((name) => row[name] !== old[name]);
    return Object.fromEntries([[key, number], ...changed.map((name) => [name, row[name]])]) as Partial<Row>;
  });
}

/** What the Windows app proposes for a new student: four letters of the last name and one of the first. */
export const abbrOf = ({ LName, FName }: { LName: string; FName: string }): string =>
  LName.slice(0, 4) + FName.slice(0, 1);
