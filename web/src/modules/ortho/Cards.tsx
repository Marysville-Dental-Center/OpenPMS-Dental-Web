// SPDX-License-Identifier: AGPL-3.0-or-later
// Beside the visits: how long the treatment lasts, the practice's own fields; and the small forms for a row and for a range of dates.
import { useState } from "react";
import type { Schemas } from "../../api/types";
import { useNow } from "../../app/clock";
import { Button } from "../../ui/Button";
import { Card, Facts } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import { type Day, shortDate } from "../../ui/dates";
import { ChoiceField } from "../../ui/Field";
import { Nothing } from "../../ui/States";
import { TimeField } from "../../ui/TimeField";
import type { Lists } from "./lists";
import styles from "./Ortho.module.css";
import { type Range, spanWords } from "./visits";

type Window = Schemas["OrthoChartWindow"];

export function TreatmentCard({ ortho, today }: { ortho: NonNullable<Window["Ortho"]>; today: Day }) {
  const { DateFirstProc, MonthsTotal, MonthsInTreatment } = ortho;
  return (
    <Card title="Treatment" icon="clock">
      {DateFirstProc ? (
        <Facts
          facts={[
            { name: "Date Start", value: shortDate(DateFirstProc) },
            { name: "Total Tx Time", value: spanWords(DateFirstProc.slice(0, 10), today) },
            { name: "Tx Months Total", value: String(MonthsTotal) },
            { name: "Months in Treatment", value: String(MonthsInTreatment ?? 0) },
            { name: "Months Rem", value: String(Math.max(0, MonthsTotal - (MonthsInTreatment ?? 0))) },
          ]}
        />
      ) : (
        <Nothing>No ortho procedures charted.</Nothing>
      )}
    </Card>
  );
}

export function FieldsCard({ window, lists, onEdit }: { window: Window; lists: Lists; onEdit: () => void }) {
  const facts = lists.patFields.map(({ FieldName, FieldType }) => {
    const value = window.PatFields.find((one) => one.FieldName === FieldName)?.FieldValue ?? "";
    return { name: FieldName, value: FieldType === "Checkbox" ? (value === "1" ? "X" : "") : value };
  });
  if (facts.length === 0) return null;
  return (
    <Card title="Patient Fields" icon="person" actions={<Button onPress={onEdit}>Edit</Button>}>
      <Facts facts={facts} />
    </Card>
  );
}

const pad = (number: number) => String(number).padStart(2, "0");

/** Add New Ortho Chart Date: day, time if it matters, and provider. */
export function AddRow({
  lists,
  today,
  onAdd,
  onCancel,
}: {
  lists: Lists;
  today: Day;
  onAdd: (time: string, ProvNum: number | null) => void;
  onCancel: () => void;
}) {
  const { minutes: now } = useNow();
  const [day, setDay] = useState<Day | null>(today);
  const [fault, setFault] = useState<string | null>(null);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [isTimeWrong, setTimeWrong] = useState(false);
  const [ProvNum, setProvNum] = useState(0);
  return (
    <form
      className={styles.form}
      aria-label="Add Row"
      onSubmit={(event) => {
        event.preventDefault();
        if (!day) setFault((before) => before ?? "Please enter a date.");
        else if (!isTimeWrong)
          onAdd(`${day}T${pad(Math.floor((minutes ?? 0) / 60))}:${pad((minutes ?? 0) % 60)}:00`, ProvNum || null);
      }}
    >
      <DateField
        label="Date"
        value={day}
        fault={fault}
        onChange={(next, wrong) => {
          setDay(next);
          setFault(wrong);
        }}
      />
      <TimeField
        label="Time (optional)"
        value={minutes}
        now={now}
        onChange={(next, wrong) => {
          setMinutes(next);
          setTimeWrong(wrong !== null);
        }}
      />
      <ChoiceField
        label="Provider"
        value={ProvNum}
        onChange={setProvNum}
        choices={[
          { value: 0, text: "None" },
          ...lists.providers.map((one) => ({ value: one.ProvNum, text: one.Abbr })),
        ]}
      />
      <div className={styles.buttons}>
        <Button
          onPress={() => {
            setDay(today);
            setMinutes(now);
            setTimeWrong(false);
            setFault(null);
          }}
        >
          Now
        </Button>
        <Button kind="primary" type="submit">
          Add
        </Button>
        <Button onPress={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

export const rangeWords = ({ from, to }: Range): string =>
  from || to
    ? [from, to !== from && to]
        .filter(Boolean)
        .map((day) => shortDate(day as Day))
        .join("-")
    : "All Dates";

export function RangeForm({
  range,
  onRange,
  onClose,
}: {
  range: Range;
  onRange: (range: Range) => void;
  onClose: () => void;
}) {
  return (
    <fieldset className={`${styles.form} ${styles.range}`} aria-label="Range of dates">
      <DateField label="From" value={range.from} onChange={(from, wrong) => wrong ?? onRange({ ...range, from })} />
      <DateField label="To" value={range.to} onChange={(to, wrong) => wrong ?? onRange({ ...range, to })} />
      <div className={styles.buttons}>
        <Button onPress={() => onRange({ from: null, to: null })}>All Dates</Button>
        <Button onPress={onClose}>Close</Button>
      </div>
    </fieldset>
  );
}
