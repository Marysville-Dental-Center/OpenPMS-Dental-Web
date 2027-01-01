// SPDX-License-Identifier: AGPL-3.0-or-later
// Reasons underpaid: a note for the patient's bill, changed where the payments stand. It is saved by itself, and nothing else of the claim with it.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError } from "../../../api/client";
import { useUnsaved } from "../../../app/panel";
import { isCancelled } from "../../../app/questions";
import { isInDoubt } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button } from "../../../ui/Button";
import { NoteField } from "../../../ui/Field";
import styles from "./Claim.module.css";
import { wordsOf } from "./FinalizePayment";
import type { useClaimSaves } from "./saves";

export function Underpaid({
  text,
  etag,
  blocked,
  save,
}: {
  text: string;
  /** Of the claim as it is now. */
  etag: string;
  blocked: Blocked;
  save: ReturnType<typeof useClaimSaves>["save"];
}) {
  /** With the version on which one began to type: what comes later in the background is not what somebody has seen and decided on. */
  const [draft, setDraft] = useState<{ before: string; text: string; etag: string; isRefused: boolean } | null>(null);
  const [isSaving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; isDoubt: boolean } | null>(null);
  const memory = useQueryClient();
  // Once it was said that the claim is another one, saving again goes on from that one.
  if (draft?.isRefused && draft.etag !== etag) setDraft({ ...draft, etag, isRefused: false });
  const isChanged = draft !== null && draft.text !== text;
  const isOthers = draft !== null && draft.before !== text;
  useUnsaved(isChanged);
  const reason = blocked.needs || blocked.why;
  const end = () => {
    setDraft(null);
    setMessage(null);
  };
  const keep = async () => {
    if (draft === null || isSaving) return;
    setMessage(null);
    setSaving(true);
    const saved = await save({ Claim: { ReasonUnderPaid: draft.text } }, draft.etag);
    setSaving(false);
    if (saved.ok) return end();
    const { error } = saved;
    if (error instanceof ApiError && error.status === 412) {
      setMessage({ text: "Someone else changed this claim meanwhile. Look at it, and save again.", isDoubt: false });
      setDraft((now) => now && { ...now, isRefused: true });
      void memory.invalidateQueries({ queryKey: ["getClaimEdit"] });
    } else if (!isCancelled(error)) setMessage({ text: wordsOf(error), isDoubt: isInDoubt(error) });
  };
  return (
    <>
      <NoteField
        label="Reasons underpaid (shows on patient bill)"
        rows={2}
        value={draft?.text ?? text}
        readOnly={Boolean(reason)}
        onChange={(next) => setDraft((begun) => ({ before: text, etag, isRefused: false, ...begun, text: next }))}
      />
      {message && <Bar kind={message.isDoubt ? "warning" : "danger"}>{message.text}</Bar>}
      {isOthers && isChanged && (
        <Bar kind="warning">Someone else changed the reasons. They are now: {text || "(empty)"}</Bar>
      )}
      {(isChanged || message) && (
        <div className={styles.actions}>
          <Button
            kind="primary"
            {...blocked}
            busy={isSaving}
            aria={{ "aria-label": "Save the reasons" }}
            onPress={() => void keep()}
          >
            Save
          </Button>
          <Button aria={{ "aria-label": "Cancel the change of the reasons" }} onPress={end}>
            Cancel
          </Button>
        </div>
      )}
    </>
  );
}
