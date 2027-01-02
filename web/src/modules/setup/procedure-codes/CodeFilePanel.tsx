// SPDX-License-Identifier: AGPL-3.0-or-later
// D Codes of Procedure Code Tools (FormProcTools.cs): what a licensed code file will change, and doing it.
import { useState } from "react";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { Panel } from "../../../ui/Panel";
import { faultText, useListsAgain } from "../asking";
import { isYearEnd, type Plan, planOf, type ReadCodes, readCodes, textOf } from "./codeFile";
import type { Code, Def } from "./list";
import styles from "./ProcedureCodes.module.css";

export function CodeFilePanel({
  categories,
  codes,
  onClose,
}: {
  /** The hidden ones too. */
  categories: readonly Def[];
  codes: readonly Code[];
  onClose: () => void;
}) {
  const [read, setRead] = useState<ReadCodes | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  const { save, isSaving } = useSave("applyProcedureCodeImport");
  const again = useListsAgain();
  const tell = useTell();
  const ask = useAsk();
  const today = useToday();
  const plan = read && planOf(read.rows, codes, categories);
  const work = plan ? plan.adds + (plan.request.Changes?.length ?? 0) : 0;
  const take = async (file: File | undefined) => {
    if (!file) return;
    setFault(null);
    setRead(readCodes(textOf(new Uint8Array(await file.arrayBuffer()))));
  };
  const store = async () => {
    if (!plan) return;
    if (isYearEnd(today)) {
      const text = `Codes from next year's code set are not valid until January 1, ${Number(today.slice(0, 4)) + 1}. Claims that use them before then could be rejected.`;
      if (!(await ask({ title: "Import the D codes anyway?", text, yes: "Import them", isCareful: true }))) return;
    }
    const saved = await save({ Body: plan.request });
    again("ProcedureCodes", "Defs");
    if (!saved.ok) return setFault(faultText(saved.error));
    const { CountAdded, CountDescriptionsUpdated, CountAbbrsFilled, CountMovedToObsolete } = saved.data;
    tell({
      kind: "done",
      text: `${CountAdded} added, ${CountDescriptionsUpdated} descriptions updated, ${CountAbbrsFilled} abbreviations filled in, ${CountMovedToObsolete} moved to Obsolete.`,
    });
    onClose();
  };
  return (
    <Panel
      title="D Codes from a file"
      onClose={onClose}
      message={fault && <Bar kind="danger">{fault}</Bar>}
      buttons={
        <Button
          kind="primary"
          busy={isSaving}
          {...(!plan ? { why: "Choose the file first." } : work === 0 && { why: "Nothing to change." })}
          onPress={() => void store()}
        >
          Import
        </Button>
      }
    >
      <p>
        A licensed code file of your own: a table with tabs or commas, or XML. New codes are added, descriptions become
        those of the file, and codes that it marks as deleted go into the hidden category Obsolete. Fees stay.
      </p>
      <label className={styles.file}>
        Code file
        <input type="file" accept=".xml,.txt,.csv,.tsv" onChange={(event) => void take(event.target.files?.[0])} />
      </label>
      {plan && read && (
        <>
          {read.rows.length === 0 ? (
            <p role="status">No procedure codes were found in the file.</p>
          ) : (
            <div role="status">
              <ul>
                {linesOf(plan).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          )}
          <Warning title="Rows that could not be read and are skipped" lines={read.faults} />
          <Warning title="Time units that are no number; the rest of the row is taken" lines={read.notes} />
        </>
      )}
    </Panel>
  );
}

function Warning({ title, lines }: { title: string; lines: readonly string[] }) {
  if (lines.length === 0) return null;
  return (
    <Bar kind="warning">
      {`${title}: ${lines.length}`}
      <ul>
        {lines.slice(0, 20).map((one) => (
          <li key={one}>{one}</li>
        ))}
      </ul>
    </Bar>
  );
}

const linesOf = (plan: Plan): readonly string[] => [
  `Codes to add: ${plan.adds}`,
  `Descriptions to update: ${plan.descriptions}`,
  `Abbreviations to fill in: ${plan.abbreviations}`,
  `Codes to move to the Obsolete category: ${plan.obsolete}`,
  `Codes already up to date: ${plan.unchanged}`,
  ...(plan.others > 0 ? [`Rows skipped because they are not D codes: ${plan.others}`] : []),
  ...(plan.gone > 0 ? [`Deleted codes that are not here: ${plan.gone}`] : []),
];
