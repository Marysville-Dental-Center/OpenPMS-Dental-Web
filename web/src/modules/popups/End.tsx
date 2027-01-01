// SPDX-License-Identifier: AGPL-3.0-or-later
// From when on a popup doesn't come up any more: a day with its time, or never.
import { useState } from "react";
import { useInPractice, useNow, useTimeAt } from "../../app/clock";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { addDays, type Day, shortDate, timeText } from "../../ui/dates";
import { TextField } from "../../ui/Field";
import { dayLong, readTime, timeFrom } from "../../ui/times";
import styles from "./Popups.module.css";

/** The time after so many minutes from now, as the API wants it. */
export function useEnd(): (minutes: number) => string {
  const now = useNow();
  const timeAt = useTimeAt();
  return (minutes) => {
    const all = now.minutes + minutes;
    return timeAt(addDays(now.day, Math.floor(all / dayLong)), all % dayLong);
  };
}

/** "01/12/2027 9:30 AM", by the clocks of the practice. */
export function useMoment(): (time: string) => string {
  const inPractice = useInPractice();
  return (time) => {
    const { day, minutes } = inPractice(time);
    return `${shortDate(day)} ${timeText(minutes)}`;
  };
}

const timeOf = (value: string | null) => {
  const minutes = timeFrom(value);
  return minutes === null ? "" : timeText(minutes);
};

export function End({
  value,
  readOnly,
  onChange,
}: {
  value: string | null;
  readOnly: boolean;
  onChange: (value: string | null, isUnread: boolean) => void;
}) {
  const timeAt = useTimeAt();
  const endAfter = useEnd();
  const [day, setDay] = useState<Day | null>(value?.slice(0, 10) ?? null);
  const [isDayUnread, setDayUnread] = useState(false);
  const [time, setTime] = useState(timeOf(value));
  const [isLeft, setLeft] = useState(true);
  const take = (nextDay: Day | null, isUnread: boolean, nextTime: string) => {
    const read = readTime(nextTime);
    const isWrong = isUnread || read.fault !== null || (nextDay === null && nextTime.trim() !== "");
    onChange(nextDay && read.fault === null ? timeAt(nextDay, read.value ?? 0) : null, isWrong);
  };
  const setNow = () => {
    const now = endAfter(0);
    setDay(now.slice(0, 10));
    setDayUnread(false);
    setTime(timeOf(now));
    onChange(now, false);
  };
  return (
    <>
      <div className={styles.time}>
        <DateField
          label="Disabled from"
          value={day}
          readOnly={readOnly}
          onChange={(next, fault) => {
            setDay(next);
            setDayUnread(fault !== null);
            take(next, fault !== null, time);
          }}
        />
        <TextField
          label="At"
          letters={9}
          value={time}
          readOnly={readOnly}
          fault={isLeft ? readTime(time).fault : null}
          onBlur={() => setLeft(true)}
          onChange={(next) => {
            setLeft(false);
            setTime(next);
            take(day, isDayUnread, next);
          }}
        />
        {!readOnly && <Button onPress={setNow}>Now</Button>}
      </div>
      <p className={styles.quiet}>Without a day it comes up always.</p>
    </>
  );
}
