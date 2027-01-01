// SPDX-License-Identifier: AGPL-3.0-or-later
// Lock: the day up to which no transaction may be entered, changed or deleted (FrmAccountingLock).
import { useState } from "react";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { DateField } from "../../../ui/DateField";
import type { Day } from "../../../ui/dates";
import { Panel } from "../../../ui/Panel";
import styles from "./Accounting.module.css";
import { accountingWords } from "./useAccounts";

export function LockPanel({
  lock,
  onDone,
  onClose,
}: {
  lock: Day | null;
  onDone: () => Promise<unknown>;
  onClose: () => void;
}) {
  const tell = useTell();
  const { save, isSaving } = useSave("setAccountingLockDate");
  const [day, setDay] = useState(lock);
  const [fault, setFault] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  return (
    <Panel
      title="Lock Accounting"
      isUnsaved={day !== lock || fault !== null}
      isSaving={isSaving}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      onSave={async () => {
        if (fault) return false;
        const saved = await save({ Body: { DateLock: day } });
        await onDone();
        setTrouble(saved.ok ? null : accountingWords(saved.error));
        if (saved.ok) {
          tell({ kind: "done", text: day ? "The lock date is saved." : "Accounting isn't locked any more." });
          onClose();
        }
        return saved.ok;
      }}
      onClose={onClose}
    >
      <div className={styles.form}>
        <p>
          Nothing that is dated on this day or before can be entered, changed or deleted. Without a day nothing is
          locked. A reconcile can still be made.
        </p>
        <DateField
          label="Lock Date"
          value={day}
          fault={fault}
          onChange={(value, wrong) => {
            setDay(value);
            setFault(wrong);
          }}
        />
      </div>
    </Panel>
  );
}
