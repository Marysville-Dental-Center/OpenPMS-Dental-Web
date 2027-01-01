// SPDX-License-Identifier: AGPL-3.0-or-later
// Under the teeth: one step for each day on which something was planned, entered or done. Play goes through them from the first to today.
import { useEffect, useId, useState } from "react";
import { Button } from "../../ui/Button";
import { type Day, shortDate } from "../../ui/dates";
import styles from "./Chart.module.css";
import { paceOf, stepAfter } from "./time";

/** More marks than these would be a line of their own. */
const mostMarks = 40;

export function TimeSlider({
  days,
  day,
  today,
  isLarge,
  onDay,
}: {
  days: readonly Day[];
  day: Day;
  today: Day;
  isLarge: boolean;
  onDay: (day: Day) => void;
}) {
  const marks = useId();
  const [isPlaying, setPlaying] = useState(false);
  const at = days.indexOf(day);
  const [first] = days;
  useEffect(() => {
    if (!isPlaying) return;
    const next = stepAfter(at, days.length);
    if (next === null) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => onDay(days[next] as Day), paceOf(days.length));
    return () => clearTimeout(timer);
  }, [isPlaying, at, days, onDay]);
  const play = () => {
    if (!isPlaying && at === days.length - 1 && first) onDay(first);
    setPlaying(!isPlaying);
  };
  return (
    <div className={styles.slider}>
      <Button
        kind="subtle"
        onPress={play}
        {...(days.length < 2 && { why: "There is only one day yet." })}
        aria={{ "aria-label": isPlaying ? "Stop" : "Play the days one after the other" }}
      >
        {isPlaying ? "Stop" : "Play"}
      </Button>
      {isLarge && first && first !== today && <span className={styles.begin}>{shortDate(first)}</span>}
      <input
        type="range"
        aria-label="The teeth as they were on"
        min={0}
        max={days.length - 1}
        value={at}
        aria-valuetext={shortDate(day)}
        {...(days.length <= mostMarks && { list: marks })}
        onChange={(event) => {
          setPlaying(false);
          onDay(days[Number(event.target.value)] ?? today);
        }}
      />
      {days.length <= mostMarks && (
        <datalist id={marks}>
          {days.map((one, index) => (
            <option key={one} value={index} />
          ))}
        </datalist>
      )}
      {day === today ? (
        <output>Today</output>
      ) : (
        <span className={styles.then}>
          <output>{shortDate(day)}</output>
          {isLarge && (
            <Button
              kind="subtle"
              onPress={() => {
                setPlaying(false);
                onDay(today);
              }}
            >
              Today
            </Button>
          )}
        </span>
      )}
    </div>
  );
}
