// SPDX-License-Identifier: AGPL-3.0-or-later
// The terms of a payment plan, to be typed. Payment Amount and Number of Payments are one of two: typing one takes the other away, and the API
// works out what the other comes to.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, ChoiceField, Fields, NoteField, TextField } from "../../../ui/Field";
import { MenuButton } from "../../../ui/Menu";
import { MoneyField } from "../../../ui/MoneyField";
import { type Cents, showMoney } from "../../../ui/money";
import type { Lists } from "../lists";
import styles from "../payments/Payment.module.css";
import { frequencies, interestStart, readCount, readRate, type Terms, templateQuestion, withTemplate } from "./terms";

export interface Held {
  /** The down payment is charged when the plan is made, and never changes. */
  downPayment: boolean;
  /** Once something was charged. */
  firstPayment: boolean;
  /** Once something was charged or paid. */
  guarantor: boolean;
}

export function TermsFields({
  terms,
  principal,
  held,
  people,
  lists,
  unlock,
  onChange,
  onWrong,
}: {
  terms: Terms;
  principal: Cents;
  held: Held;
  /** Who may pay. */
  people: readonly { value: number; text: string }[];
  lists: Lists;
  /** Why the box Locked can't be cleared. */
  unlock: string | undefined;
  onChange: (more: Partial<Terms>) => void;
  onWrong: (field: string, fault: string | null) => void;
}) {
  const categories = lists
    .defs("PayPlanCategories")
    .filter((one) => !one.IsHidden || one.DefNum === terms.PlanCategory);
  const papers = (useLists("SheetDefs").lists?.SheetDefs ?? [])
    .filter((one) => one.SheetType === "PaymentPlan")
    .toSorted((one, other) => one.Description.localeCompare(other.Description) || one.SheetDefNum - other.SheetDefNum);
  const day = (field: "PayPlanDate" | "DatePayPlanStart", value: string | null, fault: string | null) => {
    onWrong(field, fault);
    if (fault === null) onChange({ [field]: value ?? "" });
  };
  return (
    <div className={styles.form}>
      <Fields columns={4}>
        <DateField
          label="Date of Agreement"
          required
          value={terms.PayPlanDate || null}
          readOnly={terms.isLocked}
          onChange={(value, fault) => day("PayPlanDate", value, fault)}
        />
        <TextField
          label="Total Principal Amount"
          align="right"
          value={showMoney(principal)}
          readOnly
          onChange={() => {}}
        />
        <DateField
          label="Date of First Payment"
          required
          value={terms.DatePayPlanStart || null}
          readOnly={terms.isLocked || held.firstPayment}
          onChange={(value, fault) => day("DatePayPlanStart", value, fault)}
        />
        <MoneyField
          label="Down Payment"
          min={0}
          value={terms.downPayment}
          readOnly={terms.isLocked || held.downPayment}
          onChange={(value, fault) => {
            onWrong("downPayment", fault);
            if (fault === null) onChange({ downPayment: value ?? 0 });
          }}
        />
        <NumberField
          label="APR (example 0 or 18)"
          value={terms.APR}
          read={readRate}
          readOnly={terms.isLocked}
          onChange={(APR, fault) => {
            onWrong("APR", fault);
            if (fault === null) onChange({ APR, ...(APR === 0 && { DateInterestStart: null, interestDelay: 0 }) });
          }}
        />
        <NumberField
          label="Number of Payments"
          value={terms.NumberOfPayments}
          read={readCount}
          readOnly={terms.isLocked}
          onChange={(NumberOfPayments, fault) => {
            onWrong("count", fault);
            if (fault === null) onChange({ NumberOfPayments, ...(NumberOfPayments > 0 && { payment: 0 }) });
          }}
        />
        <MoneyField
          label="Payment Amount"
          min={0}
          value={terms.payment || null}
          readOnly={terms.isLocked}
          onChange={(value, fault) => {
            onWrong("payment", fault);
            if (fault === null) onChange({ payment: value ?? 0, ...((value ?? 0) > 0 && { NumberOfPayments: 0 }) });
          }}
        />
        <ChoiceField
          label="Charge Frequency"
          value={terms.ChargeFrequency}
          choices={frequencies}
          readOnly={terms.isLocked}
          onChange={(ChargeFrequency) => onChange({ ChargeFrequency })}
        />
        {terms.APR > 0 && (
          <NumberField
            label="No interest for the first … payments"
            value={terms.interestDelay}
            read={readCount}
            readOnly={terms.isLocked}
            onChange={(interestDelay, fault) => {
              onWrong("delay", fault);
              if (fault === null) onChange({ interestDelay, ...(interestDelay > 0 && { DateInterestStart: null }) });
            }}
          />
        )}
        {terms.APR > 0 && (
          <DateField
            label="Interest Start Date"
            value={interestStart(terms)}
            readOnly={terms.isLocked}
            onChange={(DateInterestStart, fault) => {
              onWrong("interest", fault);
              if (fault === null && DateInterestStart !== interestStart(terms))
                onChange({ DateInterestStart, interestDelay: 0 });
            }}
          />
        )}
        <ChoiceField
          label="Guarantor"
          value={terms.Guarantor}
          choices={people}
          readOnly={terms.isLocked || held.guarantor}
          onChange={(Guarantor) => onChange({ Guarantor })}
        />
        <ChoiceField
          label="Category"
          value={terms.PlanCategory}
          choices={[
            { value: 0, text: "None" },
            ...categories.map((one) => ({ value: one.DefNum, text: one.ItemName })),
          ]}
          onChange={(PlanCategory) => onChange({ PlanCategory })}
        />
        {lists.isOn("PayPlansUseSheets") && (
          <ChoiceField
            label="Sheet"
            value={papers.some((one) => one.SheetDefNum === terms.SheetDefNum) ? terms.SheetDefNum : 0}
            choices={[
              { value: 0, text: "Default" },
              ...papers.map((one) => ({ value: one.SheetDefNum, text: one.Description })),
            ]}
            onChange={(SheetDefNum) => onChange({ SheetDefNum })}
          />
        )}
        <div className={styles.note}>
          <NoteField
            kind="PayPlan"
            label="Note"
            rows={terms.Note.includes("\n") ? 4 : 1}
            value={terms.Note}
            onChange={(Note) => onChange({ Note })}
          />
        </div>
      </Fields>
      <CheckField
        label="Locked: terms and production stay as they are"
        checked={terms.isLocked}
        readOnly={terms.isLocked && unlock !== undefined}
        onChange={(isLocked) => onChange({ isLocked })}
      />
      {terms.isLocked && unlock && <p className={styles.quiet}>{unlock}</p>}
    </div>
  );
}

