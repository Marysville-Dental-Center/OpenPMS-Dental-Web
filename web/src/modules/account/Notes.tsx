// SPDX-License-Identifier: AGPL-3.0-or-later
// The two notes about the family's money. They can be read; writing comes later.
import { useEffect, useRef } from "react";
import type { Schemas } from "../../api/types";
import { NoteField } from "../../ui/Field";
import styles from "./Account.module.css";
import { Part } from "./Part";

const nothing = () => {};

export function UrgentNote({ answer: { Family } }: { answer: Schemas["AccountModule"] }) {
  const guarantor = Family?.Members.find((one) => one.PatNum === Family.Guarantor);
  return (
    <Part title="Fam Urgent Fin Note">
      <div className={styles.urgent}>
        <NoteField
          label="Fam Urgent Fin Note"
          labelHidden
          value={guarantor?.FamFinUrgNote ?? ""}
          onChange={nothing}
          rows={3}
          readOnly
        />
      </div>
    </Part>
  );
}

export function FinancialNotes({ answer: { PatientNote } }: { answer: Schemas["AccountModule"] }) {
  const box = useRef<HTMLDivElement>(null);
  const text = PatientNote?.FamFinancial ?? "";
  // The newest is written at the end.
  // biome-ignore lint/correctness/useExhaustiveDependencies: with another text again
  useEffect(() => {
    const field = box.current?.querySelector("textarea");
    if (field) field.scrollTop = field.scrollHeight;
  }, [text]);
  return (
    <Part title="Family Financial Notes">
      <div ref={box}>
        <NoteField label="Family Financial Notes" labelHidden value={text} onChange={nothing} rows={6} readOnly />
      </div>
    </Part>
  );
}
