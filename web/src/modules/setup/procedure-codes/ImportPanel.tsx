// SPDX-License-Identifier: AGPL-3.0-or-later
// Import (FormProcCodes2.cs): codes of a file that Export made, here or in the Windows app. Those that are there already stay as they are.
import { useState } from "react";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Panel } from "../../../ui/Panel";
import { faultText, useListsAgain } from "../asking";
import { codeOf } from "../codes";
import { type FromFile, fromFile } from "./file";
import type { Code, Def } from "./list";
import styles from "./ProcedureCodes.module.css";

export function ImportPanel({
  categories,
  codes,
  onClose,
}: {
  categories: readonly Def[];
  codes: readonly Code[];
  onClose: () => void;
}) {
  const [read, setRead] = useState<FromFile | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  const { save, isSaving } = useSave("applyProcedureCodeImport");
  const again = useListsAgain();
  const tell = useTell();
  const take = async (file: File | undefined) => {
    if (!file) return;
    const found = fromFile(await file.text(), categories);
    setRead(found);
    setFault(found ? null : "Invalid file format. It is to be a file that Export has made.");
  };
  const adds = read?.request.Adds ?? [];
  const fresh = adds.filter(({ Code: { ProcCode = "" } }) => !codeOf(codes, ProcCode));
  const store = async () => {
    if (!read) return;
    const saved = await save({ Body: read.request });
    again("ProcedureCodes", "Defs");
    if (!saved.ok) return setFault(faultText(saved.error));
    tell({ kind: "done", text: `Procedure codes inserted: ${saved.data.CountAdded}` });
    onClose();
  };
  return (
    <Panel
      title="Import Procedure Codes"
      onClose={onClose}
      message={fault && <Bar kind="danger">{fault}</Bar>}
      buttons={
        <Button
          kind="primary"
          busy={isSaving}
          {...(!read
            ? { why: "Choose the file first." }
            : fresh.length === 0 && { why: "All its codes are here already." })}
          onPress={() => void store()}
        >
          Import
        </Button>
      }
    >
      <p>
        A file that Export has made, here or in the Windows app. New codes are added. A code that is here already stays
        as it is, and fees aren't in the file.
      </p>
      <label className={styles.file}>
        File
        <input type="file" accept=".xml" onChange={(event) => void take(event.target.files?.[0])} />
      </label>
      {read && <p role="status">{`${adds.length} codes in the file, ${fresh.length} of them new.`}</p>}
      {read && read.refused.length > 0 && (
        <Bar kind="warning">
          These codes will not be imported:
          <ul>
            {read.refused.map((one, at) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: two can have the same fault
              <li key={at}>{one}</li>
            ))}
          </ul>
        </Bar>
      )}
    </Panel>
  );
}
