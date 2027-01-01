// SPDX-License-Identifier: AGPL-3.0-or-later
// A description or a note of a task, with Auto Note and, as long as prompts are open in it, Edit Auto Note (FormTaskEdit:772, :1684,
// FormTaskNoteEdit:62). Where the composer stands is the matter of whoever shows the field: beside a page, or in the place of a panel.
import { type SyntheticEvent, useRef } from "react";
import { hasPrompts, insertAt } from "../../app/autoNotes";
import { Button } from "../../ui/Button";
import { NoteField, type NoteFieldProps } from "../../ui/Field";
import styles from "./Tasks.module.css";

/** What the composer is opened for. */
export interface AskedNote {
  /** Edit Auto Note: the whole text, whose prompts are still to be answered. */
  text?: string;
  insert: (words: string) => void;
}

const caretOf = (target: EventTarget): number | null =>
  target instanceof HTMLTextAreaElement ? target.selectionStart : null;

export function AutoNoteField({
  onAutoNote,
  ...field
}: NoteFieldProps & { label: string; onAutoNote: (asked: AskedNote) => void }) {
  const { label, value, readOnly } = field;
  const caret = useRef<number | null>(null);
  // While one composes beside the page, the fields go on: the words go into what stands there by then.
  const now = useRef(field);
  now.current = field;
  const insert = (words: string) => now.current.onChange(insertAt(now.current.value, words, caret.current));
  return (
    <div
      className={styles.column}
      onSelect={(event: SyntheticEvent) => {
        caret.current = caretOf(event.target);
      }}
    >
      <NoteField kind="Task" {...field} />
      {!readOnly && (
        <div className={styles.line}>
          <Button aria={{ "aria-label": `Auto Note, ${label}` }} onPress={() => onAutoNote({ insert })}>
            Auto Note
          </Button>
          {hasPrompts(value) && (
            <Button
              aria={{ "aria-label": `Edit Auto Note, ${label}` }}
              onPress={() => onAutoNote({ text: value, insert: (words) => now.current.onChange(words) })}
            >
              Edit Auto Note
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
