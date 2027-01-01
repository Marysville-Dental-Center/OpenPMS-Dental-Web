// SPDX-License-Identifier: AGPL-3.0-or-later
// A line for the Status History of a claim: who called the insurance, and what it said.
import { useState } from "react";
import { useUnsaved } from "../../../app/panel";
import { isInDoubt } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { NoteField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import type { Lists } from "../lists";
import styles from "./Claim.module.css";
import type { Data } from "./claim-rows";
import { wordsOf } from "./FinalizePayment";
import { OfClaim, type Opened } from "./OfClaim";
import { useClaimSaves } from "./saves";

const title = "Add Status";
export const AddStatus = (given: Opened) => (
  <OfClaim title={title} {...given}>
    {(read) => <Form {...read} onClose={given.onClose} />}
  </OfClaim>
);

function Form({ data, lists, onClose }: { data: Data; lists: Lists; onClose: () => void }) {
  const saves = useClaimSaves({ ClaimNum: data.ClaimNum, ETag: data.Claim.ETag });
  const [status, setStatus] = useState<number | null>(null);
  const [error, setError] = useState<number | null>(null);
  const [Note, setNote] = useState("");
  const [message, setMessage] = useState<{ text: string; isDoubt: boolean } | null>(null);
  const [isSaving, setSaving] = useState(false);
  const isChanged = status !== null || error !== null || Note !== "";
  useUnsaved(isChanged);
  const choices = (category: string) =>
    lists
      .defs(category)
      .filter((one) => !one.IsHidden)
      .map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName }));

  const save = async () => {
    if (isSaving) return false;
    if (!isChanged) {
      setMessage({ text: "Choose a status, or write a note.", isDoubt: false });
      return false;
    }
    setMessage(null);
    setSaving(true);
    const saved = await saves.track({ TrackingDefNum: status ?? 0, TrackingErrorDefNum: error ?? 0, Note });
    setSaving(false);
    if (saved.ok) onClose();
    else setMessage({ text: wordsOf(saved.error), isDoubt: isInDoubt(saved.error) });
    return saved.ok;
  };
  return (
    <Panel
      title={title}
      onClose={onClose}
      isUnsaved={isChanged}
      isSaving={isSaving}
      onSave={save}
      message={
        message && (
          <Bar kind={message.isDoubt ? "warning" : "danger"} onClose={() => setMessage(null)}>
            {message.text}
          </Bar>
        )
      }
    >
      <div className={styles.panel}>
        <PickField
          label="Status"
          none="None"
          canBeNone
          value={status}
          choices={choices("ClaimCustomTracking")}
          onChange={setStatus}
        />
        <PickField
          label="Error"
          none="None"
          canBeNone
          value={error}
          choices={choices("ClaimErrorCode")}
          onChange={setError}
        />
        <NoteField label="Log Note" rows={4} value={Note} onChange={setNote} />
      </div>
    </Panel>
  );
}
