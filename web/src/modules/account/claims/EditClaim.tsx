// SPDX-License-Identifier: AGPL-3.0-or-later
// What can be changed on a claim beside its procedures. Only what was changed is sent (claim-save.ts).
import { useState } from "react";
import { ApiError } from "../../../api/client";
import { useUnsaved } from "../../../app/panel";
import { isCancelled } from "../../../app/questions";
import { isInDoubt } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { CheckField, ChoiceField, Fields, NoteField, TextField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import type { Lists } from "../lists";
import styles from "./Claim.module.css";
import { accidentChoices, relationChoices } from "./claim-facts";
import type { Data } from "./claim-rows";
import { type Edit, saveBody, saveFault, saveQuestions } from "./claim-save";
import { statusChoices } from "./claim-state";
import { wordsOf } from "./FinalizePayment";
import { OfClaim, type Opened } from "./OfClaim";
import { useClaimSaves } from "./saves";

const title = "Edit Claim";
interface ForNew {
  /** Of a claim that was made just now: this save keeps it. */
  isNew?: boolean;
  onSaved?: () => void;
}
export const EditClaim = (given: Opened & ForNew) => (
  <OfClaim title={title} {...given}>
    {(read) => <Form {...read} {...given} />}
  </OfClaim>
);

type Day = "DateService" | "DateSentOrig" | "DateSent" | "DateReceived" | "AccidentDate";
type Text =
  "AccidentST" | "RefNumString" | "PreAuthString" | "PriorAuthorizationNumber" | "ClaimIdentifier" | "OrigRefNum";

function Form({
  data: read,
  lists,
  onClose,
  isNew = false,
  onSaved,
}: { data: Data; lists: Lists; onClose: () => void } & ForNew) {
  /** As it was when one began. Who saves over something newer is told. */
  const [data] = useState(read);
  const { Claim } = data;
  const today = useToday();
  const ask = useAsk();
  const saves = useClaimSaves({ ClaimNum: data.ClaimNum, ETag: Claim.ETag });
  const [edit, setEdit] = useState<Edit>({});
  const [wrong, setWrong] = useState<Partial<Record<Day, boolean>>>({});
  const [message, setMessage] = useState<{ text: string; isDoubt: boolean } | null>(null);
  const [isSaving, setSaving] = useState(false);
  const isChanged = saveBody(data, edit, { today }) !== undefined || Object.values(wrong).some(Boolean);
  useUnsaved(isChanged);
  const now = { ...Claim, ...edit };
  const change = (next: Edit) => setEdit((before) => ({ ...before, ...next }));
  const tell = (text: string, isDoubt = false) => {
    setMessage({ text, isDoubt });
    return false;
  };

  const save = async () => {
    if (isSaving) return false;
    setMessage(null);
    if (Object.values(wrong).some(Boolean)) return tell("Please fix data entry errors first.");
    const body = saveBody(data, edit, { today, isNew });
    if (!body) {
      onClose();
      return true;
    }
    const fault = saveFault(data, edit, lists);
    if (fault) return tell(fault);
    for (const text of saveQuestions(data, edit, lists))
      if (!(await ask({ title, text, yes: "Continue" }))) return false;
    setSaving(true);
    const saved = await saves.save(body);
    setSaving(false);
    if (saved.ok) {
      onClose();
      onSaved?.();
    } else if (saved.error instanceof ApiError && saved.error.status === 412)
      tell(
        "Someone else changed this claim meanwhile. What you typed is not saved; close the panel to see the claim as it is now.",
      );
    else if (!isCancelled(saved.error)) tell(wordsOf(saved.error), isInDoubt(saved.error));
    return saved.ok;
  };

  const dayField = (name: Day, label: string) => (
    <DateField
      label={label}
      value={now[name] ?? null}
      onChange={(day, fault) => {
        change({ [name]: day });
        setWrong((before) => ({ ...before, [name]: fault !== null }));
      }}
    />
  );
  const textField = (name: Text, label: string) => (
    <TextField label={label} value={now[name] ?? ""} onChange={(text) => change({ [name]: text })} />
  );
  const provider = (name: "ProvBill" | "ProvTreat", label: string) => (
    <PickField
      label={label}
      none="None"
      value={now[name] || null}
      choices={lists
        .all("Providers")
        .filter((one) => !one.IsHidden || one.ProvNum === now[name])
        .map((one) => ({
          value: one.ProvNum,
          short: one.Abbr,
          text: [one.LName, one.FName].filter(Boolean).join(", ") || one.Abbr,
        }))}
      onChange={(ProvNum) => change({ [name]: ProvNum })}
    />
  );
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
        <Fields>
          <ChoiceField
            label="Claim Status"
            value={now.ClaimStatus ?? ""}
            choices={statusChoices(data, lists)}
            onChange={(ClaimStatus) => change({ ClaimStatus })}
          />
          <ChoiceField
            label="Relationship"
            value={now.PatRelat ?? "Self"}
            choices={relationChoices}
            onChange={(PatRelat) => change({ PatRelat })}
          />
          {dayField("DateService", "Date of Service")}
          {dayField("DateSentOrig", "Date Orig Sent")}
          {dayField("DateSent", "Date Sent")}
          {dayField("DateReceived", "Date Received")}
          {provider("ProvBill", "Billing Provider")}
          {provider("ProvTreat", "Treating Provider")}
          <PickField
            label="ClaimForm"
            none="None"
            value={now.ClaimForm || null}
            choices={lists
              .all("ClaimForms")
              .filter((one) => !one.IsHidden || one.ClaimFormNum === now.ClaimForm)
              .map((one) => ({ value: one.ClaimFormNum ?? 0, text: one.Description ?? "" }))}
            onChange={(ClaimForm) => change({ ClaimForm })}
          />
          {lists.hasClinics && (
            <PickField
              label="Clinic"
              none="Unassigned"
              canBeNone
              value={now.ClinicNum || null}
              choices={lists
                .all("Clinics")
                .filter((one) => !one.IsHidden || one.ClinicNum === now.ClinicNum)
                .map((one) => ({ value: one.ClinicNum, text: one.Abbr }))}
              onChange={(ClinicNum) => change({ ClinicNum })}
            />
          )}
        </Fields>
        <Section title="Accident, numbers and note">
          <Fields>
            <ChoiceField
              label="Employment Related"
              value={now.EmployRelated ?? "Unknown"}
              choices={(["Unknown", "Yes", "No"] as const).map((value) => ({ value, text: value }))}
              onChange={(EmployRelated) => change({ EmployRelated })}
            />
            <ChoiceField
              label="Accident Related"
              value={now.AccidentRelated ?? ""}
              choices={accidentChoices}
              onChange={(AccidentRelated) => change({ AccidentRelated })}
            />
            {now.AccidentRelated && (
              <>
                {dayField("AccidentDate", "Accident Date")}
                {textField("AccidentST", "Accident State")}
              </>
            )}
            {textField("RefNumString", "Referral Number")}
            {textField("PreAuthString", "Predeterm Number")}
          </Fields>
          <CheckField label="Is For Ortho" checked={now.IsOrtho ?? false} onChange={(IsOrtho) => change({ IsOrtho })} />
          <NoteField
            label="Claim Note (this will show on the claim when submitted)"
            rows={3}
            value={now.ClaimNote ?? ""}
            onChange={(ClaimNote) => change({ ClaimNote })}
          />
          <p className={styles.quiet}>
            Place of Service and Crown, Bridge, or Denture are changed in the Windows app for now, as the claim's
            procedures change with them.
          </p>
        </Section>
        <Section title="Correction and identifiers">
          <Fields>
            <ChoiceField
              label="Correction Type"
              value={now.CorrectionType ?? "Original"}
              choices={(["Original", "Replacement", "Void"] as const).map((value) => ({ value, text: value }))}
              onChange={(CorrectionType) => change({ CorrectionType })}
            />
            {textField("ClaimIdentifier", "Claim Identifier (CLM01)")}
            {textField("PriorAuthorizationNumber", "Prior Authorization")}
            {textField("OrigRefNum", "Original Ref. Num")}
          </Fields>
        </Section>
      </div>
    </Panel>
  );
}
