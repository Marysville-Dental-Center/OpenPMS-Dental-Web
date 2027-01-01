// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import type { Schemas } from "../../api/types";
import { Card, Facts } from "../../ui/Card";
import styles from "./Account.module.css";
import type { Lists } from "./lists";
import { type InfoRow, patientInformation } from "./patient-information";

const told = ({ value, isOld }: InfoRow) =>
  isOld ? (
    <>
      {value} <span className={styles.nothing}>(a field that was renamed or hidden)</span>
    </>
  ) : value === "X" ? (
    "Yes"
  ) : (
    value
  );

/** Nothing, unless the practice has chosen what to show here. */
export function PatientInformation({ answer, lists }: { answer: Schemas["AccountModule"]; lists: Lists }) {
  const rows = useMemo(() => patientInformation(answer, lists), [answer, lists]);
  if (rows.length === 0) return null;
  return (
    <Card title="Patient Information">
      <Facts facts={rows.map((row) => ({ name: row.label, value: told(row) }))} />
    </Card>
  );
}
