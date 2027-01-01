// SPDX-License-Identifier: AGPL-3.0-or-later
// A new custom tracking status for one or many claims (FormClaimCustomTrackingUpdate of the Windows app).
import { useState } from "react";
import { defsOf, isPrefOn } from "../../app/lists";
import { useUnsaved } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { ChoiceField, NoteField } from "../../ui/Field";
import { Panel } from "../../ui/Panel";
import { countText } from "./claims";
import type { Names } from "./names";
import styles from "./TrackingPanel.module.css";

const none = { value: 0, text: "None" };
/** So much the field of the database holds. */
const mostBytes = 65_535;

export function TrackingPanel({
  claims,
  names,
  onSaved,
  onClose,
}: {
  claims: readonly number[];
  names: Names;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [status, setStatus] = useState<number | null>(null);
  const [code, setCode] = useState(0);
  const [note, setNote] = useState("");
  const [fault, setFault] = useState<string>();
  const [error, setError] = useState<unknown>(null);
  const { save, isSaving } = useSave("updateClaimsCustomTracking");
  const ask = useAsk();
  useUnsaved(!isSaving && (status !== null || code !== 0 || note !== ""));

  const { Defs, Prefs } = names.lists;
  const statuses = names.definitions("ClaimCustomTracking").map(({ number, name }) => ({ value: number, text: name }));
  const codes = defsOf(Defs, "ClaimErrorCode");
  const about = codes.find(({ DefNum }) => DefNum === code)?.ItemValue;
  const isLong = new TextEncoder().encode(note).length > mostBytes;

  const done = async () => {
    if (status === null) return setFault("You must specify a Custom Track Status.");
    if (isLong) return;
    if (
      status === 0 &&
      !(await ask({
        title: "Set the status to none?",
        text: "Setting the status to none will disable filtering in the Outstanding Claims Report.",
        yes: "Set to None",
      }))
    )
      return;
    const saved = await save({
      Body: { ClaimNums: [...claims], TrackingDefNum: status, TrackingErrorDefNum: code, Note: note },
    });
    if (saved.ok) onSaved();
    else setError(saved.error);
  };
  const trouble = error ? troubleOf(error) : undefined;
  return (
    <Panel
      title="Custom Tracking Status Update"
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" busy={isSaving} onPress={() => void done()}>
            Save
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <div className={styles.fields}>
        <p>{`For ${countText(claims.length)}.`}</p>
        {trouble && (
          <Bar kind="danger">
            <strong>{trouble.title}</strong> {trouble.text}
          </Bar>
        )}
        <ChoiceField
          label="Custom Track Status"
          required
          value={status}
          choices={isPrefOn(Prefs, "ClaimTrackingStatusExcludesNone") ? statuses : [none, ...statuses]}
          onChange={(next) => {
            setStatus(next);
            setFault(undefined);
          }}
          fault={fault}
        />
        <ChoiceField
          label="Error Code"
          value={code}
          readOnly={codes.length === 0}
          choices={[none, ...codes.map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName }))]}
          onChange={setCode}
          hint={about || undefined}
        />
        <NoteField label="Note" value={note} onChange={setNote} fault={isLong ? "The note is too long." : undefined} />
      </div>
    </Panel>
  );
}
