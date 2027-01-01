// SPDX-License-Identifier: AGPL-3.0-or-later
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Button } from "./Button";
import styles from "./Calendar.module.css";
import { addDays, addMonths, type Day, longDate, monthName, parts, useToday, weekday } from "./dates";

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const weeks = [0, 1, 2, 3, 4, 5];

/** One month. Arrow keys move by day and week, Page Up and Page Down by month, Enter chooses. */
export function Calendar({ day, onChoose, focus }: { day: Day | null; onChoose: (day: Day) => void; focus?: boolean }) {
  const today = useToday();
  const [shown, setShown] = useState(day ?? today);
  const [given, setGiven] = useState(day);
  const grid = useRef<HTMLTableElement>(null);
  const byKey = useRef(focus ?? false);
  if (day !== given) {
    setGiven(day);
    if (day) setShown(day);
  }

  useEffect(() => {
    if (byKey.current) grid.current?.querySelector<HTMLElement>(`[data-day="${shown}"]`)?.focus();
    byKey.current = false;
  }, [shown]);

  const move = (event: KeyboardEvent) => {
    const to: Record<string, () => Day> = {
      ArrowLeft: () => addDays(shown, -1),
      ArrowRight: () => addDays(shown, 1),
      ArrowUp: () => addDays(shown, -7),
      ArrowDown: () => addDays(shown, 7),
      PageUp: () => addMonths(shown, -1),
      PageDown: () => addMonths(shown, 1),
      Home: () => addDays(shown, -weekday(shown)),
      End: () => addDays(shown, 6 - weekday(shown)),
    };
    const next = to[event.key];
    if (!next) return;
    event.preventDefault();
    byKey.current = true;
    setShown(next());
  };

  const first = addDays(shown, 1 - parts(shown).day);
  const start = addDays(first, -weekday(first));
  return (
    <div className={styles.calendar}>
      <div className={styles.head}>
        <Button kind="subtle" icon="left" iconOnly onPress={() => setShown(addMonths(shown, -1))}>
          Month back
        </Button>
        <span className={styles.month} aria-live="polite">
          {monthName(shown)}
        </span>
        <Button kind="subtle" icon="right" iconOnly onPress={() => setShown(addMonths(shown, 1))}>
          Month ahead
        </Button>
      </div>
      <table ref={grid} aria-label={monthName(shown)} onKeyDown={move}>
        <thead>
          <tr>
            {weekdays.map((name) => (
              <th key={name} scope="col" abbr={name}>
                {name.slice(0, 2)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week}>
              {weekdays.map((name, index) => {
                const at = addDays(start, week * 7 + index);
                const isOther = at.slice(0, 7) !== shown.slice(0, 7);
                return (
                  <td key={name}>
                    <button
                      type="button"
                      data-day={at}
                      tabIndex={at === shown ? 0 : -1}
                      className={`${styles.day} ${isOther ? styles.other : ""} ${at === today ? styles.today : ""}`}
                      aria-pressed={at === day}
                      aria-current={at === today ? "date" : undefined}
                      aria-label={longDate(at)}
                      onClick={() => onChoose(at)}
                    >
                      {parts(at).day}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <Button kind="subtle" onPress={() => onChoose(today)}>
        Today
      </Button>
    </div>
  );
}
