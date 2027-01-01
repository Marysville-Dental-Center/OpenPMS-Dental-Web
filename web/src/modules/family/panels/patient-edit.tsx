// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit patient beside the page one is at; also a new member of a family, and a new patient.
import type { PanelProps } from "../../../app/panels";
import { usePatient } from "../../../app/patient";
import { Panel } from "../../../ui/Panel";
import styles from "../edit/Edit.module.css";
import type { Shell } from "../edit/EditPatient";
import { OpenPatient } from "../edit/OpenPatient";

export default function PatientEdit({ inputs, onClose }: PanelProps<"patient-edit">) {
  const { select } = usePatient();
  const shell: Shell = ({ onSave: save, ...props }) => (
    <Panel
      {...props}
      isWide
      onClose={onClose}
      // It closes when the form is gone, see onSaved.
      {...(save && { onSave: async () => (await save()) && "stays" })}
      buttons={save && <span className={`${styles.quiet} ${styles.note}`}>* Indicates Required Field</span>}
    />
  );
  return (
    <OpenPatient
      who={inputs}
      shell={shell}
      onSaved={(PatNum) => {
        onClose();
        // Somebody new is the selected patient from now on.
        if (!("PatNum" in inputs)) void select(PatNum);
      }}
    />
  );
}
