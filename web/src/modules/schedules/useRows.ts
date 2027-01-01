// SPDX-License-Identifier: AGPL-3.0-or-later
// The hours and notes of a long time for the numbers of a copy: the server gives 1,100 days at a time.
import { useMemo } from "react";
import { useApi } from "../../app/data";
import { addDays, type Day } from "../../ui/dates";
import type { Row } from "./blocks";
import type { Scope } from "./effect";

const most = 1_100;
/** Both ends count. Nothing when the time is over. */
const partOf = (from: Day, to: Day, at: number): { DateFrom: Day; DateTo: Day } | null => {
  const first = addDays(from, at * most);
  const last = addDays(first, most - 1);
  return first > to ? null : { DateFrom: first, DateTo: last < to ? last : to };
};
const never = { DateFrom: "2000-01-01", DateTo: "2000-01-01" };

/** All of `scope`'s people and every note and holiday, whatever is ticked: what stays has to be known too. */
export function useRows(ranges: readonly { from: Day; to: Day }[], scope: Scope, isOn: boolean) {
  const [one, two] = ranges;
  const parts = [
    one ? partOf(one.from, one.to, 0) : null,
    two ? partOf(two.from, two.to, 0) : null,
    two ? partOf(two.from, two.to, 1) : null,
  ];
  const inputsOf = (part: (typeof parts)[number]) => ({
    Query: {
      ...(part ?? never),
      ProvNums: [...scope.ProvNums],
      EmployeeNums: [...scope.EmployeeNums],
      WithPracticeNotes: true,
      WithClinicNotes: true,
      ClinicNum: scope.ClinicNum,
    },
  });
  const [a, b, c] = parts;
  const first = useApi("getScheduleMonth", inputsOf(a ?? null), { isOn: isOn && Boolean(a) });
  const second = useApi("getScheduleMonth", inputsOf(b ?? null), { isOn: isOn && Boolean(b) });
  const third = useApi("getScheduleMonth", inputsOf(c ?? null), { isOn: isOn && Boolean(c) });
  const asked = [a && first, b && second, c && third].filter((each) => each !== null && each !== undefined);
  const answers = asked.map((each) => each.data?.data.Items);
  // A day may be in two ranges, as when a week goes onto the next ones of a month that is shown: each day counts once.
  const rows = useMemo(() => {
    if (!isOn || answers.some((each) => each === undefined)) return undefined;
    const seen = new Set<Day>();
    const all: Row[] = [];
    for (const each of answers as Row[][]) {
      const own = each.filter((row) => !seen.has(row.SchedDate));
      for (const row of own) all.push(row);
      for (const row of own) seen.add(row.SchedDate);
    }
    return all;
  }, [isOn, ...answers, answers.some, answers]);
  return {
    rows,
    error: asked.find((each) => each.error && !each.data)?.error ?? null,
    refetch: () => {
      for (const each of asked) void each.refetch();
    },
  };
}
