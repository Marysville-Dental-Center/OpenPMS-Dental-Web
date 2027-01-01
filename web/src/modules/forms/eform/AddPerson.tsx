// SPDX-License-Identifier: AGPL-3.0-or-later
// Somebody of the family who isn't there yet, for a field that asks for a person. After FrmEFormPatientAdd of the Windows app.
import { useState } from "react";
import { wordsFor } from "../../../app/form";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { Dialog } from "../../../ui/Dialog";
import type { Day } from "../../../ui/dates";
import { TextField } from "../../../ui/Field";
import styles from "./EForm.module.css";
import type { Person } from "./family";

export function AddPerson({
  Guarantor,
  EFormNum,
  onAdded,
  onClose,
}: {
  /** The head of the family: with them come address, phone, provider and clinic. */
  Guarantor: number;
  EFormNum: number | null;
  onAdded: (person: Person) => void;
  onClose: () => void;
}) {
  const { save, isSaving } = useSave("createPatient", { record: "the patient" });
  const [FName, setFName] = useState("");
  const [LName, setLName] = useState("");
  const [Birthdate, setBirthdate] = useState<Day | null>(null);
  const [trouble, setTrouble] = useState("");
  const add = async () => {
    if (!FName.trim() || !LName.trim()) return setTrouble("First and last name are required.");
    if (!Birthdate) return setTrouble("A valid birthdate is required.");
    const made = await save({
      Body: {
        LName: LName.trim(),
        FName: FName.trim(),
        Birthdate,
        Guarantor,
        Source: "EForm",
        ...(EFormNum !== null && { EFormNum }),
      },
    });
    if (!made.ok) return setTrouble(wordsFor(made.error));
    const { PatNum = 0, ...names } = made.data;
    onAdded({ PatNum, name: `${names.FName} ${names.LName}` });
  };
  return (
    <Dialog
      title="Add Family Member"
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" busy={isSaving} onPress={() => void add()}>
            Add
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <div className={styles.stack}>
        {trouble && <Bar kind="danger">{trouble}</Bar>}
        <TextField label="First Name" required value={FName} maxLength={100} onChange={setFName} />
        <TextField label="Last Name" required value={LName} maxLength={100} onChange={setLName} />
        <DateField
          label="Birthdate"
          required
          value={Birthdate}
          onChange={(day, fault) => setBirthdate(fault ? null : day)}
        />
      </div>
    </Dialog>
  );
}
