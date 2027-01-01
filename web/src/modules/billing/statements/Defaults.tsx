// SPDX-License-Identifier: AGPL-3.0-or-later
// Billing Defaults, beside the Billing List and the options: what new statements start with, and what they say.

import { useRef, useState } from "react";
import { Inside } from "../../../app/Inside";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { CheckField, ChoiceField, Fields, NoteField, TextField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import type { Words } from "../lists";
import { Trouble, wordsFor } from "../parts";
import * as rules from "./billingDefaults";

type Saved = (stored: rules.Stored) => void;

export function Defaults({ words, onSaved }: { words: Words; onSaved?: Saved }) {
  const { close } = useSidePanel();
  const { lists, error, refetch } = useLists("Prefs", "ForkSettings", "ClinicPrefs");
  if (lists)
    return (
      <Form
        start={rules.storedFrom(lists.Prefs, lists.ForkSettings, lists.ClinicPrefs)}
        words={words}
        close={close}
        onSaved={onSaved}
      />
    );
  return (
    <Panel title="Billing Defaults" onClose={close}>
      {error ? <Trouble error={error} onRetry={refetch} /> : <Loading />}
    </Panel>
  );
}

const forPatient = "[nameF], [nameFL] and [PatNum] stand for the patient.";
const emailTypes: Readonly<Record<string, "Html" | "RawHtml">> = { 1: "Html", 2: "RawHtml" };

const modes = [
  { value: "0", text: "Never" },
  { value: "1", text: "Ask" },
  { value: "2", text: "Always" },
];

function Form({
  start,
  words,
  close,
  onSaved,
}: {
  start: rules.Stored;
  words: Words;
  close: () => void;
  onSaved: Saved | undefined;
}) {
  // As it was when one began: what somebody else saves meanwhile is found by the server.
  const [stored, setStored] = useState(start);
  const [draft, setDraft] = useState(rules.noDraft);
  const [clinic, setClinic] = useState(0);
  const [wrong, setWrong] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);
  const isRunning = useRef(false);
  const formatted = useRef<{ insert: (text: string) => void; whyNot: () => string | null }>(null);
  const savePractice = useSave("savePreferences").save;
  const saveClinic = useSave("setClinicPrefs").save;
  const tell = useTell();
  const { missing } = useRights();
  const noBilling = missing("Billing").why;
  const noSetup = missing("Setup").why;
  const isDirty = rules.hasChanges(stored, draft);
  useUnsaved(isDirty);

  const value = (key: rules.PracticeKey) => rules.practiceValue(stored, draft, key);
  const set = (key: rules.PracticeKey, to: string) => setDraft({ ...draft, prefs: { ...draft.prefs, [key]: to } });
  const check = (key: rules.PracticeKey, label: string, why: string | undefined) => (
    <CheckField
      label={label}
      checked={value(key) === "1"}
      readOnly={why !== undefined}
      onChange={(is) => set(key, is ? "1" : "0")}
    />
  );
  const setSetting = (key: keyof rules.Draft["settings"], to: string, more: rules.Draft = draft) =>
    setDraft({ ...more, settings: { ...more.settings, [key]: to } });
  const message = (key: rules.MessageKey) => rules.messageValue(stored, draft, clinic, key);
  const setMessage = (key: rules.MessageKey) => (to: string) =>
    setDraft(rules.withMessage(stored, draft, clinic, key, to));
  const follows = clinic !== 0 && rules.usesPractice(stored, draft, clinic);
  const isFixed = follows || noBilling !== undefined;
  const emailType = emailTypes[message("BillingEmailType")] ?? "Regular";

  /** What "Always" means here was not confirmed yet, so billing still asks. */
  const isAlwaysOpen =
    stored.prefs.StatementAutoSendEmail === "2" && stored.settings[rules.sendingIsSavedKey]?.trim() !== "1";
  const setMode = (key: rules.PracticeKey, to: string) =>
    setSetting(rules.sendingIsSavedKey, "1", { ...draft, prefs: { ...draft.prefs, [key]: to } });

  const save = async () => {
    if (isRunning.current) return;
    const fault = rules.faultOfPractice(stored, draft);
    const body = rules.bodyFault(stored, draft);
    if (body) setClinic(body.clinic);
    // Of the one that is open; what can't become an e-mail of the others, `bodyFault` has found.
    const open = body || !rules.isBodyChanged(stored, draft, clinic) ? null : (formatted.current?.whyNot() ?? null);
    setWrong(fault ?? body?.text ?? open);
    if (fault || body || open) return;
    isRunning.current = true;
    setSaving(true);
    let now = stored;
    try {
      const practice = rules.practiceBody(stored, draft);
      if (practice) {
        const saved = await savePractice({ Body: practice });
        if (!saved.ok) return setWrong(wordsFor(saved.error));
        now = rules.practiceSaved(now, draft);
        setStored(now);
      }
      for (const ClinicNum of draft.clinics.keys()) {
        // Counted from what was read: the practice's new values are no change of the clinic.
        const Items = rules.clinicItems(now, draft, ClinicNum);
        if (Items.length === 0) continue;
        const saved = await saveClinic({ Body: { ClinicNum, Items } });
        if (!saved.ok) {
          setClinic(ClinicNum);
          return setWrong(`${words.clinic(ClinicNum)}: ${wordsFor(saved.error)} What was saved before stays saved.`);
        }
        now = rules.clinicSaved(now, ClinicNum, Items);
        setStored(now);
      }
      tell({ kind: "done", text: "Billing Defaults saved" });
      onSaved?.(now);
      close();
    } finally {
      isRunning.current = false;
      setSaving(false);
    }
  };
  return (
    <Panel
      title="Billing Defaults"
      isWide
      onClose={close}
      message={wrong && <Bar kind="danger">{wrong}</Bar>}
      buttons={
        <Button
          kind="primary"
          busy={isSaving}
          onPress={() => void save()}
          {...(!isDirty && { why: "Nothing was changed." })}
        >
          Save
        </Button>
      }
    >
      <div className={styles.stack}>
        <fieldset className={styles.part}>
          <legend>{words.hasClinics ? "Statements (all clinics)" : "Statements"}</legend>
          <TextField
            label="Start Date Last ... Days"
            value={value("BillingDefaultsLastDays")}
            letters={4}
            align="right"
            inputMode="numeric"
            maxLength={3}
            readOnly={noBilling !== undefined}
            onChange={(to) => set("BillingDefaultsLastDays", to)}
          />
          <div className={styles.checks}>
            {check("BillingDefaultsIntermingle", "Intermingle family members", noBilling)}
            {check("BillingDefaultsSinglePatient", "Single patient only", noBilling)}
            {check("BillingShowTransSinceBalZero", "Show all transactions since zero or negative balance", noSetup)}
            <CheckField
              label="Print inserter barcode on statements"
              checked={rules.settingValue(stored, draft, rules.barcodeKey) === "1"}
              readOnly={noBilling !== undefined}
              onChange={(is) => setSetting(rules.barcodeKey, is ? "1" : "0")}
            />
          </div>
        </fieldset>
        <fieldset className={styles.part}>
          <legend>Send new statements by themselves</legend>
          <Fields>
            <ChoiceField
              label="By e-mail"
              value={value("StatementAutoSendEmail") || "0"}
              choices={modes}
              readOnly={noSetup !== undefined}
              onChange={(to) => setMode("StatementAutoSendEmail", to)}
            />
            <ChoiceField
              label="By text"
              hint="Needs a texting provider. None is set up, so no statement is texted."
              value={value("StatementAutoSendSMS") || "0"}
              choices={modes}
              readOnly={noSetup !== undefined}
              onChange={(to) => setMode("StatementAutoSendSMS", to)}
            />
          </Fields>
          {isAlwaysOpen && (
            <CheckField
              label="Send them without a question from now on. Until this is saved, billing asks first."
              checked={draft.settings[rules.sendingIsSavedKey] === "1"}
              readOnly={noSetup !== undefined}
              onChange={(is) => setSetting(rules.sendingIsSavedKey, is ? "1" : "0")}
            />
          )}
          {noSetup && <p className={styles.quiet}>{noSetup}</p>}
        </fieldset>
        <fieldset className={styles.part}>
          <legend>Messages</legend>
          {words.hasClinics && (
            <ChoiceField
              label="Clinic"
              value={clinic}
              choices={[
                { value: 0, text: "Practice defaults" },
                ...words.clinics.map(({ num, name }) => ({ value: num, text: name })),
              ]}
              onChange={setClinic}
            />
          )}
          {clinic !== 0 && (
            <CheckField
              label="Use the practice defaults for this clinic"
              checked={follows}
              readOnly={noBilling !== undefined}
              onChange={(is) => setDraft(rules.withUse(draft, clinic, is))}
            />
          )}
          <NoteField
            kind="Statement"
            label="General Message"
            hint="Besides dunning and appointment messages"
            value={message("BillingDefaultsNote")}
            readOnly={isFixed}
            onChange={setMessage("BillingDefaultsNote")}
          />
          <NoteField
            kind="Statement"
            label="Invoice Note"
            rows={2}
            value={message("BillingDefaultsInvoiceNote")}
            readOnly={isFixed}
            onChange={setMessage("BillingDefaultsInvoiceNote")}
          />
        </fieldset>
        <fieldset className={styles.part}>
          <legend>Email Statements</legend>
          <Fields>
            <ChoiceField
              label="Email type"
              value={message("BillingEmailType") || "0"}
              choices={[
                { value: "0", text: "Plain Text" },
                { value: "1", text: "HTML" },
                { value: "2", text: "Raw HTML" },
              ]}
              readOnly={isFixed}
              onChange={setMessage("BillingEmailType")}
            />
            <TextField
              label="Subject"
              value={message("BillingEmailSubject")}
              maxLength={200}
              readOnly={isFixed}
              onChange={setMessage("BillingEmailSubject")}
            />
            {emailType === "Regular" && (
              <NoteField
                kind="Statement"
                label="Body"
                hint={forPatient}
                value={message("BillingEmailBodyText")}
                readOnly={isFixed}
                onChange={setMessage("BillingEmailBodyText")}
              />
            )}
          </Fields>
          {emailType !== "Regular" && (
            <>
              <Inside
                key={clinic}
                id="formatted-text"
                handle={formatted}
                type={emailType}
                value={message("BillingEmailBodyText")}
                readOnly={isFixed}
                onChange={setMessage("BillingEmailBodyText")}
                onType={(type) => setMessage("BillingEmailType")(type === "RawHtml" ? "2" : "1")}
              />
              <p>{forPatient}</p>
            </>
          )}
          <CheckField
            label="Include Email Autograph of sender address"
            checked={message("BillingEmailIncludeAutograph") === "1"}
            readOnly={isFixed}
            onChange={(is) => setMessage("BillingEmailIncludeAutograph")(is ? "1" : "0")}
          />
        </fieldset>
      </div>
    </Panel>
  );
}
