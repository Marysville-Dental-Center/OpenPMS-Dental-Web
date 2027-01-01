// SPDX-License-Identifier: AGPL-3.0-or-later
// A day with its time, in two fields side by side. Without a time it is the beginning of the day.
import { useState } from "react";
import { useTimeAt } from "../../app/clock";
import { DateField } from "../../ui/DateField";
import { type Day, timeText } from "../../ui/dates";
import { TextField } from "../../ui/Field";
import { readTime } from "../../ui/times";
import styles from "./Tasks.module.css";
import { dayOf, minutesOf } from "./times";

export function TimeField({
  label,
  value,
  readOnly = false,
  onChange,
}: {
  label: string;
  /** As the API writes it, or null for none. */
  value: string | null;
  readOnly?: boolean;
  /** With each letter: the time so far, and whether it can't be read yet. */
  onChange: (value: string | null, isUnread: boolean) => void;
}) {
  const timeAt = useTimeAt();
  const [given, setGiven] = useState(value);
  const [day, setDay] = useState<Day | null>(dayOf(value) || null);
  const [isDayUnread, setDayUnread] = useState(false);
  const [time, setTime] = useState(value ? timeText(minutesOf(value)) : "");
  const [isLeft, setLeft] = useState(true);
  if (value !== given) {
    setGiven(value);
    setDay(dayOf(value) || null);
    setTime(value ? timeText(minutesOf(value)) : "");
  }
  const take = (nextDay: Day | null, isUnread: boolean, nextTime: string) => {
    const read = readTime(nextTime);
    // A time alone is no time.
    const isWrong = isUnread || read.fault !== null || (nextDay === null && nextTime.trim() !== "");
    const next = nextDay && read.fault === null ? timeAt(nextDay, read.value ?? 0) : null;
    setGiven(next);
    onChange(next, isWrong);
  };
  return (
    <div className={styles.time}>
      <DateField
        label={label}
        value={day}
        readOnly={readOnly}
        onChange={(next, fault) => {
          setDay(next);
          setDayUnread(fault !== null);
          take(next, fault !== null, time);
        }}
      />
      <TextField
        label={`Time of ${label}`}
        labelHidden
        letters={9}
        value={time}
        readOnly={readOnly}
        fault={isLeft ? readTime(time).fault : null}
        onChange={(next) => {
          setLeft(false);
          setTime(next);
          take(day, isDayUnread, next);
        }}
        onBlur={() => {
          setLeft(true);
          const { value: minutes } = readTime(time);
          if (minutes !== null) setTime(timeText(minutes));
        }}
      />
    </div>
  );
}
