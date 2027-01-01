// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit patient beside the page one is at; also a new member of a family, and a new patient.
import { useCallback } from "react";
import { useSidePanel } from "../../../app/panel";
import type { PanelProps } from "../../../app/panels";
import { usePatient } from "../../../app/patient";
import { Button } from "../../../ui/Button";
import { Panel } from "../../../ui/Panel";
import styles from "../edit/Edit.module.css";
import type { Shell } from "../edit/EditPatient";
import { OpenPatient, type Who } from "../edit/OpenPatient";

declare module "../../../app/panels" {
  interface PanelInputs {
    "patient-edit": Who;
  }
}

export default function PatientEdit({ inputs, onClose }: PanelProps<"patient-edit">) {
  const { mayLeave } = useSidePanel();
  const { select } = usePatient();
  const cancel = useCallback(async () => {
    if (await mayLeave()) onClose();
  }, [mayLeave, onClose]);
  const shell: Shell = (props) => (
    <Panel
      {...props}
      isWide
      onClose={onClose}
      buttons={
        props.onSave && (
          <>
            <Button onPress={() => void cancel()}>Cancel</Button>
            <span className={`${styles.quiet} ${styles.note}`}>* Indicates Required Field</span>
          </>
        )
      }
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
