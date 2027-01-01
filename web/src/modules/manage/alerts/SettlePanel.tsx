// SPDX-License-Identifier: AGPL-3.0-or-later
// Acknowledge and Resolve of the workflow's alerts, with a note (FormAlerts.ActOnWorkflowAsync).
import { useState } from "react";
import { ApiError } from "../../../api/client";
import { wordsFor } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { NoteField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import styles from "./Alerts.module.css";
import { isShared, isWorkflow, type WorkflowLine } from "./alerts";
import { useAlerts, useSettling } from "./useAlerts";

const words = {
  acknowledge: { title: "Acknowledge", done: "acknowledged", hint: "What was done about it. Nothing about patients." },
  resolve: { title: "Resolve", done: "resolved", hint: "What fixed it. Nothing about patients." },
} as const;

export function SettlePanel({
  how,
  lines,
  onClose,
}: {
  how: keyof typeof words;
  lines: readonly WorkflowLine[];
  onClose: () => void;
}) {
  const { title, done, hint } = words[how];
  const tell = useTell();
  const now = useAlerts();
  const { settle, isSaving } = useSettling(how);
  const [note, setNote] = useState("");
  const [trouble, setTrouble] = useState<string | null>(null);
  const isTooLong = note.trim().length > 1000;
  // What is settled meanwhile, by this person or by another one, doesn't go out again.
  const left = now.lines.filter(
    (one): one is WorkflowLine =>
      isWorkflow(one) && lines.some(({ key }) => key === one.key) && (how === "resolve" || one.isNew),
  );
  const save = async () => {
    setTrouble(null);
    const error = await settle(left, note);
    await now.refetch();
    if (error === null) {
      tell({ kind: "done", text: lines.length === 1 ? `The alert is ${done}.` : `The alerts are ${done}.` });
      return true;
    }
    const isItself = error instanceof ApiError && error.code === "resolves_itself";
    setTrouble(
      isItself ? "It is not resolved by hand: it goes away by itself once the work is done." : wordsFor(error),
    );
    return false;
  };
  const forWhom = lines.some(({ of }) => isShared(of)) ? "all whom it is for" : "everybody";
  return (
    <Panel
      title={title}
      about={lines.length === 1 ? lines[0]?.title : `${lines.length} workflow alerts`}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      isUnsaved={note.trim() !== "" && left.length > 0}
      buttons={
        <>
          <Button
            kind="primary"
            busy={isSaving}
            why={left.length === 0 ? "It is done already." : isTooLong ? "The note is too long." : undefined}
            onPress={() => void save().then((isDone) => isDone && onClose())}
          >
            {title}
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
      onClose={onClose}
    >
      <div className={styles.form}>
        <p>{`This counts for ${forWhom}.${how === "acknowledge" ? " It stays in the list until it is resolved." : ""}`}</p>
        {left.length > 0 && left.length < lines.length && (
          <p>{left.length === 1 ? "One is left to do." : `${left.length} are left to do.`}</p>
        )}
        <NoteField
          label="Note"
          hint={hint}
          fault={isTooLong ? "At most 1,000 letters." : undefined}
          value={note}
          onChange={setNote}
        />
      </div>
    </Panel>
  );
}
