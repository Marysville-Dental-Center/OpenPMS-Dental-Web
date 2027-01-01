// SPDX-License-Identifier: AGPL-3.0-or-later
// What this page has asked the server and how long each took, as the browser measured it. Only the name of the operation is taken, never the
// address, in which a patient's number may stand.
import { PATHS } from "../../api/types";

const patterns = Object.entries(PATHS).map(([name, [, path]]) => ({
  name,
  fixed: path.replace(/\{\w+\}/g, "").length,
  parts: path.split("/"),
}));

/** The operations at this path, by name. Several share one: reading, changing and deleting a record. */
export function operationAt(pathname: string): string {
  if (!pathname.startsWith("/api/v1/"))
    return pathname.startsWith("/app/") ? "The web server itself" : "A file of the page";
  const given = pathname.slice("/api/v1".length).split("/");
  const fitting = patterns.filter(
    ({ parts }) =>
      parts.length === given.length &&
      parts.every((part, at) => part === given[at] || (part.startsWith("{") && given[at])),
  );
  const most = Math.max(...fitting.map(({ fixed }) => fixed));
  const names = fitting.filter(({ fixed }) => fixed === most).map(({ name }) => name);
  return names.length > 0 ? names.join(", ") : "Another operation";
}

export interface Measured {
  name: string;
  count: number;
  /** In milliseconds. */
  average: number;
  longest: number;
  /** Bytes as they came, packed; 0 where the browser doesn't say. */
  size: number;
}

export function summed(entries: readonly Pick<PerformanceResourceTiming, "name" | "duration" | "transferSize">[]) {
  const all = new Map<string, { count: number; total: number; longest: number; size: number }>();
  for (const { name, duration, transferSize } of entries) {
    const operation = operationAt(new URL(name, "http://localhost").pathname);
    // The line on which the server tells of changes stays open, so its time says nothing.
    if (name.includes("/app/events")) continue;
    const sum = all.get(operation) ?? { count: 0, total: 0, longest: 0, size: 0 };
    all.set(operation, {
      count: sum.count + 1,
      total: sum.total + duration,
      longest: Math.max(sum.longest, duration),
      size: sum.size + (transferSize ?? 0),
    });
  }
  return [...all]
    .map(
      ([name, { count, total, longest, size }]): Measured => ({
        name,
        count,
        average: Math.round(total / count),
        longest: Math.round(longest),
        size,
      }),
    )
    .sort((one, other) => other.longest - one.longest);
}

/** The times of several round trips of one small question. */
export function timesOf(times: readonly number[]) {
  const total = times.reduce((sum, one) => sum + one, 0);
  return {
    average: Math.round((total / times.length) * 10) / 10,
    least: Math.round(Math.min(...times) * 10) / 10,
    most: Math.round(Math.max(...times) * 10) / 10,
  };
}
