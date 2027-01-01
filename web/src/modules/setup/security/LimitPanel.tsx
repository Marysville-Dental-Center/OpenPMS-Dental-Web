// SPDX-License-Identifier: AGPL-3.0-or-later
// For a permission that can have a limit: only for what is newer than a date, or than so many days (FormGroupPermEdit.cs).
import { useState } from "react";
import { type Permission, permissionName } from "../../../app/rights";
import { DateField } from "../../../ui/DateField";
import { TextField } from "../../../ui/Field";
import { RecordPanel } from "../RecordPanel";
import type { Change } from "./Groups";
import styles from "./Security.module.css";
import { dateOf, type Grant, mostDays } from "./tree";

interface Draft {
  date: string | null;
  days: string;
}

export function LimitPanel({
  permission,
  grant,
  onSave,
  onClose,
}: {
  permission: Permission;
  /** Nothing when the group doesn't have it yet. */
  grant: Grant | undefined;
  onSave: (change: Change) => Promise<string | null>;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const first: Draft = { date: dateOf(grant?.NewerDate), days: grant?.NewerDays ? String(grant.NewerDays) : "" };
  return (
    <RecordPanel<Draft>
      title="Edit Group Permission"
      about={permissionName(permission)}
      // A new one is saved also when nothing was typed: it has no limit then.
      first={first}
      faultOf={({ days }) =>
        typed ??
        (days.trim() && !/^\d+$/.test(days.trim())
          ? "Please fix data entry errors first."
          : Number(days) > mostDays
            ? `Days must be less than ${mostDays.toLocaleString("en-US")}.`
            : null)
      }
      onSave={({ date, days }) =>
        onSave({
          Grant: [
            {
              PermType: permission,
              ...(date && { NewerDate: date }),
              ...(!date && Number(days) > 0 && { NewerDays: Number(days) }),
            },
          ],
        })
      }
      onClose={onClose}
      fields={(draft) => [
        {
          kind: "own",
          label: "limit",
          show: (_, set) => (
            <div className={styles.beside}>
              <DateField
                label="Only if newer than this date"
                value={draft.date}
                fault={typed}
                onChange={(date, fault) => {
                  setTyped(fault);
                  // One or the other.
                  set({ date, ...(date && { days: "" }) });
                }}
              />
              <TextField
                label="Only if newer than this many days"
                inputMode="numeric"
                value={draft.days}
                hint="1 is today only. Both blank: no limit"
                onChange={(days) => {
                  setTyped(null);
                  set({ days, date: null });
                }}
              />
            </div>
          ),
        },
      ]}
    />
  );
}
