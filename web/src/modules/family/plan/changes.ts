// SPDX-License-Identifier: AGPL-3.0-or-later
// The changes of a plan as a list: a benefit that was deleted is one line, with what it said below it.
import type { Schemas } from "../../../api/types";

type Change = Schemas["InsPlanChange"];

export interface ChangeRow {
  key: string;
  change: Change;
  before: string;
  after: string;
  /** The fields of a deleted benefit. */
  parts: readonly Omit<ChangeRow, "parts">[];
}

const isOfDeleted = (one: Change) => one.LogType === "Benefit" && one.NewValue === "DELETED";

export function changeRows(changes: readonly Change[]): readonly ChangeRow[] {
  const deleted = new Set(
    changes.filter((one) => isOfDeleted(one) && one.FieldName === "BenefitNum").map((one) => one.FKey),
  );
  const isPart = (one: Change) => isOfDeleted(one) && one.FieldName !== "BenefitNum" && deleted.has(one.FKey);
  const rowOf = (change: Change, at: number) => ({
    // A verification has no number of its own.
    key: change.InsEditLogNum === null ? `verified ${at}` : String(change.InsEditLogNum),
    change,
    // The names where the change is of a number: of a carrier, a fee schedule.
    before: change.OldName || change.OldValue,
    after: change.NewName || change.NewValue,
  });
  const rows = changes.map(rowOf);
  return rows
    .filter(({ change }) => !isPart(change))
    .map((row) => ({
      ...row,
      parts:
        isOfDeleted(row.change) && row.change.FieldName === "BenefitNum"
          ? rows.filter(({ change }) => isPart(change) && change.FKey === row.change.FKey)
          : [],
    }));
}
