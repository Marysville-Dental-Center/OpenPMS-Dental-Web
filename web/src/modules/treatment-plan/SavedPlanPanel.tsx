// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel of a saved plan. Once it is signed nothing of it can be changed, until the signature is cleared.
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import type { Answer } from "../../api/client";
import type { Operations } from "../../api/types";
import { useApi } from "../../app/data";
import { useTell } from "../../app/notice";
import { PatientField } from "../../app/PatientField";
import { useUnsaved } from "../../app/panel";
import { useRights } from "../../app/rights";
import { Bar } from "../../ui/Bar";
import { type Blocked, Button, blockedText } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { shortDate } from "../../ui/dates";
import { ChoiceField, Fields, NoteField, TextField } from "../../ui/Field";
import { Panel, Section } from "../../ui/Panel";
import { savedPlanActions } from "./actions";
import { isLocked, isSigned, savedDraftOf, savedFaults, savedPlanBody } from "./editing";
import { clashWords, useOnLatest } from "./latest";
import type { Lists } from "./lists";
import { dayOf } from "./plans";
import { gone, Read, Trouble } from "./Read";
import { useLists } from "./reading";
import { usePlanSaves } from "./saves";
import { timeOf } from "./scheduled";
import type { NotDone } from "./sending";
import styles from "./TreatmentPlan.module.css";

type Stored = Operations["getTreatPlan"]["Answer"];
const nothing = () => {};
const isOff = (blocked: Blocked) => blockedText(blocked) !== undefined;

/** "Signed by the patient on 12/31/2026 at 9:08 AM, and by Dr. Example." */
export function signedBy(plan: Stored): string {
  const when = (moment: string | null | undefined) =>
    moment ? ` on ${shortDate(dayOf(moment))} at ${timeOf(moment)}` : "";
  const name = (typed: string | undefined, otherwise: string) => typed?.trim() || otherwise;
  const patient =
    plan.Signature && `the patient${plan.SignatureText ? `, ${plan.SignatureText},` : ""}${when(plan.DateTSigned)}`;
  const practice =
    plan.SignaturePractice && `${name(plan.SignaturePracticeText, "the practice")}${when(plan.DateTPracticeSigned)}`;
  return `Signed by ${[patient, practice].filter(Boolean).join(", and by ")}.`;
}

export function SavedPlanPanel({
  PatNum,
  TreatPlanNum,
  onClose,
}: {
  PatNum: number;
  TreatPlanNum: number;
  onClose: () => void;
}) {
  const answer = useApi("getTreatPlan", { Path: { TreatPlanNum } }, { shown: { PatNums: [PatNum] } });
  const { lists, error, retry } = useLists();
  if (answer.data && lists)
    return (
      <SavedPlan
        // Another signature is another question: one begins anew with it. What else somebody changes shows beside what is typed.
        key={[answer.data.data.Signature, answer.data.data.SignaturePractice].join()}
        PatNum={PatNum}
        read={answer.data}
        lists={lists}
        isGone={Boolean(answer.error)}
        onClose={onClose}
      />
    );
  return (
    <Panel title="Edit Treatment Plan" onClose={onClose}>
      <Read
        data={undefined}
        error={answer.error ?? error}
        retry={() => {
          void answer.refetch();
          if (error) retry();
        }}
        gone={gone}
      >
        {() => null}
      </Read>
    </Panel>
  );
}

