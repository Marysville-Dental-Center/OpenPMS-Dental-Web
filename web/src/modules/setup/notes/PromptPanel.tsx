// SPDX-License-Identifier: AGPL-3.0-or-later
// Auto Note Prompt Edit (FormAutoNoteControlEdit.cs), with the answer that brings in another note (FormAutoNoteResponsePicker.cs).
import { useState } from "react";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { TextField } from "../../../ui/Field";
import { PickField } from "../../../ui/PickField";
import { EditList } from "../EditList";
import { RecordPanel } from "../RecordPanel";
import { changed, useTable } from "../table";
import {
  type AutoNote,
  answerWith,
  type Control,
  controlOf,
  kinds,
  type PromptDraft,
  promptDraftOf,
  promptFault,
  promptsIn,
} from "./autoNote";
import styles from "./Notes.module.css";

const table = {
  lists: ["AutoNoteControls"],
  key: "AutoNoteControlNum",
  get: "getAutoNoteControl",
  create: "createAutoNoteControl",
  update: "updateAutoNoteControl",
  remove: "deleteAutoNoteControl",
} as const;

export function PromptPanel({
  control,
  notes,
  readOnly,
  onClose,
}: {
  control: Control | undefined;
  notes: readonly AutoNote[];
  readOnly: boolean;
  onClose: () => void;
}) {
  const [first] = useState(() => promptDraftOf(control));
  const { save, remove, isSaving } = useTable<"AutoNoteControlNum", Control>(table);
  const [fault, setFault] = useState<string | null>(null);
  const ask = useAsk();
  const used = control ? notes.filter(({ MainText }) => promptsIn(MainText).includes(control.Descript)) : [];
  const erase = async () => {
    if (!control) return;
    const text = `It will not be available from any AutoNote.${used.length > 0 ? ` ${used.length} notes ask for it now.` : ""}`;
    if (!(await ask({ title: "Completely delete this prompt?", text, yes: "Delete", isDanger: true }))) return;
    const wrong = await remove(control);
    if (wrong === null) onClose();
    else setFault(wrong);
  };
  return (
    <RecordPanel<PromptDraft>
      title={control ? "Auto Note Prompt Edit" : "Add a prompt"}
      about={used.length > 0 ? `${used.length} notes ask for it` : undefined}
      first={first}
      readOnly={readOnly}
      faultOf={(draft) => promptFault(draft, control?.Descript ?? null)}
      onSave={(draft) => save(control, control ? changed(controlOf(draft), control) : controlOf(draft))}
      isSaving={isSaving}
      onClose={onClose}
      buttons={() =>
        control &&
        !readOnly && (
          <Button kind="danger" busy={isSaving} onPress={() => void erase()}>
            Delete
          </Button>
        )
      }
      fields={(draft) => [
        {
          kind: "text",
          name: "Descript",
          label: "Description",
          required: true,
          maxLength: 50,
          hint: used.length > 0 ? "The notes ask for it by this name" : undefined,
        },
        { kind: "choice", name: "ControlType", label: "Type", choices: kinds.map((value) => ({ value, text: value })) },
        { kind: "text", name: "ControlLabel", label: "Prompt text", maxLength: 255 },
        { kind: "note", name: "usual", label: "Default text", isOff: draft.ControlType !== "Text" },
        {
          kind: "own",
          label: "responses",
          isOff: draft.ControlType === "Text",
          show: (_, set) => (
            <Responses
              rows={draft.responses}
              notes={draft.ControlType === "OneResponse" ? notes : null}
              readOnly={readOnly}
              onChange={(responses) => set({ responses })}
            />
          ),
        },
      ]}
    >
      {fault && <p role="alert">{fault}</p>}
    </RecordPanel>
  );
}

function Responses({
  rows,
  notes,
  readOnly,
  onChange,
}: {
  rows: readonly string[];
  /** Null: an answer can't bring in a note. */
  notes: readonly AutoNote[] | null;
  readOnly: boolean;
  onChange: (rows: readonly string[]) => void;
}) {
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState<number | null>(null);
  const other = notes?.find(({ AutoNoteNum }) => AutoNoteNum === note);
  const add = () => {
    const text = typed.trim();
    if (!text) return;
    onChange([...rows, other ? answerWith(text, other.AutoNoteName) : text]);
    setTyped("");
    setNote(null);
  };
  return (
    <section aria-label="Possible responses" className={styles.stack}>
      <h3>Possible responses</h3>
      {rows.length > 0 && (
        <EditList
          label="Possible responses"
          rows={rows.map((text, at) => ({ text, at }))}
          columns={[
            {
              id: "text",
              head: "Response",
              kind: "text",
              text: (row) => row.text,
              mayEdit: () => !readOnly,
              onSave: async (row, text) => {
                onChange(rows.map((one, at) => (at === row.at ? text : one)).filter(Boolean));
                return null;
              },
            },
          ]}
          rowKey={(row) => row.at}
          nameOf={(row) => row.text}
          {...(!readOnly && {
            onOrder: (keys: readonly number[]) => onChange(keys.flatMap((at) => rows[at] ?? [])),
            menu: (row: { at: number }) => [
              { text: "Delete", onSelect: () => onChange(rows.filter((_, at) => at !== row.at)) },
            ],
          })}
        />
      )}
      {!readOnly && (
        <div className={styles.adding}>
          <TextField
            label="Add a response"
            value={typed}
            hint="Enter adds it"
            onChange={(next) => setTyped(next)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              add();
            }}
          />
          {notes && (
            <PickField
              label="Auto Note Response"
              hint="This answer brings in the note"
              none="None"
              canBeNone
              value={note}
              choices={notes.map(({ AutoNoteNum, AutoNoteName }) => ({ value: AutoNoteNum, text: AutoNoteName }))}
              onChange={setNote}
            />
          )}
          <Button icon="add" {...(!typed.trim() && { why: "Please enter a response text." })} onPress={add}>
            Add
          </Button>
        </div>
      )}
    </section>
  );
}
