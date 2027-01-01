// SPDX-License-Identifier: AGPL-3.0-or-later
// Beside the paper: what the practice keeps about a filled form.
import { useState } from "react";
import { useTimeAt } from "../../../app/clock";
import { Card } from "../../../ui/Card";
import { DateTimeField, type DayTime } from "../../../ui/DateTimeField";
import { NoteField, TextField } from "../../../ui/Field";
import type { Head } from "./draft";
import styles from "./Fill.module.css";

const minutesIn = (moment: string): number => Number(moment.slice(11, 13)) * 60 + Number(moment.slice(14, 16));

/** A day and a time, which the API keeps as one. */
function Moment({
  label,
  value,
  canBeNone = false,
  readOnly,
  onChange,
}: {
  label: string;
  value: string | null;
  canBeNone?: boolean;
  readOnly: boolean;
  /** `isWrong`: what stands there is no moment, so nothing can be saved. */
  onChange: (value: string | null, isWrong: boolean) => void;
}) {
  const at = useTimeAt();
  /** What stands there as long as it is no moment yet. */
  const [typed, setTyped] = useState<DayTime | null>(null);
  const stored = { day: value?.slice(0, 10) ?? null, minutes: value ? minutesIn(value) : null };
  return (
    <DateTimeField
      label={label}
      value={typed ?? stored}
      readOnly={readOnly}
      fault={typed && "Enter a day and a time."}
      onChange={(next, fault) => {
        const { day, minutes } = next;
        const isNone = canBeNone && day === null && minutes === null;
        const isRight = fault === null && (isNone || (day !== null && minutes !== null));
        setTyped(isRight ? null : next);
        if (!isRight) onChange(value, true);
        else onChange(day !== null && minutes !== null ? at(day, minutes) : null, false);
      }}
    />
  );
}

export function SheetCard({
  head,
  isGivenIn,
  readOnly,
  onChange,
  onWrong,
}: {
  head: Head;
  /** A patient gives it in, so it has a date for that. */
  isGivenIn: boolean;
  readOnly: boolean;
  onChange: (changes: Partial<Head>) => void;
  onWrong: (name: string, isWrong: boolean) => void;
}) {
  return (
    <Card title="Sheet" icon="forms">
      <div className={styles.fields}>
        <TextField
          label="Description"
          value={head.Description}
          maxLength={255}
          readOnly={readOnly}
          onChange={(Description) => onChange({ Description })}
        />
        <Moment
          label="Date time"
          value={head.DateTimeSheet}
          readOnly={readOnly}
          onChange={(DateTimeSheet, isWrong) => {
            onWrong("DateTimeSheet", isWrong);
            if (DateTimeSheet) onChange({ DateTimeSheet });
          }}
        />
        {isGivenIn && (
          <Moment
            label="Submitted"
            value={head.DateTimeSubmitted}
            canBeNone
            readOnly={readOnly}
            onChange={(DateTimeSubmitted, isWrong) => {
              onWrong("DateTimeSubmitted", isWrong);
              onChange({ DateTimeSubmitted });
            }}
          />
        )}
        <TextField
          label="Show Order In Kiosk"
          value={head.ShowInTerminal ? String(head.ShowInTerminal) : ""}
          inputMode="numeric"
          readOnly={readOnly}
          onChange={(text) => {
            const number = Number(text);
            if (/^\d{0,3}$/.test(text) && number <= 255) onChange({ ShowInTerminal: number });
          }}
        />
        <NoteField
          label="Internal Note"
          value={head.InternalNote}
          readOnly={readOnly}
          onChange={(InternalNote) => onChange({ InternalNote })}
        />
      </div>
    </Card>
  );
}
