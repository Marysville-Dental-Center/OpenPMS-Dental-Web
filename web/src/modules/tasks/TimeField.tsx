// SPDX-License-Identifier: AGPL-3.0-or-later
// A day with its time, in two fields side by side. Without a time it is the beginning of the day.
import { useState } from "react";
import { useApi } from "../../app/data";
import { DateField } from "../../ui/DateField";
import { type Day, timeText } from "../../ui/dates";
import { TextField } from "../../ui/Field";
import styles from "./Tasks.module.css";
import { dayOf, minutesOf, readTime, timeAt } from "./times";

export const useZone = (): string | undefined => useApi("getCapabilities", {}).data?.data.TimeZone;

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
  const zone = useZone();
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
    const minutes = nextTime.trim() ? readTime(nextTime) : 0;
    // A time alone is no time.
    const isWrong = isUnread || minutes === null || (nextDay === null && nextTime.trim() !== "");
    const next = nextDay && minutes !== null ? timeAt(nextDay, minutes, zone) : null;
    setGiven(next);
    onChange(next, isWrong);
  };
  const isTimeWrong = time.trim() !== "" && readTime(time) === null;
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
        fault={isLeft && isTimeWrong ? "Invalid time." : null}
        onChange={(next) => {
          setLeft(false);
          setTime(next);
          take(day, isDayUnread, next);
        }}
        onBlur={() => {
          setLeft(true);
          const minutes = readTime(time);
          if (minutes !== null) setTime(timeText(minutes));
        }}
      />
    </div>
  );
}
