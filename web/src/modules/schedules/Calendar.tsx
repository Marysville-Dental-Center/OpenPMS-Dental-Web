// SPDX-License-Identifier: AGPL-3.0-or-later
// The weeks with who works when: a day in each cell, which opens with a click or Enter. Arrow keys go from day to day.
import { type KeyboardEvent, useMemo, useRef } from "react";
import { type Day, longDate, monthName, useToday, weekday } from "../../ui/dates";
import { Mark } from "../../ui/Mark";
import { fullSpan, isHoliday, isTimed, minutesOf, type Row, spanText } from "./blocks";
import type { Names } from "./people";
import styles from "./Schedules.module.css";

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** "Jan 4" */
const monthAndDay = (day: Day) => `${monthName(day).slice(0, 3)} ${Number(day.slice(8))}`;

export function Calendar({
  weeks,
  from,
  to,
  rows,
  names,
  opened,
  isOld,
  onOpen,
}: {
  weeks: readonly (readonly Day[])[];
  /** What was asked for; the other days of the first and the last week are paler. */
  from: Day;
  to: Day;
  rows: readonly Row[];
  names: Names;
  opened: Day | null;
  isOld: boolean;
  onOpen: (day: Day) => void;
}) {
  const today = useToday();
  const table = useRef<HTMLTableElement>(null);
  const days = useMemo(() => {
    const found = new Map<Day, Row[]>();
    for (const row of rows) {
      const own = found.get(row.SchedDate);
      if (own) own.push(row);
      else found.set(row.SchedDate, [row]);
    }
    return found;
  }, [rows]);
  const shown = weeks.flat();
  /** One of them is on the way of the Tab key: the open one, today, or the first. */
  const first = opened && shown.includes(opened) ? opened : shown.includes(today) ? today : shown[0];

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, day: Day) => {
    const columns = weeks[0]?.length ?? 1;
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns };
    const step = steps[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = shown[shown.indexOf(day) + step];
    if (next) table.current?.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus();
  };
  return (
    <div className={`${styles.calendar} ${isOld ? styles.old : ""}`} aria-busy={isOld}>
      <table ref={table} aria-label="Schedules">
        <thead>
          <tr>
            {weeks[0]?.map((day) => (
              <th key={day} scope="col">
                {weekdays[weekday(day)]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((day) => {
                const isOutside = day < from || day > to;
                const isNamed = day.slice(0, 7) !== shown[shown.indexOf(day) - 1]?.slice(0, 7);
                return (
                  // biome-ignore lint/a11y/useKeyWithClickEvents: the button in it has the keys
                  <td
                    key={day}
                    className={`${day === opened ? styles.open : ""} ${isOutside ? styles.outside : ""}`}
                    onClick={() => onOpen(day)}
                  >
                    <button
                      type="button"
                      data-day={day}
                      tabIndex={day === first ? 0 : -1}
                      className={`${styles.day} ${day === today ? styles.today : ""}`}
                      aria-label={`${longDate(day)}${day === today ? ", today" : ""}`}
                      aria-current={day === today ? "date" : undefined}
                      onKeyDown={(event) => onKeyDown(event, day)}
                    >
                      {isNamed ? monthAndDay(day) : Number(day.slice(8))}
                      {day === today && " Today"}
                    </button>
                    <Lines rows={days.get(day) ?? []} names={names} />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Lines({ rows, names }: { rows: readonly Row[]; names: Names }) {
  if (rows.length === 0) return null;
  return (
    <ul className={styles.lines}>
      {rows.map((row, at) => {
        const { ProvNum, EmployeeNum, ClinicNum, Note } = row;
        const person = ProvNum ? names.provider(ProvNum) : EmployeeNum ? names.employee(EmployeeNum) : null;
        const [start, stop] = [minutesOf(row.StartTime), minutesOf(row.StopTime)];
        // The server gives these rows no number, and two can be alike but for their note: their place tells them apart.
        const key = `${at} ${ProvNum} ${EmployeeNum} ${row.StartTime}`;
        if (!person)
          return (
            <li key={key}>
              {isHoliday(row) && <Mark kind="accent">Holiday</Mark>}{" "}
              <span className={styles.note}>{[names.clinic(ClinicNum), Note].filter(Boolean).join(": ")}</span>
            </li>
          );
        return (
          <li key={key}>
            <div className={styles.line}>
              {ProvNum && (
                <i className={styles.dot} style={person.color ? { backgroundColor: person.color } : undefined} />
              )}
              <span className={styles.who}>{person.name}</span>
              {isTimed(row) && (
                <span className={styles.time}>
                  <span aria-hidden="true">{spanText(start, stop)}</span>
                  <span className="only-read">{fullSpan(start, stop)}</span>
                </span>
              )}
            </div>
            {Note && <div className={styles.note}>{Note}</div>}
          </li>
        );
      })}
    </ul>
  );
}
