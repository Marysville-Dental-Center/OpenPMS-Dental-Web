// SPDX-License-Identifier: AGPL-3.0-or-later
// Finds a code of a large table by its number or by words, behind a button: the tables are those that the practice has imported.
import { useState } from "react";
import { useApi } from "../../../app/data";
import { useSettled } from "../../../app/usePatientSearch";
import { Button } from "../../../ui/Button";
import { TextField } from "../../../ui/Field";
import styles from "./Procedure.module.css";

export interface Found {
  code: string;
  text: string;
}
const most = 30;
const old = { types: ["codesystem.updated"] };

/** `table`: diagnoses, or parts of the body. */
export function FindCode({
  table,
  children,
  onFind,
}: {
  table: "ICD-10" | "SNOMED";
  /** What the button says. */
  children: string;
  onFind: (found: Found) => void;
}) {
  const [isOpen, setOpen] = useState(false);
  const [text, setText] = useState("");
  const Search = useSettled(text.trim(), 350);
  const isOn = isOpen && Search.length >= 2;
  const inputs = { Query: { Search, Limit: most } };
  const icds = useApi("listIcd10s", inputs, { isOn: isOn && table === "ICD-10", old });
  const snomeds = useApi("listSnomeds", inputs, { isOn: isOn && table === "SNOMED", old });
  if (!isOpen)
    return (
      <Button kind="subtle" icon="search" onPress={() => setOpen(true)}>
        {children}
      </Button>
    );
  const found: readonly Found[] | undefined =
    table === "ICD-10"
      ? icds.data?.data.Items.map(({ Icd10Code = "", Description = "" }) => ({ code: Icd10Code, text: Description }))
      : snomeds.data?.data.Items.map(({ SnomedCode = "", Description = "" }) => ({
          code: SnomedCode,
          text: Description,
        }));
  const close = () => {
    setOpen(false);
    setText("");
  };
  return (
    <div className={styles.choosing}>
      <TextField label={`Search ${table} by code or words`} value={text} onChange={setText} />
      {isOn && (icds.error ?? snomeds.error) && <p role="alert">The codes can't be read now.</p>}
      {isOn && found?.length === 0 && <p className={styles.quiet}>Nothing found in the practice's table.</p>}
      {isOn && found && found.length > 0 && (
        <ul className={styles.lines} aria-label={`${table} codes`}>
          {found.map((one) => (
            <li key={one.code}>
              <Button
                kind="subtle"
                onPress={() => {
                  onFind(one);
                  close();
                }}
              >
                {`${one.code} ${one.text}`}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button onPress={close}>Cancel</Button>
    </div>
  );
}
