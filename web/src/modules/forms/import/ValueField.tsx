// SPDX-License-Identifier: AGPL-3.0-or-later
// Changes what goes to the chart, in the line itself: typed, chosen, or looked up in the practice's lists.
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { DateField } from "../../../ui/DateField";
import { ChoiceField, TextField } from "../../../ui/Field";
import { PickField } from "../../../ui/PickField";
import styles from "./Import.module.css";
import { isMaskedNumber, phoneText } from "./reading-form";
import { type Around, type Row, referralName } from "./rows";

/** Whom the lists still offer; who is hidden shows when asked for. */
const medicationsOf = ({ lists }: Around) =>
  lists.Medications.map(({ MedicationNum = 0, MedName = "", IsHidden }) => ({
    value: MedicationNum,
    text: MedName,
    isHidden: IsHidden,
  })).sort((one, other) => one.text.localeCompare(other.text, "en-US"));
const referralsOf = ({ lists }: Around) =>
  lists.Referrals.map((one) => ({
    value: one.ReferralNum ?? 0,
    text: referralName(one),
    isHidden: one.IsHidden,
  })).sort((one, other) => one.text.localeCompare(other.text, "en-US"));

export function ValueField({
  row,
  around,
  onDone,
}: {
  row: Row;
  around: Around;
  /** Null: it stays as it was. */
  onDone: (value: string | null) => void;
}) {
  // Once: the field goes away with its answer, and what the browser says of that is no second one.
  const isOver = useRef(false);
  const end = (value: string | null) => {
    if (!isOver.current) onDone(value);
    isOver.current = true;
  };
  const { kind, name, choices = [], masked, key } = row;
  const place = useRef<HTMLDivElement>(null);
  // The chart's own value that isn't shown to everybody isn't put into the field either.
  const isHidden = Boolean(masked) && row.valueText !== "" && row.why !== undefined;
  const [typed, setTyped] = useState(isHidden ? "" : row.value);
  const [fault, setFault] = useState<string | null>(null);
  useEffect(() => place.current?.querySelector<HTMLElement>("input, select, button")?.focus(), []);

  const done = () => {
    if (isHidden && !typed) return end(null);
    if (fault) return undefined;
    if (key === "SSN" && isMaskedNumber(typed, around.chart.Patient.SSN))
      return setFault("Please enter the whole number. A masked one can't be saved.");
    const value =
      key === "SSN" ? typed.replaceAll("-", "").trim() : kind === "phone" ? phoneText(typed.trim()) : typed.trim();
    return end(value === row.value && !row.fault ? null : value);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      event.preventDefault();
      end(null);
    } else if (event.key === "Enter" && (kind === "text" || kind === "phone" || kind === "date")) {
      event.preventDefault();
      done();
    }
  };
  const labels = { label: name, labelHidden: true };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: it only hears the keys of the field in it
    <div
      ref={place}
      className={styles.field}
      onKeyDown={onKeyDown}
      onBlur={(event) =>
        !event.currentTarget.contains(event.relatedTarget) && (kind === "text" || kind === "phone") && done()
      }
    >
      {kind === "choice" || kind === "yes-no" || kind === "relation" ? (
        <ChoiceField
          {...labels}
          value={row.value || null}
          choices={kind === "yes-no" ? [{ value: "", text: "Unknown" }, ...choices] : choices}
          onChange={end}
        />
      ) : kind === "date" ? (
        <DateField
          {...labels}
          value={typed || null}
          fault={fault}
          onChange={(value, wrong) => {
            setTyped(value ?? "");
            setFault(wrong);
          }}
          onDone={(value) => end(value || !isHidden ? (value ?? "") : null)}
        />
      ) : kind === "medication" || kind === "referral" ? (
        <PickField
          {...labels}
          value={Number(row.value) || null}
          none="Choose"
          showHidden="Show hidden"
          choices={kind === "medication" ? medicationsOf(around) : referralsOf(around)}
          onChange={(value) => end(value === null ? null : String(value))}
        />
      ) : (
        <TextField
          {...labels}
          value={typed}
          fault={fault}
          onChange={(text) => {
            setTyped(text);
            setFault(null);
          }}
        />
      )}
    </div>
  );
}
