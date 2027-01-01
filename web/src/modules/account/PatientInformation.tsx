// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Schemas } from "../../api/types";
import { PatientFields } from "../../app/fields/PatientFields";
import { useLists } from "../../app/lists";
import { Card, Facts } from "../../ui/Card";
import styles from "./Account.module.css";
import { screensOf } from "./claims/saves";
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

/** Nothing, unless the practice has chosen what to show here. The practice's own fields are changed where they stand. */
export function PatientInformation({ answer, lists }: { answer: Schemas["AccountModule"]; lists: Lists }) {
  const memory = useQueryClient();
  const rows = useMemo(() => patientInformation(answer, lists), [answer, lists]);
  const items = useLists("PatFieldPickItems").lists?.PatFieldPickItems ?? [];
  if (rows.length === 0) return null;
  const facts = rows.filter(({ kind }) => kind === "patient");
  const fields = rows.filter(({ kind }) => kind === "field");
  return (
    <Card title="Patient Information">
      {facts.length > 0 && <Facts facts={facts.map((row) => ({ name: row.label, value: row.value }))} />}
      {fields.length > 0 && (
        <PatientFields
          PatNum={answer.PatNum}
          stored={answer.PatFields ?? []}
          items={items}
          etagOf={(number) => answer.ETags?.find((one) => one.Resource === "patfields" && one.Key === number)?.ETag}
          screens={screensOf(memory, "getAccountModule")}
          onOld={() => void memory.invalidateQueries({ queryKey: ["getAccountModule"] })}
          rows={fields.map((row) => ({
            key: row.key,
            name: row.label,
            def: row.key.startsWith("field ")
              ? lists.find("PatFieldDefs", "PatFieldDefNum", Number(row.key.slice("field ".length)))
              : undefined,
            shown: row.value === "X" ? "Yes" : row.value,
            look: told(row),
          }))}
        />
      )}
    </Card>
  );
}