export function NumberField({
  label,
  value,
  read,
  readOnly,
  onChange,
}: {
  label: string;
  value: number;
  read: (text: string) => number | null;
  readOnly: boolean;
  onChange: (value: number, fault: string | null) => void;
}) {
  const shown = value === 0 ? "" : String(value);
  const [text, setText] = useState(shown);
  const [given, setGiven] = useState(value);
  if (given !== value) {
    setGiven(value);
    if (read(text) !== value) setText(shown);
  }
  const fault = read(text) === null ? "Please enter a number." : null;
  return (
    <TextField
      label={label}
      align="right"
      inputMode="decimal"
      value={text}
      readOnly={readOnly}
      fault={fault}
      onChange={(next) => {
        setText(next);
        const number = read(next);
        onChange(number ?? value, number === null ? "Please enter a number." : null);
      }}
    />
  );
}

/** Templates: the terms of one in place of those that are typed. */
export function Templates({
  terms,
  lists,
  isStored,
  why,
  onChange,
}: {
  terms: Terms;
  lists: Lists;
  isStored: boolean;
  why: string | undefined;
  onChange: (terms: Terms) => void;
}) {
  const ask = useAsk();
  const tell = useTell();
  const { data } = useApi("listPayPlanTemplates", { Query: { IsHidden: false, Limit: 100 } });
  const all = data?.data.Items ?? [];
  const nameOf = ({ PayPlanTemplateName, ClinicNum }: Schemas["PayPlanTemplate"]) =>
    [PayPlanTemplateName || "Without a name", lists.hasClinics && ClinicNum && lists.clinic(ClinicNum)]
      .filter(Boolean)
      .join(", ");
  const use = async (one: Schemas["PayPlanTemplate"]) => {
    // The day from which interest counts is so many periods after it.
    if ((one.APR ?? 0) > 0 && !terms.DatePayPlanStart)
      return tell({ kind: "info", text: "Please enter a valid date for 'Date of First Payment'." });
    const question = templateQuestion(terms, one, isStored);
    if (question && !(await ask({ title: "Use this template?", text: question, yes: "Yes", no: "No" }))) return;
    onChange(withTemplate(terms, one, { isStored }));
  };
  return (
    <MenuButton
      {...(why && { why })}
      entries={
        all.length > 0
          ? all.map((one) => ({ text: nameOf(one), onSelect: () => void use(one) }))
          : [{ text: "No templates", onSelect: () => {}, why: "They are made in the setup of accounts." }]
      }
    >
      Templates
    </MenuButton>
  );
}
