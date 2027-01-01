// SPDX-License-Identifier: AGPL-3.0-or-later
// A family, found by any of its members. Below the field it says whose it is.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { PatientField } from "../../../app/PatientField";
import { Mark } from "../../../ui/Mark";
import { NotNow } from "../insurance/FamilyPanel";
import { nameFL } from "../words";
import styles from "./Changes.module.css";

/** Who was chosen, and the family once it is there. */
export function useChosenFamily() {
  const [PatNum, choose] = useState<number | null>(null);
  const { data, error, refetch } = useApi(
    "getPatientFamily",
    { Path: { PatNum: PatNum ?? 0 } },
    { isOn: PatNum !== null },
  );
  return { PatNum, choose, family: PatNum === null ? undefined : data?.data, error, again: () => void refetch() };
}

export function ChooseFamily({
  label,
  chosen: { PatNum, choose, family, error, again },
  onChange,
}: {
  label: string;
  chosen: ReturnType<typeof useChosenFamily>;
  onChange: () => void;
}) {
  return (
    <>
      <PatientField
        label={label}
        value={PatNum}
        required
        onChange={(value) => {
          choose(value);
          onChange();
        }}
      />
      {family ? <Whose family={family} /> : PatNum !== null && error && <NotNow error={error} onRetry={again} />}
    </>
  );
}

function Whose({ family: { Guarantor, Members } }: { family: Schemas["PatientFamily"] }) {
  const guarantor = Members.find((one) => one.PatNum === Guarantor);
  const others = Members.filter((one) => one.PatNum !== Guarantor && one.PatStatus !== "Deleted").map(nameFL);
  const address = [guarantor?.Address, guarantor?.City].filter(Boolean).join(", ");
  return (
    <div className={styles.family}>
      <p className={styles.name}>
        <strong>{nameFL(guarantor ?? {})}</strong> <Mark kind="accent">Guarantor</Mark>
      </p>
      <p className={styles.quiet}>{[others.join(", "), address].filter(Boolean).join(" · ")}</p>
    </div>
  );
}
