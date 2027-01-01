// SPDX-License-Identifier: AGPL-3.0-or-later
// The note and time of one provider for a code, in the place of the usual ones (FormProcCodeNoteEdit.cs). Each is saved by itself.
import { useState } from "react";
import { type ListRows, useLists } from "../../../app/lists";
import { useUnsaved } from "../../../app/panel";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { ChoiceField, NoteField } from "../../../ui/Field";
import { PatternField } from "../PatternField";
import { changed, useTable } from "../table";
import styles from "./ProcedureCodes.module.css";

type Note = ListRows["ProcCodeNotes"];
interface Draft {
  ProvNum: number | null;
  ProcTime: string;
  Note: string;
}
const table = {
  lists: ["ProcCodeNotes"],
  key: "ProcCodeNoteNum",
  get: "getProcCodeNote",
  create: "createProcCodeNote",
  update: "updateProcCodeNote",
  remove: "deleteProcCodeNote",
} as const;

export function CodeNotes({
  code,
  isPlanned,
  providers,
  minutes,
  usual,
  readOnly,
}: {
  code: number;
  /** For a treatment-planned procedure; else for a completed one. */
  isPlanned: boolean;
  providers: readonly ListRows["Providers"][];
  /** Of one step of a time pattern. */
  minutes: number;
  /** What a new one begins with: the code's own time and note as they stand in the panel. */
  usual: Omit<Draft, "ProvNum">;
  readOnly: boolean;
}) {
  const [edited, setEdited] = useState<Note | "new" | null>(null);
  // Read here: the panel keeps what it was opened with, and each note is saved by itself meanwhile.
  const { lists } = useLists("ProcCodeNotes");
  const rows = (lists?.ProcCodeNotes ?? []).filter(
    (one) => one.CodeNum === code && (one.ProcStatus === "TP") === isPlanned,
  );
  const nameOf = (key: number | null) => providers.find(({ ProvNum }) => ProvNum === key)?.Abbr ?? "";
  return (
    <section className={styles.own} aria-label={isPlanned ? "TP'd notes of providers" : "Completed notes of providers"}>
      {rows.length > 0 && (
        <ul className={styles.notes}>
          {rows.map((one) => (
            <li key={one.ProcCodeNoteNum}>
              <div className={styles.head}>
                <strong>{nameOf(one.ProvNum)}</strong>
                <span className={styles.quiet}>{one.ProcTime}</span>
                {!readOnly && (
                  <Button kind="link" onPress={() => setEdited(one)}>
                    {`Edit the note of ${nameOf(one.ProvNum)}`}
                  </Button>
                )}
              </div>
              <p className={styles.text}>{one.Note}</p>
            </li>
          ))}
        </ul>
      )}
      {edited ? (
        <NoteForm
          key={edited === "new" ? 0 : edited.ProcCodeNoteNum}
          note={edited === "new" ? undefined : edited}
          first={edited === "new" ? { ProvNum: null, ...usual } : edited}
          code={code}
          isPlanned={isPlanned}
          providers={providers}
          minutes={minutes}
          onClose={() => setEdited(null)}
        />
      ) : (
        !readOnly && (
          <Button icon="add" onPress={() => setEdited("new")}>
            Add Note for one provider
          </Button>
        )
      )}
    </section>
  );
}

function NoteForm({
  note,
  first: { ProvNum, ProcTime, Note: text },
  code,
  isPlanned,
  providers,
  minutes,
  onClose,
}: {
  note: Note | undefined;
  first: Draft;
  code: number;
  isPlanned: boolean;
  providers: readonly ListRows["Providers"][];
  minutes: number;
  onClose: () => void;
}) {
  const [first] = useState<Draft>({ ProvNum, ProcTime, Note: text });
  const [draft, setDraft] = useState(first);
  const [fault, setFault] = useState<string | null>(null);
  const { save, remove, isSaving } = useTable<"ProcCodeNoteNum", Note>(table);
  const ask = useAsk();
  useUnsaved(JSON.stringify(draft) !== JSON.stringify(first));
  const set = (change: Partial<Draft>) => setDraft({ ...draft, ...change });
  const end = (answer: string | null) => (answer === null ? onClose() : setFault(answer));
  const store = async () => {
    if (!draft.ProvNum) return setFault("Please select a provider first.");
    const ProcStatus = isPlanned ? "TP" : "C";
    end(await save(note, note ? changed(draft, note) : { ...draft, CodeNum: code, ProcStatus }));
  };
  const erase = async () => {
    if (
      note &&
      (await ask({ title: "Delete?", text: "The code's own note counts then.", yes: "Delete", isCareful: true }))
    )
      end(await remove(note));
  };
  return (
    <fieldset className={styles.form}>
      <legend>{isPlanned ? "TP'd note of one provider" : "Completed note of one provider"}</legend>
      {fault && <Bar kind="danger">{fault}</Bar>}
      <ChoiceField
        label="Provider"
        required
        none="Choose a provider"
        value={draft.ProvNum}
        choices={providers
          .filter((one) => !one.IsHidden || one.ProvNum === note?.ProvNum)
          .map((one) => ({
            value: one.ProvNum,
            text: [one.Abbr, `${one.LName}${one.FName && `, ${one.FName}`}`].filter(Boolean).join(" - "),
          }))}
        onChange={(next) => set({ ProvNum: next })}
      />
      <PatternField
        label="Time Pattern of the provider"
        steps={draft.ProcTime}
        minutes={minutes}
        none="No time"
        onChange={(next) => set({ ProcTime: next })}
      />
      <NoteField kind="Procedure" label="Note of the provider" value={draft.Note} onChange={(Note) => set({ Note })} />
      <div className={styles.line}>
        <Button kind="primary" busy={isSaving} onPress={() => void store()}>
          Save the note
        </Button>
        <Button onPress={onClose}>Cancel the note</Button>
        {note && (
          <Button kind="danger" busy={isSaving} onPress={() => void erase()}>
            Delete the note
          </Button>
        )}
      </div>
    </fieldset>
  );
}
