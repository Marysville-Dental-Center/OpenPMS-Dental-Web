// SPDX-License-Identifier: AGPL-3.0-or-later
// Several files at once: each that is an eForm is added, and each that isn't is named with the reason (EFormDefImport of the Windows app).
import { useRef, useState } from "react";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import type { Blocked } from "../../../ui/Button";
import { Button } from "../../../ui/Button";
import { faultText, useListsAgain } from "../asking";
import styles from "./EForms.module.css";
import { byName, mostFiles, readFile } from "./file";

interface Added {
  file: string;
  name: string;
  hasCategory: boolean;
}
interface Left {
  file: string;
  why: string;
}

export function useImport(allowed: Blocked) {
  const { save } = useSave("createEFormDefs", { record: "the eForm" });
  const again = useListsAgain();
  const input = useRef<HTMLInputElement>(null);
  const [isRunning, setRunning] = useState(false);
  const [result, setResult] = useState<{ added: readonly Added[]; left: readonly Left[] } | null>(null);

  /** One after the other, so that one that is refused keeps no other one back. */
  const take = async (given: readonly File[]) => {
    const added: Added[] = [];
    const left: Left[] = [];
    setRunning(true);
    setResult(null);
    const files = byName(given);
    for (const file of files.slice(0, mostFiles)) {
      const read = await readFile(file).catch(() => ({ why: "it can't be read" }));
      if ("why" in read) {
        left.push({ file: file.name, why: read.why });
        continue;
      }
      const { def, fields, hasCategory } = read;
      const one = { EFormDef: def, Fields: [...fields], FileName: file.name.slice(0, 255) };
      const saved = await save({ Body: { EFormDefs: [one] } });
      if (saved.ok) added.push({ file: file.name, name: saved.data.Items[0]?.Description ?? "", hasCategory });
      else left.push({ file: file.name, why: `the server says: ${faultText(saved.error)}` });
    }
    for (const { name } of files.slice(mostFiles))
      left.push({ file: name, why: `only ${mostFiles} files go at once. Choose it again` });
    if (added.length > 0) again("EFormDefs", "EFormFieldDefs");
    setResult({ added, left });
    setRunning(false);
  };

  return {
    button: (
      <>
        <Button {...allowed} busy={isRunning} onPress={() => input.current?.click()}>
          Import
        </Button>
        <input
          ref={input}
          type="file"
          multiple
          accept=".xml"
          aria-label="eForms to import"
          hidden
          onChange={(event) => {
            const given = [...(event.target.files ?? [])];
            event.target.value = "";
            if (given.length > 0) void take(given);
          }}
        />
      </>
    ),
    /** What came of it, until somebody closes it. */
    note: result && (
      <Bar kind={result.left.length === 0 ? "done" : "warning"} onClose={() => setResult(null)}>
        <p className={styles.line}>{`Imported: ${result.added.length}. Left out: ${result.left.length}.`}</p>
        <ul className={styles.rules}>
          {result.added.map(({ file, name, hasCategory }, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: two files can have the same name
            <li key={`added ${at}`}>
              {`${file}: added as “${name}”.`}
              {hasCategory &&
                " Save to Image Cat is None, as the file has only a number for it, which means another category in another practice."}
            </li>
          ))}
          {result.left.map(({ file, why }, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: as above
            <li key={`left ${at}`}>{`${file}: left out, as ${why.replace(/\.$/, "")}.`}</li>
          ))}
        </ul>
      </Bar>
    ),
  };
}
