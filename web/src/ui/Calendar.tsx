// SPDX-License-Identifier: AGPL-3.0-or-later
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Button } from "./Button";
import styles from "./Calendar.module.css";
import { addDays, addMonths, type Day, longDate, monthName, parts, useToday, weekday } from "./dates";
import { Icon } from "./Icon";

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const weeks = [0, 1, 2, 3, 4, 5];

/**
 * One month. Arrow keys move by day and week, Page Up and Page Down by month, Enter chooses. A click on the month's name opens months and
 * years.
 */
export function Calendar({
  day,
  onChoose,
  onClear,
  focus,
}: {
  day: Day | null;
  onChoose: (day: Day) => void;
  /** Without it there is no Clear: the field needs a date. */
  onClear?: (() => void) | undefined;
  focus?: boolean;
}) {
  const [isFar, setFar] = useState(false);
  const today = useToday();
  const [shown, setShown] = useState(day ?? today);
  const [given, setGiven] = useState(day);
  const grid = useRef<HTMLTableElement>(null);
  const byKey = useRef(focus ?? false);
  if (day !== given) {
    setGiven(day);
    if (day) setShown(day);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: the days come back when the years go
  useEffect(() => {
    if (byKey.current) grid.current?.querySelector<HTMLElement>(`[data-day="${shown}"]`)?.focus();
    byKey.current = false;
  }, [shown, isFar]);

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
        <button type="button" className={styles.month} aria-expanded={isFar} onClick={() => setFar(!isFar)}>
          <span aria-live="polite">{monthName(shown)}</span>
          <Icon name={isFar ? "up" : "down"} />
        </button>
        <Button kind="subtle" icon="left" iconOnly onPress={() => setShown(addMonths(shown, -1))}>
          Month back
        </Button>
        <Button kind="subtle" icon="right" iconOnly onPress={() => setShown(addMonths(shown, 1))}>
          Month ahead
        </Button>
      </div>
      {isFar && (
        <Far
          shown={shown}
          onShow={setShown}
          onDone={() => {
            byKey.current = true;
            setFar(false);
          }}
        />
      )}
      <table hidden={isFar} ref={grid} aria-label={monthName(shown)} onKeyDown={move}>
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
      <div className={styles.foot}>
        <button type="button" onClick={() => onChoose(today)}>
          Today
        </button>
        {onClear && (
          <button type="button" onClick={onClear}>
            Clear
          </button>
        )}
        <span>or type it</span>
      </div>
    </div>
  );
}

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** So many years stand there at once. */
const some = 8;

/** Months and years, for what is far away: a birth date. */
function Far({ shown, onShow, onDone }: { shown: Day; onShow: (day: Day) => void; onDone: () => void }) {
  const { year, month } = parts(shown);
  const first = year - (year % some);
  return (
    <div className={styles.far}>
      <div className={styles.head}>
        <strong className={styles.name}>Year</strong>
        <Button kind="subtle" icon="left" iconOnly onPress={() => onShow(addMonths(shown, -12 * some))}>
          Earlier years
        </Button>
        <Button kind="subtle" icon="right" iconOnly onPress={() => onShow(addMonths(shown, 12 * some))}>
          Later years
        </Button>
      </div>
      <div className={styles.many}>
        {Array.from({ length: some }, (_, index) => first + index).map((one) => (
          <button
            key={one}
            type="button"
            className={styles.day}
            aria-pressed={one === year}
            onClick={() => onShow(addMonths(shown, (one - year) * 12))}
          >
            {one}
          </button>
        ))}
      </div>
      <strong className={styles.name}>Month</strong>
      <div className={styles.many}>
        {months.map((name, index) => (
          <button
            key={name}
            type="button"
            className={styles.day}
            aria-pressed={index + 1 === month}
            onClick={() => {
              onShow(addMonths(shown, index + 1 - month));
              onDone();
            }}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}
