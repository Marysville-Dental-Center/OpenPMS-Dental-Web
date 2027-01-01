// SPDX-License-Identifier: AGPL-3.0-or-later
// Beside the visits: how long the treatment lasts, the practice's own fields; and the small forms for a row and for a range of dates.
import { useState } from "react";
import type { Schemas } from "../../api/types";
import { useNow } from "../../app/clock";
import { type PatientFieldRow, PatientFields } from "../../app/fields/PatientFields";
import type { Screen } from "../../app/saving";
import { Button } from "../../ui/Button";
import { Card, Facts } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import { DateTimeField, type DayTime } from "../../ui/DateTimeField";
import { type Day, shortDate } from "../../ui/dates";
import { ChoiceField } from "../../ui/Field";
import { dollars } from "../../ui/money";
import { Nothing } from "../../ui/States";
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

/** What a field shows: X only for what is ticked, and an amount with its sign. */
const shownOf = (type: string | undefined, value: string): string => {
  if (type === "Checkbox") return value === "1" ? "X" : "";
  const amount = type === "Currency" && value.trim() ? Number(value.replaceAll(/[$,\s]/g, "")) : Number.NaN;
  return Number.isFinite(amount) ? dollars(amount) : value;
};

export function FieldsCard({
  window,
  lists,
  isOpen,
  screens,
  onOld,
}: {
  window: Window;
  lists: Lists;
  /** Whoever has the chart may change them, each in its place; for the others they are to be read. */
  isOpen: boolean;
  screens: readonly Screen[];
  onOld: () => void;
}) {
  const rows = lists.patFields.map((def): PatientFieldRow => {
    const value = window.PatFields.find((one) => one.FieldName === def.FieldName)?.FieldValue ?? "";
    return {
      key: String(def.PatFieldDefNum),
      name: def.FieldName,
      def: isOpen ? def : undefined,
      shown: shownOf(def.FieldType, value),
    };
  });
  if (rows.length === 0) return null;
  return (
    <Card title="Patient Fields" icon="person">
      <PatientFields
        rows={rows}
        PatNum={window.PatNum}
        stored={window.PatFields}
        items={lists.patFieldItems}
        screens={screens}
        onOld={onOld}
      />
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
  const now = useNow();
  const [when, setWhen] = useState<DayTime>({ day: today, minutes: null });
  const [fault, setFault] = useState<string | null>(null);
  const [isTried, setTried] = useState(false);
  const [ProvNum, setProvNum] = useState(0);
  const { day, minutes } = when;
  return (
    <form
      className={styles.form}
      aria-label="Add Row"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (day && !fault)
          onAdd(`${day}T${pad(Math.floor((minutes ?? 0) / 60))}:${pad((minutes ?? 0) % 60)}:00`, ProvNum || null);
      }}
    >
      <DateTimeField
        label="Date, and the time if it matters"
        value={when}
        now={now}
        fault={isTried ? (fault ?? (day ? null : "Please enter a date.")) : null}
        onChange={(next, wrong) => {
          setWhen(next);
          setFault(wrong);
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
