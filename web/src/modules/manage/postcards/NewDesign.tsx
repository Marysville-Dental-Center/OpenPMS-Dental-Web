// SPDX-License-Identifier: AGPL-3.0-or-later
// A new design: its name and size; the vendor's editor does the rest.
import { useState } from "react";
import { Button } from "../../../ui/Button";
import { ChoiceField, TextField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import styles from "./Postcards.module.css";
import { sizes } from "./postcards";

type Size = (typeof sizes)[number]["value"];

export function NewDesign({
  onMake,
  onClose,
}: {
  onMake: (made: { Name: string; Size: Size }) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [size, setSize] = useState<Size>("46");
  const [fault, setFault] = useState<string | null>(null);
  return (
    <Panel
      title="New Design"
      buttons={
        <>
          <Button
            kind="primary"
            onPress={() => {
              if (name.trim()) onMake({ Name: name.trim(), Size: size });
              else setFault("Enter a name for the design.");
            }}
          >
            Open the editor
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
      onClose={onClose}
    >
      <div className={styles.stack}>
        <TextField
          label="Design name"
          required
          maxLength={100}
          value={name}
          fault={fault}
          onChange={(text) => {
            setName(text);
            setFault(null);
          }}
        />
        <ChoiceField label="Size" value={size} choices={sizes} onChange={setSize} />
      </div>
    </Panel>
  );
}
