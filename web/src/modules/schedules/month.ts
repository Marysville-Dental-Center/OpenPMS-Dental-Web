// SPDX-License-Identifier: AGPL-3.0-or-later
// The calendar on paper: a row for each week, a cell for each day, as the page shows it (FormSchedule.pd_PrintPage).
import type { Day } from "../../ui/dates";
import type { Shown } from "../../ui/grid/arrange";
import { isHoliday, isTimed, minutesOf, type Row, spanText } from "./blocks";
import { monthAndDay, weekdayName } from "./days";
import type { Names } from "./people";

/** "EXAM 8 – 5", and its note on a line of its own. */
function linesOf(row: Row, names: Names): readonly string[] {
  const { ProvNum, EmployeeNum, ClinicNum, Note } = row;
  const person = ProvNum ? names.provider(ProvNum) : EmployeeNum ? names.employee(EmployeeNum) : null;
  if (!person) {
    const words = [names.clinic(ClinicNum), Note].filter(Boolean).join(": ");
    return [[isHoliday(row) && "Holiday", words].filter(Boolean).join(" ")];
  }
  const times = isTimed(row) && spanText(minutesOf(row.StartTime), minutesOf(row.StopTime));
  return [[person.name, times].filter(Boolean).join(" "), ...(Note ? [Note] : [])];
}

export function monthOnPaper(weeks: readonly (readonly Day[])[], rows: readonly Row[], names: Names): Shown {
  return {
    heads: (weeks[0] ?? []).map((day) => ({ id: weekdayName(day), head: weekdayName(day), isRight: false })),
    rows: weeks.map((week) => ({
      key: week[0] ?? "",
      cells: week.map((day) =>
        [monthAndDay(day), ...rows.filter((row) => row.SchedDate === day).flatMap((row) => linesOf(row, names))].join(
          "\n",
        ),
      ),
      isSum: false,
    })),
  };
}
