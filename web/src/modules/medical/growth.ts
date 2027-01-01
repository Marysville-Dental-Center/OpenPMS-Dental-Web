// SPDX-License-Identifier: AGPL-3.0-or-later
// Where the vital signs of a child stand on the growth chart (FormEhrGrowthCharts): the age from 2 to 20 years across, inches or pounds upward.
import type { Day } from "../../ui/dates";
import type { Vitals } from "./history";

export const ages = { from: 2, to: 20 };
export interface Scale {
  title: string;
  unit: string;
  most: number;
  /** A line at each of these, a stronger one with its number at each of those. */
  step: number;
  strong: number;
  of: (one: Vitals) => number;
}
export const scales: readonly Scale[] = [
  { title: "Height", unit: "in", most: 76, step: 2, strong: 12, of: (one) => one.Height ?? 0 },
  { title: "Weight", unit: "lbs", most: 230, step: 10, strong: 20, of: (one) => one.Weight ?? 0 },
];

/** In years, with the part of the year that is over. */
export function ageAt(birthdate: Day, day: Day): number {
  const [year = 0, month = 1, date = 1] = birthdate.split("-").map(Number);
  const at = Date.parse(`${day}T00:00:00Z`);
  const birthday = (years: number) => Date.UTC(year + years, month - 1, date);
  let years = Number(day.slice(0, 4)) - year;
  if (birthday(years) > at) years -= 1;
  return years + (at - birthday(years)) / (birthday(years + 1) - birthday(years));
}

export interface Point {
  key: number;
  day: Day;
  age: number;
  value: number;
}
/** `left`: how many exams have a value that isn't on this chart, by the age or by its size. One without a value is none. */
export function pointsOf(
  exams: readonly Vitals[],
  birthdate: Day,
  { of, most }: Scale,
): { points: Point[]; left: number } {
  const all = exams
    .flatMap((one) =>
      one.DateTaken && of(one) > 0
        ? [{ key: one.VitalsignNum ?? 0, day: one.DateTaken, age: ageAt(birthdate, one.DateTaken), value: of(one) }]
        : [],
    )
    .sort((one, other) => one.age - other.age);
  const points = all.filter(({ age, value }) => age >= ages.from && age <= ages.to && value <= most);
  return { points, left: all.length - points.length };
}
