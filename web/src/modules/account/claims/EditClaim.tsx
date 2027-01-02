// SPDX-License-Identifier: AGPL-3.0-or-later
// What can be changed on a claim beside its procedures. Only what was changed is sent (claim-save.ts).

import { useState } from "react";
import { ApiError } from "../../../api/client";
import { useLists } from "../../../app/lists";
import { changedText } from "../../../app/ownSave";
import { useUnsaved } from "../../../app/panel";
import { isCancelled } from "../../../app/questions";
import { isInDoubt } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { ChoiceField, Fields } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import type { Lists } from "../lists";
import styles from "./Claim.module.css";
import { relationChoices } from "./claim-facts";
import { placesBack, procedureChanges } from "./claim-more";
import type { Data } from "./claim-rows";
import { type Edit, saveBody, saveFault, saveQuestions } from "./claim-save";
import { statusChoices } from "./claim-state";
import { DayOf, General, Misc, OtherCoverage, SentSeparately, type Typing } from "./EditClaimParts";
import { wordsOf } from "./FinalizePayment";
import { OfClaim, type Opened } from "./OfClaim";
import { useClaimSaves } from "./saves";
import { isWaitingForSeat, statusLocked } from "./seat";

/** As the Windows app has its tabs. What is edited first has the general part with it. */
export type About = "Claim" | "General" | "Attachments" | "Misc";
const titleOf = (about: About) => (about === "Claim" ? "Edit Claim" : `Edit Claim: ${about}`);
interface ForNew {
  /** Stands in the field Claim Note from the beginning, and is saved with Save like what is typed. */
  note?: string;
  about?: About;
  /** Of a claim that was made just now: this save keeps it. */
  isNew?: boolean;
  onSaved?: () => void;
}
export const EditClaim = (given: Opened & ForNew) => (
  <OfClaim title={titleOf(given.about ?? "Claim")} {...given}>
    {(read) => <Form {...read} {...given} />}
  </OfClaim>
);

function Form({
  data: read,
  lists,
  onClose,
  about = "Claim",
  note,
  isNew = false,
  onSaved,
}: { data: Data; lists: Lists; onClose: () => void } & ForNew) {
  /** As it was when one began. Who saves over something newer is told. */
  const [data] = useState(read);
  const { Claim } = data;
  const today = useToday();
  const ask = useAsk();
  const saves = useClaimSaves({ ClaimNum: data.ClaimNum, ETag: Claim.ETag });
  const more = useLists("Referrals", "Sites").lists;
  const [typed, setTyped] = useState<Edit>(note === undefined ? {} : { ClaimNote: note });
  const [wrong, setWrong] = useState<ReadonlySet<string>>(new Set());
  const [message, setMessage] = useState<{ text: string; isDoubt: boolean } | null>(null);
  const [isSaving, setSaving] = useState(false);
  // A new claim is for the place of its first procedure that has a site.
  const SiteNum = isNew && data.Procedures.find((one) => one.SiteNum)?.SiteNum;
  const place = SiteNum ? more?.Sites.find((one) => one.SiteNum === SiteNum)?.PlaceService : undefined;
  const edit: Edit = { ...(place && { PlaceService: place }), ...typed };
  const toProcedures = procedureChanges(data, edit, lists);
  const isChanged =
    saveBody(data, typed, { today }) !== undefined || procedureChanges(data, typed, lists).length > 0 || wrong.size > 0;
  useUnsaved(isChanged);
  const now = { ...Claim, ...edit };
  const change = (next: Edit) => setTyped((before) => ({ ...before, ...next }));
  const tell = (text: string, isDoubt = false) => {
    setMessage({ text, isDoubt });
    return false;
  };

  const save = async () => {
    if (isSaving) return false;
    setMessage(null);
    if (wrong.size > 0) return tell("Please fix data entry errors first.");
    const body = saveBody(data, edit, { today, isNew });
    if (!body && toProcedures.length === 0) {
      onClose();
      return true;
    }
    const fault = saveFault(data, edit, lists);
    if (fault) return tell(fault);
    for (const text of saveQuestions(data, edit, lists))
      if (!(await ask({ title: titleOf(about), text, yes: "Continue" }))) return false;
    setSaving(true);
    // First, as saving the claim may say that it was sent: what is on a sent claim needs another right.
    for (const one of toProcedures) {
      const changed = await saves.changeProcedures(one);
      if (!changed.ok) {
        setSaving(false);
        if (!isCancelled(changed.error)) tell(wordsOf(changed.error), isInDoubt(changed.error));
        return false;
      }
    }
    const saved = body ? await saves.save(body) : { ok: true as const };
    // A claim that was refused leaves its procedures where they were.
    if (!saved.ok && !isInDoubt(saved.error))
      for (const one of placesBack(data, toProcedures)) await saves.changeProcedures(one);
    setSaving(false);
    if (saved.ok) {
      onClose();
      onSaved?.();
    } else if (saved.error instanceof ApiError && saved.error.status === 412)
      tell(
        changedText(
          saved.error,
          "This claim",
          "Someone else changed this claim meanwhile. What you typed is not saved; close the panel to see the claim as it is now.",
        ),
      );
    else if (!isCancelled(saved.error)) tell(wordsOf(saved.error), isInDoubt(saved.error));
    return saved.ok;
  };

  const typing: Typing = {
    data,
    lists,
    now,
    edit,
    change,
    note: (name, fault) =>
      setWrong((before) => {
        if (before.has(name) === (fault !== null)) return before;
        const next = new Set(before);
        if (fault === null) next.delete(name);
        else next.add(name);
        return next;
      }),
    referrals: more?.Referrals ?? [],
  };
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
      title={titleOf(about)}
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
        {about === "Claim" && (
          <Fields>
            <ChoiceField
              label="Claim Status"
              value={now.ClaimStatus ?? ""}
              choices={statusChoices(data, lists)}
              readOnly={isWaitingForSeat(data)}
              hint={isWaitingForSeat(data) ? statusLocked : undefined}
              onChange={(ClaimStatus) => change({ ClaimStatus })}
            />
            <ChoiceField
              label="Relationship"
              value={now.PatRelat ?? "Self"}
              choices={relationChoices}
              onChange={(PatRelat) => change({ PatRelat })}
            />
            <OtherCoverage {...typing} />
            <DayOf {...typing} name="DateService" label="Date of Service" />
            <DayOf {...typing} name="DateSentOrig" label="Date Orig Sent" />
            <DayOf {...typing} name="DateSent" label="Date Sent" />
            <DayOf {...typing} name="DateReceived" label="Date Received" />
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
        )}
        {(about === "Claim" || about === "General") && <General {...typing} />}
        {about === "Attachments" && <SentSeparately {...typing} />}
        {about === "Misc" && <Misc {...typing} />}
      </div>
    </Panel>
  );
}
