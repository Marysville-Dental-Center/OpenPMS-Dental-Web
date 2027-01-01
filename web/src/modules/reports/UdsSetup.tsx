// SPDX-License-Identifier: AGPL-3.0-or-later
// UDS+ Report Setup: the dental service lines, and which procedure codes count on each (FormRpUdsPlusSetup).
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useUnsaved } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { Panel } from "../../ui/Panel";
import styles from "./Uds.module.css";
import { empty, faultsIn, filled, type LineFaults, missing6A, readLines, storedOf, type UdsLine } from "./uds";

type Row = UdsLine & { key: number };

/** `stored`: as the server has it; `null` without a row. */
export function UdsSetup({
  stored,
  onSaved,
  onClose,
}: {
  stored: string | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  // What the server has, which is another after each save: the panel stays open.
  const [kept, setKept] = useState(stored);
  const read = readLines(kept ?? "");
  const last = useRef(0);
  const keyed = (one: UdsLine): Row => {
    last.current += 1;
    return { ...one, key: last.current };
  };
  const [rows, setRows] = useState<readonly Row[]>(() => (read ?? []).map(keyed));
  const [hasTried, setTried] = useState(false);
  const [said, setSaid] = useState<string>();
  const [wrong, setWrong] = useState<string>();
  const { save, isSaving } = useSave("savePreferences");
  const memory = useQueryClient();
  const value = storedOf(filled(rows));
  const isChanged = value !== (read ? storedOf(filled(read)) : (kept ?? ""));
  useUnsaved(isChanged);

  // A row that is still empty is dropped and not wrong.
  const isEmpty = (one: UdsLine) => filled([one]).length === 0;
  const faults = new Map<number, LineFaults>();
  const real = rows.filter((one) => !isEmpty(one));
  faultsIn(real).forEach((fault, at) => {
    const row = real[at];
    if (row) faults.set(row.key, fault);
  });
  const change = (key: number, more: Partial<UdsLine>) =>
    setRows((all) => all.map((one) => (one.key === key ? { ...one, ...more } : one)));
  const addTemplate = () => {
    const more = missing6A(rows);
    setRows((all) => [...all.filter((one) => !isEmpty(one)), ...more.map(keyed)]);
    setSaid(
      more.length === 0
        ? "Every line of the list is already here."
        : "Line numbers and names were added without codes. Check them against the UDS manual for the reporting year, and enter the procedure codes of each line.",
    );
  };
  const store = async (): Promise<boolean> => {
    setTried(true);
    setWrong(undefined);
    if ([...faults.values()].some((one) => one.line || one.codes)) return false;
    if (!isChanged) return true;
    const saved = await save({
      Body: { Items: [{ PrefName: "UdsPlusDentalLineCodes", ValueString: value, ValueOld: kept }] },
    });
    if (!saved.ok) {
      const { title, text } = troubleOf(saved.error);
      setWrong([title, text].filter(Boolean).join(". "));
      return false;
    }
    setKept(value);
    setTried(false);
    await memory.invalidateQueries({ queryKey: ["getReferenceData", "Prefs"] });
    onSaved();
    return true;
  };
  return (
    <Panel
      title="UDS+ Report Setup"
      isWide
      isUnsaved={isChanged}
      isSaving={isSaving}
      // It stays: one enters line after line, and the report beside it counts anew with each save.
      onSave={async () => (await store()) && "stays"}
      onClose={onClose}
      {...(wrong && { message: <Bar kind="danger">{wrong}</Bar> })}
    >
      <p className={styles.quiet}>
        Enter each dental service line as the UDS manual for the reporting year numbers and names it, with the procedure
        codes counted on it. No codes come with this program.
      </p>
      {read === null && (
        <Bar kind="warning">What is saved can't be read, so nothing is counted. Saving here replaces it.</Bar>
      )}
      {rows.length > 0 && (
        <table className={styles.lines}>
          <thead>
            <tr>
              <th scope="col">UDS Line</th>
              <th scope="col">Service</th>
              <th scope="col">Procedure Codes</th>
              <td />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, at) => {
              const fault = hasTried ? faults.get(row.key) : undefined;
              const which = row.line.trim() || `row ${at + 1}`;
              const cell = (name: keyof UdsLine, label: string, letters: number, wrong?: string) => (
                <td>
                  <TextField
                    label={`${label} of ${which}`}
                    labelHidden
                    letters={letters}
                    value={row[name]}
                    onChange={(text) => change(row.key, { [name]: text })}
                    fault={wrong}
                  />
                </td>
              );
              return (
                <tr key={row.key}>
                  {cell("line", "UDS Line", 4, fault?.line)}
                  {cell("service", "Service", 24)}
                  {cell("codes", "Procedure Codes", 24, fault?.codes)}
                  <td>
                    <Button
                      icon="delete"
                      iconOnly
                      onPress={() => setRows((all) => all.filter(({ key }) => key !== row.key))}
                    >
                      {`Delete ${which}`}
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <div className={styles.buttons}>
        <Button icon="add" onPress={() => setRows((all) => [...all, keyed(empty)])}>
          Add
        </Button>
        <Button onPress={addTemplate}>Add Table 6A Lines</Button>
      </div>
      {said && <Bar kind="info">{said}</Bar>}
      <p className={styles.quiet}>
        Commas between codes. A range is two codes with a hyphen: EX101-EX109. A code that ends in * counts every code
        that starts with it: EX2*. Only completed procedures are counted.
      </p>
    </Panel>
  );
}
