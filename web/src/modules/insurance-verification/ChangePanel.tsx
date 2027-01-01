// SPDX-License-Identifier: AGPL-3.0-or-later
// Who checks it, how far it is, and a note: for one row or for all that are marked. Only what was changed is sent.
import { useState } from "react";
import { defsOf } from "../../app/lists";
import { useTell } from "../../app/notice";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { fromArgb } from "../../ui/colors";
import { NoteField } from "../../ui/Field";
import { Panel, Section } from "../../ui/Panel";
import { PickField } from "../../ui/PickField";
import { phoneText } from "../../ui/phone";
import { assignable, keyOf, type Named, patientOf, type Row, userName } from "./rows";
import type { Work } from "./useWork";

/** Of all rows the same value, or that they differ. */
function shared<T>(rows: readonly Row[], read: (row: Row) => T): T | undefined {
  const [first, ...others] = rows.map(read);
  return others.every((one) => one === first) ? first : undefined;
}

export function ChangePanel({
  rows,
  lists,
  clinics,
  me,
  change,
  onClose,
}: {
  rows: readonly Row[];
  lists: Named;
  /** Chosen in the filter: then only who works there. */
  clinics: readonly number[];
  me: number | undefined;
  change: Work["change"];
  onClose: () => void;
}) {
  const tell = useTell();
  const [before] = useState(() => ({
    user: shared(rows, ({ InsVerify }) => InsVerify.UserNum || 0),
    status: shared(rows, ({ InsVerify }) => InsVerify.DefNum || 0),
    note: shared(rows, ({ InsVerify }) => InsVerify.Note ?? ""),
  }));
  const [user, setUser] = useState(before.user);
  const [status, setStatus] = useState(before.status);
  const [note, setNote] = useState(before.note);
  const [trouble, setTrouble] = useState("");
  const [isSaving, setSaving] = useState(false);
  const body = {
    ...(user !== undefined && user !== before.user && { UserNum: user }),
    ...(status !== undefined && status !== before.status && { DefNum: status }),
    ...(note !== undefined && note !== before.note && { Note: note }),
  };
  const isUnsaved = Object.keys(body).length > 0;
  const users = assignable(lists, clinics);
  const isOther = user !== undefined && user !== 0 && !users.some(({ value }) => value === user);
  const save = async () => {
    setTrouble("");
    setSaving(true);
    const fault = await change(rows, body);
    setSaving(false);
    if (fault) {
      setTrouble(fault);
      return false;
    }
    tell({ kind: "done", text: rows.length === 1 ? "Saved" : `Saved for ${rows.length} rows` });
    return true;
  };
  const various = rows.length > 1 ? "Various: stays as it is" : "None";
  return (
    <Panel
      title={rows.length === 1 && rows[0] ? patientOf(rows[0]) : `${rows.length} verifications`}
      about={
        rows.length === 1 && rows[0]
          ? [rows[0].CarrierName, phoneText(rows[0].CarrierPhone ?? "")].filter(Boolean).join(", ")
          : "Assignment, status and note"
      }
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      isUnsaved={isUnsaved}
      isSaving={isSaving}
      onClose={onClose}
      buttons={
        <>
          <Button
            kind="primary"
            busy={isSaving}
            why={isUnsaved ? undefined : "Nothing is changed."}
            onPress={() => void save().then((isSaved) => isSaved && onClose())}
          >
            Save
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <PickField
        label="Assigned to"
        none={user === undefined ? various : "Nobody"}
        canBeNone
        me={users.some(({ value }) => value === me) ? me : undefined}
        value={user || null}
        choices={[...users, ...(isOther ? [{ value: user, text: userName(lists.Userods, user) }] : [])]}
        onChange={(next) => setUser(next ?? 0)}
      />
      <PickField
        label="Status"
        none={status === undefined ? various : "None"}
        canBeNone
        value={status || null}
        choices={defsOf(lists.Defs, "InsuranceVerificationStatus").map((one) => ({
          value: one.DefNum,
          text: one.ItemName,
          color: fromArgb(one.ItemColor) ?? undefined,
        }))}
        onChange={(next) => setStatus(next ?? 0)}
      />
      <NoteField
        label="Note"
        rows={5}
        hint={
          note === undefined ? "They have different notes. What you write takes the place of all of them." : undefined
        }
        value={note ?? ""}
        onChange={setNote}
      />
      {rows.length > 1 && (
        <Section title="For">
          <ul>
            {rows.map((row) => (
              <li key={keyOf(row)}>{patientOf(row)}</li>
            ))}
          </ul>
        </Section>
      )}
    </Panel>
  );
}
