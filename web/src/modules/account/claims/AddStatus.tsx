// SPDX-License-Identifier: AGPL-3.0-or-later
// A line for the Status History of a claim: who called the insurance, and what it said. Also one that is there already.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useUnsaved } from "../../../app/panel";
import { isInDoubt } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { useAsk } from "../../../ui/Dialog";
import { NoteField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import type { Lists } from "../lists";
import styles from "./Claim.module.css";
import type { Data } from "./claim-rows";
import { wordsOf } from "./FinalizePayment";
import { OfClaim, type Opened } from "./OfClaim";
import { useClaimSaves } from "./saves";

interface Begun {
  /** What its note begins with. */
  note?: string;
  onSaved?: (TrackingErrorDefNum: number) => void;
}
export const AddStatus = ({ note, onSaved, ...given }: Opened & Begun) => (
  <OfClaim title="Add Status" {...given}>
    {(read) => (
      <Form
        title="Add Status"
        {...read}
        {...(note !== undefined && { note })}
        {...(onSaved && { onSaved })}
        onClose={given.onClose}
      />
    )}
  </OfClaim>
);

type Entry = Schemas["ClaimTracking"];
/** One that is there: its version goes with the save. The claim then has the status of this entry, whichever it is. */
export const EditStatus = ({ ClaimTrackingNum, ...given }: Opened & { ClaimTrackingNum: number }) => (
  <OfClaim title="Edit Status" {...given}>
    {(read) => <Stored {...read} ClaimTrackingNum={ClaimTrackingNum} onClose={given.onClose} />}
  </OfClaim>
);

interface Read {
  data: Data;
  lists: Lists;
  onClose: () => void;
}
function Stored({ ClaimTrackingNum, ...given }: Read & { ClaimTrackingNum: number }) {
  const { data, error } = useApi("getClaimTracking", { Path: { ClaimTrackingNum } });
  // newest: the form keeps the first one that it gets
  if (data) return <Form title="Edit Status" {...given} stored={{ entry: data.data, etag: data.etag ?? "" }} />;
  return (
    <Panel title="Edit Status" onClose={given.onClose}>
      {error ? <Bar kind="danger">{wordsOf(error)}</Bar> : <Loading />}
    </Panel>
  );
}

const none = { value: 0, text: "None" };
const noFilter =
  "Setting the status to none will disable filtering in the Outstanding Claims Report. Do you wish to set the status of this claim to none?";

function Form({
  title,
  data,
  lists,
  stored,
  note = "",
  onSaved,
  onClose,
}: Read & Begun & { title: string; stored?: { entry: Entry; etag: string } }) {
  const saves = useClaimSaves({ ClaimNum: data.ClaimNum, ETag: data.Claim.ETag });
  const ask = useAsk();
  const [first] = useState(stored);
  const withoutNone = lists.isOn("ClaimTrackingStatusExcludesNone");
  const before = {
    // None that isn't allowed any more has to be chosen anew.
    status: first ? first.entry.TrackingDefNum || (withoutNone ? null : 0) : null,
    error: first?.entry.TrackingErrorDefNum ?? 0,
    Note: first ? (first.entry.Note ?? "") : note,
  };
  const [status, setStatus] = useState<number | null>(before.status);
  const [error, setError] = useState(before.error);
  const [Note, setNote] = useState(before.Note);
  const [message, setMessage] = useState<{ text: string; isDoubt: boolean } | null>(null);
  const [isSaving, setSaving] = useState(false);
  const isChanged = status !== before.status || error !== before.error || Note !== before.Note;
  useUnsaved(isChanged);
  const choices = (category: string, now: number | null) =>
    lists
      .defs(category)
      .filter((one) => !one.IsHidden || one.DefNum === now)
      .map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName }));
  const errors = choices("ClaimErrorCode", error);

  const save = async () => {
    if (isSaving) return false;
    const fault =
      (status === null && "You must specify a Custom Track Status.") ||
      (lists.isOn("ClaimTrackingRequiresError") && errors.length > 0 && !error && "You must specify an error code.");
    setMessage(fault ? { text: fault, isDoubt: false } : null);
    if (fault || status === null) return false;
    if (status === 0 && !(await ask({ title: "Set the status to none?", text: noFilter, yes: "OK" }))) return false;
    setSaving(true);
    // The status always goes, as the claim takes it from the line that was saved last.
    const changes = {
      TrackingDefNum: status,
      ...(error !== before.error && { TrackingErrorDefNum: error }),
      ...(Note !== before.Note && { Note }),
    };
    const saved = first
      ? await saves.changeTracking(first.entry.ClaimTrackingNum ?? 0, changes, first.etag)
      : await saves.track({ TrackingDefNum: status, TrackingErrorDefNum: error, Note });
    setSaving(false);
    if (saved.ok) {
      onClose();
      onSaved?.(error);
    } else setMessage({ text: wordsOf(saved.error), isDoubt: isInDoubt(saved.error) });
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
          required
          value={status}
          choices={[...(withoutNone ? [] : [none]), ...choices("ClaimCustomTracking", status)]}
          onChange={setStatus}
        />
        <PickField
          label="Error"
          value={error}
          readOnly={errors.length === 0}
          // What the practice has written about the code.
          hint={lists.find("Defs", "DefNum", error)?.ItemValue || undefined}
          choices={[none, ...errors]}
          onChange={(next) => setError(next ?? 0)}
        />
        <NoteField kind="ClaimCustomTrack" label="Log Note" rows={4} value={Note} onChange={setNote} />
      </div>
    </Panel>
  );
}
