// SPDX-License-Identifier: AGPL-3.0-or-later
// Under which patient messages are filed (butChangePat_Click of the window). They are found as in Select Patient.
import { useState } from "react";
import { PatientField } from "../../../app/PatientField";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";

const messages = (count: number) => (count === 1 ? "e-mail" : `${count} e-mails`);

export function ChangePatient({
  count,
  value = null,
  isSaving = false,
  onDone,
  onClose,
}: {
  count: number;
  /** Under whom it is now. */
  value?: number | null;
  isSaving?: boolean;
  onDone: (PatNum: number) => void;
  onClose: () => void;
}) {
  const [PatNum, setPatNum] = useState(value);
  const why = PatNum === null ? "Choose a patient first." : PatNum === value ? "It is filed there already." : undefined;
  return (
    <Dialog
      title={`File ${messages(count)} under another patient`}
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" busy={isSaving} why={why} onPress={() => PatNum !== null && onDone(PatNum)}>
            Change Patient
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <PatientField label="Patient" value={PatNum} onChange={(next) => setPatNum(next)} />
    </Dialog>
  );
}
