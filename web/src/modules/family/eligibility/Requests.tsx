// SPDX-License-Identifier: AGPL-3.0-or-later
// A request to a payer: who was asked about and when, its note, deleting it, and those before it.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { otherText, useBegun } from "../../../app/begun";
import { Link } from "../../../app/Link";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card, Facts } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { NoteField } from "../../../ui/Field";
import { Nothing } from "../../../ui/States";
import { faultText } from "../insurance/FamilyPanel";
import { isChanged } from "../useDraft";
import { dateTime, nameFL } from "../words";
import styles from "./Eligibility.module.css";

type Request = Schemas["InsPlanBenefitRequest"];

export function RequestCard({
  edit: { Etrans, Ack },
  name,
  reread,
  onDeleted,
}: {
  edit: Schemas["EtransEdit"];
  /** Whom it is about. */
  name: string;
  reread: () => Promise<unknown>;
  onDeleted: () => void;
}) {
  const { missing, missingAny } = useRights();
  const ask = useAsk();
  const tell = useTell();
  const remove = useSave("deleteEligibilityRequest", {
    record: "the request",
    words: { done: "deleted", again: "Try again" },
  });
  const note = useSave("updateEtransNote", { record: "the note" });
  const [typed, setTyped] = useState<string | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  const begun = useBegun(typed !== null, { note: Etrans.Note ?? "", etag: Etrans.ETag });
  useUnsaved(typed !== null);
  const EtransNum = Etrans.EtransNum ?? 0;
  const mayNote = missingAny(["ClaimView", "ClaimSend", "InsPayCreate", "InsPlanEdit"]);
  const isReadOnly = Boolean(mayNote.needs || mayNote.why);

  const saveNote = async () => {
    setFault(null);
    const saved = await note.save({ Path: { EtransNum }, Body: { Note: typed ?? "" } }, { etag: begun.from.etag });
    if (saved.ok) {
      await reread();
      return setTyped(null);
    }
    begun.refused(saved.error);
    await reread();
    if (!isChanged(saved.error)) setFault(faultText(saved.error));
  };
  const deleteIt = async () => {
    setFault(null);
    // What the question is about is what is deleted, also when somebody changes it while it stands there.
    const { ETag } = Etrans;
    const isSure = await ask({
      title: "Delete this request?",
      text: "The request and its answer are deleted. What was taken over into the plan stays.",
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure) return;
    const gone = await remove.save({ Path: { EtransNum } }, { etag: ETag });
    if (gone.ok) {
      tell({ kind: "done", text: "Deleted." });
      return onDeleted();
    }
    await reread();
    setFault(
      isChanged(gone.error)
        ? "Nothing was deleted: this request has changed since, or its answer has come. Look at it, and delete it again if it is still to go."
        : faultText(gone.error),
    );
  };
  return (
    <Card
      title="Request"
      icon="mail"
      actions={
        <Button kind="subtle" busy={remove.isSaving} onPress={() => void deleteIt()} {...missing("InsPlanEdit")}>
          Delete
        </Button>
      }
    >
      <Facts
        facts={[
          { name: "About", value: name },
          { name: "Asked", value: dateTime(Etrans.DateTimeTrans) },
          { name: "Answered", value: Ack ? dateTime(Ack.DateTimeTrans) : "Not yet" },
          {
            name: "Message",
            value: <Link to={`/insurance/messages/${EtransNum}`}>Whole message</Link>,
          },
        ]}
      />
      {fault && <Bar kind="danger">{fault}</Bar>}
      {begun.isOther && <Bar kind="warning">{otherText(Etrans.Note)}</Bar>}
      <NoteField label="Note" rows={3} value={typed ?? Etrans.Note ?? ""} readOnly={isReadOnly} onChange={setTyped} />
      {typed !== null && (
        <div className={styles.foot}>
          <Button kind="primary" busy={note.isSaving} onPress={() => void saveNote()}>
            Save note
          </Button>
          <Button kind="subtle" onPress={() => setTyped(null)}>
            Cancel
          </Button>
        </div>
      )}
    </Card>
  );
}

/** For everybody of the family with this plan, the newest first. */
export const EarlierCard = ({
  items,
  shown,
  subscriber,
  onChoose,
}: {
  items: readonly Request[];
  shown: number | null;
  subscriber: string;
  onChoose: (EtransNum: number) => void;
}) => (
  <Card title="Requests" icon="history">
    {items.length === 0 ? (
      <Nothing>No payer was asked yet.</Nothing>
    ) : (
      <ul className={styles.list}>
        {items.map(({ EtransNum, Etype, DateTimeTrans, PatientName, Note }) => {
          const name = `${dateTime(DateTimeTrans)}, ${PatientName ? nameFL(PatientName) : subscriber}`;
          return (
            <li key={EtransNum}>
              {Etype === "Eligibility_CA" ? (
                // Canada's answers are no list of benefits. They are read where every message is.
                <Link to={`/insurance/messages/${EtransNum}`}>{name}</Link>
              ) : (
                <Button kind="link" pressed={EtransNum === shown} onPress={() => onChoose(EtransNum)}>
                  {name}
                </Button>
              )}
              {Note && <div className={styles.quiet}>{Note}</div>}
            </li>
          );
        })}
      </ul>
    )}
  </Card>
);
