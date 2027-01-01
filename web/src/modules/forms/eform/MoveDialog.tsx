// SPDX-License-Identifier: AGPL-3.0-or-later
// Change Pat: the form belongs to another patient. It goes there with the next save.
import { useState } from "react";
import { PatientField } from "../../../app/PatientField";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";

export function MoveDialog({
  PatNum,
  onChoose,
  onClose,
}: {
  PatNum: number;
  onChoose: (PatNum: number) => void;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<number | null>(null);
  return (
    <Dialog
      title="Change Pat"
      onClose={onClose}
      buttons={
        <>
          <Button
            kind="primary"
            why={chosen === null || chosen === PatNum ? "Choose another patient first." : undefined}
            onPress={() => chosen !== null && onChoose(chosen)}
          >
            Move the form
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <PatientField label="Patient" value={chosen} onChange={setChosen} />
    </Dialog>
  );
}
