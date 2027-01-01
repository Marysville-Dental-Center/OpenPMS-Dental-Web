// SPDX-License-Identifier: AGPL-3.0-or-later
// The data of one check or transfer, beside the page: a new one, or one that is there.
import { useState } from "react";
import { Inside } from "../../../app/Inside";
import { useTell } from "../../../app/notice";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { shortDate } from "../../../ui/dates";
import { ChoiceField, Fields, NoteField, TextField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import type { Words } from "../lists";
import { wordsFor } from "../parts";
import * as rules from "./edit";
import type { Payment } from "./payment";

const texts = ["date", "issued", "amount", "checkNum", "bankBranch", "carrier"] as const;
const labels: Record<(typeof texts)[number], string> = {
  date: "Payment Date",
  issued: "Date Issued",
  amount: "Amount",
  checkNum: "Check #",
  bankBranch: "Bank-Branch",
  carrier: "Carrier Name",
};
const hints: Partial<Record<keyof typeof labels, string>> = { issued: "Optional", carrier: "Need not be exact" };

export function EditPayment({
  payment,
  isNew,
  settings,
  words,
  onSaved,
}: {
  /** Null: one that isn't there yet. */
  payment: Payment | null;
  /** It was just made, from a claim or an ERA: whoever may make one may change it. */
  isNew: boolean;
  settings: rules.Settings;
  words: Words;
  onSaved: (ClaimPaymentNum: number) => void;
}) {
  const { close } = useSidePanel();
  const ask = useAsk();
  const tell = useTell();
  const { missing } = useRights();
  const first = () => (payment ? rules.formOf(payment, settings) : rules.emptyForm(settings));
  const [form, setForm] = useState(first);
  const [fault, setFault] = useState<rules.Fault | null>(null);
  const [lacking, setLacking] = useState<readonly rules.FieldName[]>([]);
  const [wrong, setWrong] = useState<string | null>(null);
  const [isCharging, setCharging] = useState(false);
  /** A card was charged here, and only the note knows it until Save. */
  const [isCharged, setCharged] = useState(false);
  /** A card was used here, and nobody knows yet whether it was charged. */
  const [isOpenCard, setOpenCard] = useState(false);
  const isChanged = JSON.stringify(form) !== JSON.stringify(first());
  useUnsaved(isChanged);
  const create = useSave("createClaimPayment", { record: "the insurance payment" });
  const update = useSave("updateClaimPayment");

  const set = (more: Partial<rules.Form>) => {
    setForm({ ...form, ...more });
    setFault(null);
  };
  const isFaulty = (): boolean => {
    const found = rules.faultOf(form, settings, payment);
    setFault(found);
    return found !== null;
  };
  /** For all that Save writes, a deposit with the payment too. */
  const isPermitted = (): boolean => {
    for (const { permission, day } of rules.permissionsOf(form, settings, payment, isNew || !payment)) {
      const { needs, why } = missing(permission, day ? { day } : {});
      if (needs || why) {
        setWrong(why ?? `You need the permission "${String(needs)}".`);
        return false;
      }
    }
    return true;
  };
  const save = async (): Promise<boolean> => {
    setWrong(null);
    if (isFaulty()) return false;
    const fields = rules.missingOf(form, settings, payment);
    if (fields.length > 0) {
      const isSure = await ask({ title: "Something is missing", text: rules.missingQuestion, yes: "Save anyway" });
      setLacking(fields);
      if (!isSure) return false;
    }
    if (!isPermitted()) return false;
    const question = rules.amountQuestion(form, payment);
    if (question && !(await ask({ title: "Another amount?", text: question, yes: "Continue" }))) return false;
    const isMissing = fields.length > 0;
    if (!payment) {
      const saved = await create.save({ Body: rules.createBody(form, settings, isMissing) });
      if (saved.ok) return done(saved.data.ClaimPaymentNum ?? 0);
      setWrong(wordsFor(saved.error));
      return false;
    }
    const Body = rules.updateBody(form, settings, payment, isMissing);
    if (!Body) return done(payment.ClaimPaymentNum);
    const saved = await update.save(
      { Path: { ClaimPaymentNum: payment.ClaimPaymentNum }, Body },
      // newest: the panel gets what it was opened with, and keeps that
      { etag: payment.ClaimPayment.ETag },
    );
    if (saved.ok) return done(payment.ClaimPaymentNum);
    setWrong(wordsFor(saved.error));
    return false;
  };
  const done = (ClaimPaymentNum: number) => {
    setForm(first());
    close();
    tell({ kind: "done", text: "The payment is saved." });
    onSaved(ClaimPaymentNum);
    return true;
  };

  /** A charge isn't taken back: only what can be saved with its date is run (FormClaimPayEdit:316). */
  const card = rules.cardOf(form, settings);
  const cardOff = (): Blocked => {
    if ("fault" in card) return { why: card.fault };
    if (rules.isSavedFirst(form, payment))
      return { why: "Save the other amount or clinic first: it can be refused, and a charge is not taken back." };
    const permission = isNew || !payment ? "InsPayCreate" : "InsPayEdit";
    return missing(permission, { day: card.day });
  };
  const charge = async () => {
    setWrong(null);
    // The same as before Save, or a card is charged for a payment that nobody can save.
    if (isFaulty() || !isPermitted()) return;
    const before = isCharged
      ? "A card was charged for this payment already. The payer pays twice then, and a charge is not taken back."
      : isOpenCard
        ? "A card was used for this payment, and nobody knows yet whether it was charged. Card Transactions says how it ends. If it was, the payer pays twice."
        : null;
    if (before && !(await ask({ title: "Charge a card again?", text: before, yes: "Charge again", isCareful: true })))
      return;
    setCharging(true);
  };
  if (isCharging && !("fault" in card))
    return (
      <Inside
        id="insurer-card"
        {...card}
        onApproved={(answer) => {
          setCharged(true);
          setForm((before) => ({ ...before, note: [before.note, answer.trim()].filter(Boolean).join("\n") }));
        }}
        onLeftOpen={() => setOpenCard(true)}
        onClose={() => setCharging(false)}
      />
    );
  const faultAt = (field: rules.FieldName) =>
    fault?.field === field ? fault.text : lacking.includes(field) ? "The practice wants this filled in." : undefined;
  const text = (field: (typeof texts)[number]) => (
    <TextField
      key={field}
      label={labels[field]}
      value={form[field]}
      hint={hints[field]}
      fault={faultAt(field)}
      required={field === "date" || field === "amount" || field === "carrier"}
      onChange={(value) => set({ [field]: value })}
      {...(field === "amount" && { align: "right" as const, inputMode: "decimal" as const })}
    />
  );
  const choice = (
    field: "type" | "group" | "depositAccount" | "clinic",
    label: string,
    choices: readonly { num: number; name: string }[],
  ) => (
    <ChoiceField
      label={label}
      value={form[field]}
      choices={choices.map(({ num, name }) => ({ value: num, text: name }))}
      none={words.def(form[field])}
      fault={faultAt(field)}
      required={field === "type"}
      onChange={(value) => set({ [field]: value })}
    />
  );
  const groups = words.defs("ClaimPaymentGroups");
  const stands = payment?.ClaimPayment.ClinicNum ?? 0;
  const clinics = [
    { num: 0, name: "Unassigned" },
    ...words.clinics,
    // That of another clinic keeps it.
    ...(stands > 0 && !words.clinics.some(({ num }) => num === stands)
      ? [{ num: stands, name: words.clinic(stands) }]
      : []),
  ];
  const deposit = payment?.Deposit;
  return (
    <Panel
      title={payment ? "Payment Details" : "Add insurance payment"}
      about={payment ? form.carrier : "Its claims come next."}
      onClose={close}
      onSave={save}
      isSaving={create.isSaving || update.isSaving}
      isUnsaved={isChanged}
      message={
        wrong ? (
          <Bar kind="danger">{wrong}</Bar>
        ) : isCharged ? (
          <Bar kind="warning">
            A card was charged for this payment. Save it now: a charge is not taken back, and only the note says it.
          </Bar>
        ) : (
          isOpenCard && (
            <Bar kind="warning">
              A card was used for this payment, and nobody knows yet whether it was charged. Card Transactions says how
              it ends.
            </Bar>
          )
        )
      }
      buttons={
        <Button {...cardOff()} onPress={() => void charge()}>
          Charge card...
        </Button>
      }
    >
      <Fields>
        {words.hasClinics && choice("clinic", "Clinic", clinics)}
        {choice("type", "Payment Type", words.defs("InsurancePaymentType"))}
        {(["amount", "date", "issued", "checkNum", "bankBranch", "carrier"] as const).map(text)}
        {groups.length > 0 && choice("group", "Payment Group", groups)}
        <NoteField label="Note" value={form.note} onChange={(note) => set({ note })} />
      </Fields>
      {deposit ? (
        <Section title={deposit.DepositAccountNum ? "Auto Deposit Details" : "Deposit Details"}>
          <p>
            {[
              shortDate(deposit.DateDeposit),
              deposit.Batch && `batch ${deposit.Batch}`,
              words.def(deposit.DepositAccountNum),
            ]
              .filter(Boolean)
              .join(", ")}
          </p>
        </Section>
      ) : (
        rules.makesDeposit(form, settings, payment) && (
          <Section title="Auto Deposit Details">
            <Fields>
              <TextField
                label="Deposit Date"
                value={form.depositDate}
                fault={faultAt("depositDate")}
                onChange={(depositDate) => set({ depositDate })}
              />
              <TextField
                label="Batch #"
                value={form.depositBatch}
                fault={faultAt("depositBatch")}
                onChange={(depositBatch) => set({ depositBatch })}
              />
              {choice("depositAccount", "Auto Deposit Account", words.defs("AutoDeposit"))}
            </Fields>
          </Section>
        )
      )}
    </Panel>
  );
}