function SavedPlan({
  PatNum,
  read,
  lists,
  isGone,
  onClose,
}: {
  PatNum: number;
  read: Answer<Stored>;
  lists: Lists;
  isGone: boolean;
  onClose: () => void;
}) {
  const plan = read.data;
  const rights = useRights();
  const tell = useTell();
  const saves = usePlanSaves(PatNum);
  const router = useRouter();
  const { draft, change, isClash } = useOnLatest(savedDraftOf(plan), read.etag);
  const [dateFault, setDateFault] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<NotDone | null>(null);
  const isLockedNow = isLocked(plan, draft);
  const isChanged = savedPlanBody(plan, draft) !== null;
  useUnsaved(isChanged);
  const may = savedPlanActions({ DateTP: plan.DateTP, isSigned: isSigned(plan), isLocked: isLockedNow }, rights);
  const faults = savedFaults(draft);
  const person = (UserNum: number | null | undefined) => (UserNum ? (lists.user(UserNum) ?? "(unknown)") : "");
  // Whoever is gone or hidden since stays until another one is chosen.
  const presenters = [
    { value: 0, text: "None" },
    ...(draft.UserNumPresenter && !lists.users.some((user) => user.UserNum === draft.UserNumPresenter)
      ? [{ value: draft.UserNumPresenter, text: person(draft.UserNumPresenter) }]
      : []),
    ...lists.users.map((user) => ({ value: user.UserNum, text: user.UserName })),
  ];

  const save = async () => {
    if (faults.DateTP || faults.Heading || dateFault) return false;
    const done = await saves.saveSaved(read, draft);
    if (done.is === "done" || done.is === "nothing") {
      if (done.is === "done") tell({ kind: "done", text: "The plan is saved" });
      onClose();
      return true;
    }
    setTrouble(done);
    return false;
  };
  const remove = async () => {
    const { TreatPlanNum = 0, Heading = "" } = plan;
    const done = await saves.deletePlan({ TreatPlanNum, Heading, TPStatus: "Saved" }, read.etag);
    if (done.is === "done") onClose();
    else if (done.is !== "nothing") setTrouble(done);
  };
  const file = plan.Document;
  // One's own missing right is said once, above the fields; the signature says it where there is one.
  const reason = !isLockedNow && isOff(may.fields) ? blockedText(may.fields) : undefined;
  return (
    <Panel
      title="Edit Treatment Plan"
      message={
        isGone || trouble || isClash || isSigned(plan) || reason ? (
          <>
            {isGone && <Bar kind="warning">{gone}</Bar>}
            {isClash && <Bar kind="warning">{clashWords}</Bar>}
            <Trouble of={trouble} />
            {isSigned(plan) && (
              <Bar kind="info">
                {isLockedNow
                  ? `${signedBy(plan)} Nothing can be changed until the signature is cleared.`
                  : "The signature is cleared when you save."}
              </Bar>
            )}
            {reason && <Bar kind="info">{reason}</Bar>}
          </>
        ) : undefined
      }
      isUnsaved={isChanged}
      isSaving={saves.isSaving}
      {...(!isLockedNow && !isOff(may.heading) && { onSave: save })}
      onClose={onClose}
      buttons={
        <>
          {isLockedNow && (
            <Button kind="danger" {...may.clearSignature} onPress={() => change({ clearsSignatures: true })}>
              Clear Signature
            </Button>
          )}
          <Button kind="danger" {...may.remove} onPress={() => void remove()}>
            Delete
          </Button>
        </>
      }
    >
      <Fields>
        <DateField
          label="Date"
          value={draft.DateTP}
          fault={faults.DateTP}
          readOnly={isOff(may.fields)}
          onChange={(DateTP, fault) => {
            setDateFault(fault);
            change({ DateTP });
          }}
        />
        <TextField
          label="Heading"
          value={draft.Heading}
          fault={faults.Heading}
          maxLength={255}
          readOnly={isOff(may.heading)}
          onChange={(Heading) => change({ Heading })}
        />
        <NoteField
          kind="TreatPlan"
          label="Note"
          value={draft.Note}
          rows={4}
          readOnly={isOff(may.fields)}
          onChange={(Note) => change({ Note })}
        />
        {!lists.hidesPublicHealth && (
          <PatientField
            label="Responsible Party"
            value={draft.ResponsParty}
            canBeNone
            readOnly={isOff(may.fields)}
            onChange={(ResponsParty) => change({ ResponsParty })}
          />
        )}
        <ChoiceField
          label="Presenter"
          value={draft.UserNumPresenter ?? 0}
          choices={presenters}
          readOnly={isOff(may.presenter)}
          onChange={(number) => change({ UserNumPresenter: number || null })}
        />
        <TextField label="Entered by" value={person(plan.SecUserNumEntry)} readOnly onChange={nothing} />
      </Fields>
      {plan.DocNum && !draft.detachesDocument && (
        <Section
          title="Signed Document"
          actions={
            <span className={styles.actions}>
              <Button
                {...(file?.IsFileThere === false && { why: "The file can't be reached." })}
                {...(!file && { why: "The document is missing." })}
                onPress={() => router.history.push(`/treatment-plans/${plan.TreatPlanNum}/sign?copy=1`)}
              >
                View
              </Button>
              <Button {...may.fields} onPress={() => change({ detachesDocument: true })}>
                Detach
              </Button>
            </span>
          }
        >
          <p>
            {file ? file.Description || "Treatment plan" : "(Missing Document)"}
            {file?.IsFileThere === false && " (Unreachable File)"}
          </p>
        </Section>
      )}
    </Panel>
  );
}
