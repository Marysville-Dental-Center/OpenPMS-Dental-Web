// SPDX-License-Identifier: AGPL-3.0-or-later
// A contact for a number that didn't call or text yet.
import { type KeyboardEvent, useState } from "react";
import { useUnsaved } from "../../app/panel";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { Panel } from "../../ui/Panel";
import styles from "./Crm.module.css";
import { useAddNumber, wordsFor } from "./parts";

export function AddNumberPanel({ onClose }: { onClose: () => void }) {
  const [phone, setPhone] = useState("");
  const [fName, setFName] = useState("");
  const [lName, setLName] = useState("");
  const [fault, setFault] = useState<string>();
  const [trouble, setTrouble] = useState<string>();
  const { add, isSaving } = useAddNumber();
  useUnsaved(!isSaving && [phone, fName, lName].some((one) => one.trim() !== ""));
  const done = async () => {
    if (isSaving) return;
    if (!phone.trim()) {
      setFault("Enter the phone number.");
      return;
    }
    const saved = await add({
      Phone: phone.trim(),
      ...(fName.trim() && { FName: fName.trim() }),
      ...(lName.trim() && { LName: lName.trim() }),
    });
    if (!saved.ok) setTrouble(wordsFor(saved.error));
  };
  const onKeyDown = (event: KeyboardEvent) => event.key === "Enter" && void done();
  return (
    <Panel
      title="Add a number"
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" busy={isSaving} onPress={() => void done()}>
            Add and open
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <div className={styles.fields}>
        {trouble && <Bar kind="danger">{trouble}</Bar>}
        <TextField
          label="Phone number"
          required
          inputMode="tel"
          maxLength={30}
          value={phone}
          onChange={(next) => {
            setPhone(next);
            setFault(undefined);
          }}
          fault={fault}
          hint="A number that is known already opens its contact."
          onKeyDown={onKeyDown}
        />
        <TextField label="First name" maxLength={100} value={fName} onChange={setFName} onKeyDown={onKeyDown} />
        <TextField label="Last name" maxLength={100} value={lName} onChange={setLName} onKeyDown={onKeyDown} />
      </div>
    </Panel>
  );
}
