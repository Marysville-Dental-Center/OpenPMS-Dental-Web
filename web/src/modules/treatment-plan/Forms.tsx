// SPDX-License-Identifier: AGPL-3.0-or-later
// The two small questions of the page: the percentage of a discount, and the heading of a saved plan.
import { useState } from "react";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { TextField } from "../../ui/Field";
import { showMoney } from "../../ui/money";
import type { Plan } from "./answers";
import { headingFault } from "./editing";
import { discountPreview, readPercent } from "./requests";
import type { ProcedureRow } from "./rows";
import styles from "./TreatmentPlan.module.css";

export function DiscountForm({
  plan,
  rows,
  percent,
  onSave,
  onClose,
}: {
  plan: Plan;
  rows: readonly ProcedureRow[];
  /** What the practice has set. */
  percent: string;
  onSave: (percent: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(percent);
  const [isTried, setTried] = useState(false);
  const typed = readPercent(text);
  const preview = typed.value === null ? null : discountPreview(rows, plan, typed.value);
  const count = rows.length === 1 ? "1 procedure" : `${rows.length} procedures`;
  const save = () => {
    setTried(true);
    if (typed.value === null) return;
    onClose();
    onSave(typed.value);
  };
  return (
    <Dialog
      title="Treatment Plan Discount"
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" onPress={save}>
            Save
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <TextField
        label="Percent"
        letters={8}
        inputMode="decimal"
        value={text}
        fault={isTried ? typed.fault : null}
        onChange={setText}
        onKeyDown={(event) => {
          if (event.key === "Enter") save();
        }}
      />
      {preview && (
        <p role="status">
          {preview.clears
            ? `The discounts of ${count} are cleared.`
            : `${typed.value}% of $${showMoney(preview.fees)} is $${showMoney(preview.discount)} off for ${count}.`}
        </p>
      )}
      <p className={styles.quiet}>0 will clear discounts.</p>
    </Dialog>
  );
}

export function HeadingForm({
  heading,
  onSave,
  onClose,
}: {
  heading: string;
  onSave: (heading: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(heading);
  const fault = headingFault(text);
  const save = () => {
    if (fault) return;
    onClose();
    onSave(text);
  };
  return (
    <Dialog
      title="Save Treatment Plan as"
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" onPress={save} why={fault ?? undefined}>
            Save TP
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <TextField
        label="Heading"
        value={text}
        fault={fault}
        onChange={setText}
        onKeyDown={(event) => {
          if (event.key === "Enter") save();
        }}
      />
    </Dialog>
  );
}
