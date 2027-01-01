// SPDX-License-Identifier: AGPL-3.0-or-later
// The numbers at the side of a graph and the days below it.
import { type Day, parts as partsOf, shortDate } from "../../../ui/dates";
import type { Drawn } from "./series";
import type { By, Form, Values } from "./settings";

const whole = { notation: "compact", maximumFractionDigits: 1 } as const;
const compact = {
  money: new Intl.NumberFormat("en-US", { ...whole, style: "currency", currency: "USD", minimumFractionDigits: 0 }),
  count: new Intl.NumberFormat("en-US", whole),
};
const exact = {
  money: new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }),
  count: new Intl.NumberFormat("en-US"),
};
/** "$86K": at the side, and at the end of a line. */
export const shortValue = (value: number, values: Values): string => compact[values].format(value === 0 ? 0 : value);
/** "$86,120.50": where one looks closer. */
export const fullValue = (value: number, values: Values): string => exact[values].format(value === 0 ? 0 : value);

const isStack = (form: Form): boolean => form === "stacked" || form === "areas";

/** From the least to the most that is drawn. In a stack what is below 0 goes down from it. */
export function bounds({ parts, series }: Drawn, form: Form): { least: number; most: number } {
  const ends = parts.flatMap((_, at) => {
    const values = series.map((one) => one.values[at] ?? 0);
    if (!isStack(form)) return values;
    const sum = (some: readonly number[]) => some.reduce((total, one) => total + one, 0);
    return [sum(values.filter((one) => one > 0)), sum(values.filter((one) => one < 0))];
  });
  return ends.reduce((now, one) => ({ least: Math.min(now.least, one), most: Math.max(now.most, one) }), {
    least: 0,
    most: 0,
  });
}

/** Round numbers from below the least to above the most, 0 among them: about four steps. */
export function steps({ least, most }: { least: number; most: number }, values: Values): readonly number[] {
  const range = most - least || (values === "money" ? 100 : 4);
  const power = 10 ** Math.floor(Math.log10(range / 4));
  const step = [1, 2, 3, 5, 10, 20]
    .map((one) => one * power)
    .filter((one) => values === "money" || one >= 1)
    .find((one) => Math.ceil(most / one) - Math.floor(least / one) <= 4);
  const size = step ?? Math.max(range, 1);
  const from = Math.floor(least / size);
  const to = Math.max(Math.ceil(most / size), from + 1);
  // By whole numbers, so that a tenth is a tenth.
  return Array.from({ length: to - from + 1 }, (_, at) => Math.round((from + at) * size * 1000) / 1000);
}

const monthOnly = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
const monthYear = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const monthDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const date = (day: Day) => new Date(`${day}T00:00:00Z`);

/** Below the graph: short, with the year where it is another one than that of the label before. */
export function label(day: Day, before: Day | undefined, by: By): string {
  const { year } = partsOf(day);
  if (by === "years") return String(year);
  const isOther = before !== undefined && partsOf(before).year !== year;
  if (by === "months")
    return isOther ? `${monthOnly.format(date(day))} '${String(year).slice(2)}` : monthOnly.format(date(day));
  return isOther ? `${monthDay.format(date(day))} '${String(year).slice(2)}` : monthDay.format(date(day));
}
/** In the table and where one points: in full. */
export function partName(day: Day, by: By): string {
  if (by === "years") return day.slice(0, 4);
  if (by === "months") return monthYear.format(date(day));
  return by === "weeks" ? `Week of ${shortDate(day)}` : shortDate(day);
}

/** Every how manieth has a label, with so much room for each. */
export const every = (count: number, width: number, room: number): number =>
  Math.max(1, Math.ceil(count / Math.max(1, Math.floor(width / room))));
