// SPDX-License-Identifier: AGPL-3.0-or-later
// Beside the form: what the practice keeps about it. A patient sees nothing of this.
import { useState } from "react";
import { useInPractice, useNow, useTimeAt } from "../../../app/clock";
import { defsOf, type Lists } from "../../../app/lists";
import { Card } from "../../../ui/Card";
import { DateTimeField, type DayTime } from "../../../ui/DateTimeField";
import { ChoiceField, TextField } from "../../../ui/Field";
import type { Head } from "./draft";
import styles from "./EForm.module.css";

/** A day and a time, which the API keeps as one. */
function Moment({
  label,
  value,
  canBeNone = false,
  hint,
  readOnly,
  onChange,
}: {
  label: string;
  value: string | null;
  canBeNone?: boolean;
  hint?: string | undefined;
  readOnly: boolean;
  /** `isWrong`: what stands there is no moment, so nothing can be saved. */
  onChange: (value: string | null, isWrong: boolean) => void;
}) {
  const at = useTimeAt();
  const now = useNow();
  const inPractice = useInPractice();
  /** What stands there as long as it is no moment yet. */
  const [typed, setTyped] = useState<DayTime | null>(null);
  const stored: DayTime = value ? inPractice(value) : { day: null, minutes: null };
  return (
    <DateTimeField
      label={label}
      hint={hint}
      value={typed ?? stored}
      now={now}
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

export function EFormCard({
  head,
  isNew,
  hasCategory,
  Defs,
  readOnly,
  onChange,
  onWrong,
}: {
  head: Head;
  isNew: boolean;
  /** Only a form that the practice files in the images has one, as before. */
  hasCategory: boolean;
  Defs: Lists<"Defs">["Defs"];
  readOnly: boolean;
  onChange: (changes: Partial<Head>) => void;
  onWrong: (name: string, isWrong: boolean) => void;
}) {
  return (
    <Card title="eForm" icon="forms">
      <div className={styles.stack}>
        <TextField
          label="Description"
          value={head.Description}
          maxLength={255}
          readOnly={readOnly}
          onChange={(Description) => onChange({ Description })}
        />
        {isNew ? (
          <p className={styles.quiet}>It gets the day and the time when it is saved.</p>
        ) : (
          <Moment
            label="Date time"
            value={head.DateTimeShown}
            readOnly={readOnly}
            onChange={(DateTimeShown, isWrong) => {
              onWrong("DateTimeShown", isWrong);
              if (DateTimeShown) onChange({ DateTimeShown });
            }}
          />
        )}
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
        {hasCategory && (
          <ChoiceField
            label="Category"
            value={head.SaveImageCategory ?? 0}
            readOnly={readOnly}
            choices={[
              { value: 0, text: "none" },
              ...defsOf(Defs, "ImageCats")
                .filter((one) => !one.IsHidden || one.DefNum === head.SaveImageCategory)
                .map((one) => ({ value: one.DefNum, text: one.ItemName })),
            ]}
            onChange={(DefNum) => onChange({ SaveImageCategory: DefNum || null })}
          />
        )}
      </div>
    </Card>
  );
}
