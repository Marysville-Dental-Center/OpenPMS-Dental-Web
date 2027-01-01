// SPDX-License-Identifier: AGPL-3.0-or-later
// The notes of a task, the oldest first. Who may change one does it in its place (FormTaskNoteEdit.cs).

import { type RefObject, useState } from "react";
import { useTell } from "../../app/notice";
import { lettersOf } from "../../app/patient";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { type Screen, useSave } from "../../app/saving";
import { useSure } from "../../app/sure";
import { Button } from "../../ui/Button";
import { Face } from "../../ui/Mark";
import { ApartFields } from "../../ui/wrong";
import { type AskedNote, AutoNoteField } from "./AutoNoteField";
import type { Editing, Note, Practice } from "./answers";
import { userName } from "./answers";
import { named, stored } from "./names";
import { ask, isGone } from "./reading";
import styles from "./Tasks.module.css";
import { TimeField } from "./TimeField";
import { dayAndTime } from "./times";

export const noNote = "Please enter a note, or delete this entry.";

export interface KeptNote {
  /** As it was when one began to change it. */
  first: Note;
  text: string;
  time: string | null;
}

export function Notes({
  data,
  practice,
  screens,
  onChanged,
  onAutoNote,
  kept,
}: {
  data: Pick<Editing, "Notes" | "References" | "May">;
  practice: Practice;
  screens: readonly Screen[];
  /** With `KeepDone`: the page saves the history's entry with the task. Without it each change stands for itself. */
  onChanged?: () => void;
  onAutoNote: (asked: AskedNote) => void;
  /** Where the composer takes the place of the notes: what was typed, for when they come back. */
  kept?: RefObject<KeptNote | null>;
}) {
  const [edited, setEdited] = useState<number | null>(kept?.current?.first.TaskNoteNum ?? null);
  const close = () => {
    if (kept) kept.current = null;
    setEdited(null);
  };
  if (data.Notes.length === 0) return null;
  return (
    <ul className={styles.notes}>
      {data.Notes.map((note) => {
        const author = userName(practice.Userods, note.UserNum);
        const { text } = named(note.Note ?? "", data.References);
        return (
          <li key={note.TaskNoteNum}>
            <Face letters={lettersOf(author)} size="small" />
            <div className={styles.main}>
              <p>
                <strong>{author}</strong> <span className={styles.quiet}>{dayAndTime(note.DateTimeNote)}</span>
              </p>
              {edited === note.TaskNoteNum ? (
                <ApartFields>
                  <EditNote {...{ note, data, screens, onChanged, onAutoNote, kept }} onClose={close} />
                </ApartFields>
              ) : (
                <p className={styles.text}>{text}</p>
              )}
            </div>
            {edited !== note.TaskNoteNum && data.May.EditNotes && (
              <Button kind="subtle" icon="edit" iconOnly onPress={() => setEdited(note.TaskNoteNum ?? null)}>
                {`Change the note of ${author}`}
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function EditNote({
  note,
  data,
  screens,
  onChanged,
  onAutoNote,
  kept,
  onClose,
}: {
  note: Note;
  data: Pick<Editing, "References" | "May">;
  screens: readonly Screen[];
  onChanged: (() => void) | undefined;
  onAutoNote: (asked: AskedNote) => void;
  kept: RefObject<KeptNote | null> | undefined;
  onClose: () => void;
}) {
  /** As it was when it was opened: the task is renewed meanwhile, and nobody's newer text is written over. */
  const [back] = useState(kept?.current);
  const [first] = useState(back?.first ?? note);
  const [shown] = useState(() => named(first.Note ?? "", data.References));
  const [text, setText] = useState(back?.text ?? shown.text);
  const [time, setTime] = useState(back ? back.time : (first.DateTimeNote ?? null));
  const [isUnread, setUnread] = useState(false);
  const [fault, setFault] = useState<string | null>(null);
  const change = useSave("updateTaskNote");
  const erase = useSave("deleteTaskNote");
  const tell = useTell();
  const sure = useSure();
  const { missing } = useRights();
  const Path = { TaskNoteNum: note.TaskNoteNum ?? 0 };
  const KeepDone = onChanged !== undefined;

  const say = (error: unknown) => {
    const { title, text: what } = troubleOf(error);
    tell({ kind: "danger", text: isGone(error) ? "The task for this note was deleted." : `${title}. ${what}` });
  };
  const end = () => {
    onChanged?.();
    onClose();
  };
  const save = async () => {
    if (!text.trim()) return setFault(noNote);
    if (isUnread || !time) return setFault("Please fix date.");
    if (text === shown.text && time === first.DateTimeNote) return onClose();
    // The version of a note isn't in the answer about its task, so it is read first. Somebody else's newer text isn't written over.
    const now = await ask("getTaskNote", { Path }).catch((error: unknown) => say(error));
    if (!now) return;
    if (now.data.Note !== first.Note)
      return setFault("Someone else has changed this note just now. Close and open it again.");
    const saved = await change.save(
      { Path, Body: { Note: stored(text, shown.spans), DateTimeNote: time, ...(KeepDone && { KeepDone }) } },
      { etag: now.etag, screens },
    );
    if (saved.ok) end();
    else say(saved.error);
  };
  const remove = async () => {
    const question = { title: "Delete this note?", text: shown.text, yes: "Delete", isDanger: true };
    const now = await sure(
      question,
      () => ask("getTaskNote", { Path }),
      ({ Note }) => Note === first.Note,
    ).catch((error: unknown) => say(error));
    if (!now) return;
    if (now.data.Note !== first.Note)
      return setFault("Someone else has changed this note just now. Close and open it again.");
    const saved = await erase.save({ Path, ...(KeepDone && { Query: { KeepDone } }) }, { etag: now.etag, screens });
    if (saved.ok) end();
    else say(saved.error);
  };
  return (
    <>
      <AutoNoteField
        label="Note"
        labelHidden
        value={text}
        fault={fault}
        onChange={(next) => {
          setText(next);
          if (kept?.current) kept.current = { ...kept.current, text: next };
        }}
        onAutoNote={(asked) => {
          if (kept) kept.current = { first, text, time };
          onAutoNote(asked);
        }}
      />
      <TimeField
        label="Date / Time"
        value={time}
        onChange={(next, isWrong) => {
          setTime(next);
          setUnread(isWrong);
        }}
      />
      <div className={styles.line}>
        <Button kind="primary" onPress={() => void save()} busy={change.isSaving}>
          Save note
        </Button>
        <Button onPress={onClose}>Cancel</Button>
        <Button
          kind="subtle"
          icon="remove"
          {...missing("TaskDelete")}
          onPress={() => void remove()}
          busy={erase.isSaving}
        >
          Delete
        </Button>
      </div>
    </>
  );
}
