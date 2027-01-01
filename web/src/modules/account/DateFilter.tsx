// SPDX-License-Identifier: AGPL-3.0-or-later
// The days whose entries show. It applies when a date stands; while one of the two is none, nothing changes.
import { useState } from "react";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { type Day, useToday } from "../../ui/dates";
import styles from "./Account.module.css";
import { type Dates, ranges } from "./view";

interface Typed {
  value: Day | null;
  fault: string | null;
}

export function DateFilter({ from, to, onChange }: Dates & { onChange: (dates: Dates) => void }) {
  const [count, setCount] = useState(0);
  const today = useToday();
  return (
    <div className={styles.filter}>
      {/* Chosen dates from elsewhere, and a button, take the place of what was typed. */}
      <TwoDates key={`${from} ${to} ${count}`} from={from} to={to} onChange={onChange} />
      {ranges.map(({ name, of }) => {
        const dates = of(today);
        return (
          <Button
            key={name}
            kind="subtle"
            pressed={dates.from === from && dates.to === to}
            onPress={() => {
              setCount(count + 1);
              onChange(dates);
            }}
          >
            {name}
          </Button>
        );
      })}
    </div>
  );
}

function TwoDates({ from, to, onChange }: Dates & { onChange: (dates: Dates) => void }) {
  const [start, setStart] = useState<Typed>({ value: from, fault: null });
  const [end, setEnd] = useState<Typed>({ value: to, fault: null });
  const done = (dates: Dates) => {
    if (start.fault === null && end.fault === null) onChange(dates);
  };
  return (
    <>
      <DateField
        label="Start Date"
        value={start.value}
        fault={start.fault}
        onChange={(value, fault) => setStart({ value, fault })}
        onDone={(value) => done({ from: value, to: end.value })}
      />
      <DateField
        label="End Date"
        value={end.value}
        fault={end.fault}
        onChange={(value, fault) => setEnd({ value, fault })}
        onDone={(value) => done({ from: start.value, to: value })}
      />
    </>
  );
}
