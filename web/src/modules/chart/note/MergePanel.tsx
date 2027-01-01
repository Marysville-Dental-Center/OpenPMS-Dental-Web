// SPDX-License-Identifier: AGPL-3.0-or-later
// Procedure Note Merge: somebody else has saved this note while one was typing. One sees both, and the two joined, and chooses.
import { useState } from "react";
import { useSession } from "../../../app/session";
import type { Blocked } from "../../../ui/Button";
import { Button } from "../../../ui/Button";
import { NoteField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import { type Live, useNow } from "../live";
import { dateAndTime } from "../rows";
import { faultOf, mergedNote, newWords } from "./merge";
import styles from "./Note.module.css";
import type { Merging, Theirs } from "./useNoteSaves";

export function MergePanel({
  live,
  begun,
  mine,
  theirs,
  mayChange,
  onChoose,
  onClose,
}: {
  live: Live;
  /** The note when one began. */
  begun: string;
  mine: string;
  theirs: Theirs;
  /** Whether one may change the note as it is now. Otherwise only theirs can stay. */
  mayChange: Blocked;
  onChoose: (merging: Merging) => Promise<void>;
  onClose: () => void;
}) {
  const { lists } = useNow(live);
  const { User } = useSession().session;
  const [isSaving, setSaving] = useState(false);
  const [merged, setMerged] = useState(() => mergedNote(theirs.note, begun, mine));
  const fault = faultOf(merged);
  const choose = async (choice: Merging["choice"]) => {
    setSaving(true);
    await onChoose({ choice, ProcNoteNum: theirs.ProcNoteNum, ...(choice === "SaveMerged" && { merged }) });
    setSaving(false);
  };
  const author = [lists.user(theirs.UserNum)?.UserName, dateAndTime(theirs.time)].filter(Boolean).join(", ");
  return (
    <Panel
      title="Procedure Note Merge"
      about="Another user saved a newer note on this procedure while you were editing it. Choose which note to save, or edit the two together."
      onClose={onClose}
      buttons={
        <>
          <Button
            kind="primary"
            busy={isSaving}
            onPress={() => void choose("SaveMerged")}
            {...(fault ? { why: fault } : mayChange)}
          >
            Save Merged
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <Section
        title="Their note"
        actions={
          <>
            <span className={styles.quiet}>{author}</span>
            <Button busy={isSaving} onPress={() => void choose("KeepTheirs")}>
              Keep Theirs
            </Button>
          </>
        }
      >
        <Words begun={begun} note={theirs.note} />
      </Section>
      <Section
        title="Your note"
        actions={
          <>
            <span className={styles.quiet}>{`${User.UserName}, not saved`}</span>
            <Button busy={isSaving} onPress={() => void choose("KeepMine")} {...mayChange}>
              Keep Mine
            </Button>
          </>
        }
      >
        <Words begun={begun} note={mine} />
      </Section>
      <NoteField
        kind="Procedure"
        label="Merged note"
        hint="Theirs, a line, then what you added. You can edit it."
        rows={8}
        value={merged}
        onChange={setMerged}
        fault={fault}
      />
      {theirs.signers.length > 0 && (
        <p className={styles.quiet}>
          A text that differs from the one that was signed clears the signature. It is signed again then.
        </p>
      )}
    </Panel>
  );
}

/** A note, with what is new in it marked. */
function Words({ begun, note }: { begun: string; note: string }) {
  const [before, added, after] = newWords(begun, note);
  return (
    <p className={styles.words}>
      {before}
      {added && <mark>{added}</mark>}
      {after}
      {!note && "(empty)"}
    </p>
  );
}
