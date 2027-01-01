// SPDX-License-Identifier: AGPL-3.0-or-later
// Export of some auto notes to a file, and Import of one from another practice (FormAutoNoteExport.cs, FormAutoNotes.cs).
import { useState } from "react";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { CheckField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { faultText, useListsAgain } from "../asking";
import { type AutoNote, type Control, type Folder, fromFile, notesIn, toFile } from "./autoNote";
import styles from "./Notes.module.css";

export function ExportPanel({
  tree,
  controls,
  onClose,
}: {
  tree: Folder;
  controls: readonly Control[];
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  const [fault, setFault] = useState<string | null>(null);
  const { save, isSaving } = useSave("logAuditLines");
  const tell = useTell();
  const all = notesIn(tree);
  const set = (notes: readonly AutoNote[], isOn: boolean) => {
    const next = new Set(chosen);
    for (const { AutoNoteNum } of notes) {
      if (isOn) next.add(AutoNoteNum);
      else next.delete(AutoNoteNum);
    }
    setChosen(next);
  };
  const store = async () => {
    const noted = await save({ Body: { Lines: [{ Kind: "AutoNotesExported" }] } });
    if (!noted.ok) return setFault(faultText(noted.error));
    const content = toFile(
      all.filter(({ AutoNoteNum }) => chosen.has(AutoNoteNum)),
      controls,
    );
    const file = URL.createObjectURL(new Blob([content], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = file;
    link.download = "autonotes.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(file), 10_000);
    tell({ kind: "done", text: "Auto Note(s) successfully exported." });
    onClose();
  };
  const draw = (folder: Folder) => (
    <ul>
      {folder.folders.map((one) => {
        const inside = notesIn(one);
        return (
          <li key={one.key}>
            <CheckField
              label={one.name}
              checked={inside.length > 0 && inside.every(({ AutoNoteNum }) => chosen.has(AutoNoteNum))}
              onChange={(isOn) => set(inside, isOn)}
            />
            {draw(one)}
          </li>
        );
      })}
      {folder.notes.map((note) => (
        <li key={`note ${note.AutoNoteNum}`}>
          <CheckField
            label={note.AutoNoteName}
            checked={chosen.has(note.AutoNoteNum)}
            onChange={(isOn) => set([note], isOn)}
          />
        </li>
      ))}
    </ul>
  );
  return (
    <Panel
      title="Export Auto Notes"
      about="With the prompts that they ask for"
      message={fault && <Bar kind="danger">{fault}</Bar>}
      onClose={onClose}
      buttons={
        <Button
          kind="primary"
          busy={isSaving}
          {...(chosen.size === 0 && { why: "You must select at least one Auto Note to export." })}
          onPress={() => void store()}
        >
          {`Export ${chosen.size}`}
        </Button>
      }
    >
      <div className={styles.line}>
        <Button onPress={() => set(all, true)}>Select All</Button>
        <Button onPress={() => set(all, false)}>Clear</Button>
      </div>
      <div className={styles.boxes}>{draw(tree)}</div>
    </Panel>
  );
}

export function ImportPanel({ onClose }: { onClose: () => void }) {
  const [read, setRead] = useState<ReturnType<typeof fromFile>>(null);
  const [fault, setFault] = useState<string | null>(null);
  const { save, isSaving } = useSave("importAutoNotes");
  const again = useListsAgain();
  const tell = useTell();
  const take = async (file: File | undefined) => {
    if (!file) return;
    const found = fromFile(await file.text());
    setRead(found);
    setFault(found ? null : "This file has no Auto Notes that Export wrote. Nothing was imported.");
  };
  const store = async () => {
    if (!read) return;
    const saved = await save({ Body: read });
    again("AutoNotes", "AutoNoteControls");
    if (!saved.ok) return setFault(faultText(saved.error));
    const { AutoNotes, AutoNoteControls } = saved.data;
    tell({ kind: "done", text: `Imported: ${AutoNotes} new Auto Notes, ${AutoNoteControls} new Prompts.` });
    onClose();
  };
  return (
    <Panel
      title="Import Auto Notes"
      message={fault && <Bar kind="danger">{fault}</Bar>}
      onClose={onClose}
      buttons={
        <Button
          kind="primary"
          busy={isSaving}
          {...(!read && { why: "Choose the file first." })}
          onPress={() => void store()}
        >
          Import
        </Button>
      }
    >
      <p>
        A file that Export has made, here or in the Windows app. The notes are added without a category. A prompt whose
        name is taken by another one gets a number behind it.
      </p>
      <label className={styles.stack}>
        File
        <input type="file" accept=".json" onChange={(event) => void take(event.target.files?.[0])} />
      </label>
      {read && (
        <p role="status">{`${read.AutoNotes.length} auto notes and ${read.AutoNoteControls.length} prompts in the file.`}</p>
      )}
    </Panel>
  );
}
