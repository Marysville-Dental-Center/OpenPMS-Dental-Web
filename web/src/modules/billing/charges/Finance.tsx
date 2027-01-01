// SPDX-License-Identifier: AGPL-3.0-or-later
// Finance charges, or a billing charge, on accounts that are overdue.
import { useState } from "react";
import { Card } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useToday } from "../../../ui/dates";
import { CheckField, RadioField, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { ifRead } from "../../../ui/wrong";
import styles from "../Billing.module.css";
import type { Words } from "../lists";
import type { FinanceForm } from "./forms";
import { firstFinance } from "./forms";
import { ProviderField, TypesField } from "./parts";

const most = 10_000_000_000;

export function useFinanceForm(words: Words) {
  const today = useToday();
  return useState<FinanceForm>(() =>
    firstFinance(
      words.pref,
      words.defs("BillingTypes").map(({ num }) => num),
      today,
    ),
  );
}

export function Finance({
  words,
  form,
  onChange,
}: {
  words: Words;
  form: FinanceForm;
  onChange: (form: FinanceForm) => void;
}) {
  const set = (more: Partial<FinanceForm>) => onChange({ ...form, ...more });
  const isFinance = form.kind === "Finance";
  const types = words.defs("BillingTypes").map(({ num, name }) => ({ value: num, text: name }));
  const check = (
    name: "excludeInactive" | "excludeBadAddresses" | "excludeInsPending" | "ignoreInPerson" | "excludeWithoutTil",
    label: string,
  ) => <CheckField label={label} checked={form[name]} onChange={(is) => set({ [name]: is })} />;
  return (
    <div className={styles.halves}>
      <Card title="Charge">
        <RadioField
          label="Kind"
          value={form.kind}
          choices={[
            { value: "Finance", text: "Finance Charge" },
            { value: "Billing", text: "Billing Charge" },
          ]}
          onChange={(kind) => set({ kind })}
        />
        <div className={styles.fields}>
          <DateField label="Date of new charges" value={form.date} onChange={ifRead((date) => set({ date }))} />
          {isFinance ? (
            <>
              <TextField
                label="APR, in percent"
                hint="For example: 18"
                align="right"
                inputMode="decimal"
                value={form.apr}
                onChange={(apr) => set({ apr })}
              />
              <MoneyField
                label="Charge at least"
                min={-most}
                max={most}
                value={form.atLeast}
                onChange={ifRead((atLeast) => set({ atLeast }))}
              />
              <MoneyField
                label="Only if over"
                min={-most}
                max={most}
                value={form.onlyIfOver}
                onChange={ifRead((onlyIfOver) => set({ onlyIfOver }))}
              />
            </>
          ) : (
            <MoneyField
              label="Billing Charge"
              min={-most}
              max={most}
              value={form.amount}
              onChange={ifRead((amount) => set({ amount }))}
            />
          )}
          <ProviderField
            words={words}
            first="Patient's Primary Provider"
            value={form.provider}
            onChange={(provider) => set({ provider })}
          />
        </div>
        <RadioField
          label="Calculate on balances aged"
          value={form.age}
          choices={[
            { value: "Over30", text: "Over 30 Days" },
            { value: "Over60", text: "Over 60 Days" },
            { value: "Over90", text: "Over 90 Days" },
          ]}
          onChange={(age) => set({ age })}
        />
        {isFinance && (
          <CheckField
            label="Compound interest"
            checked={form.isCompound}
            onChange={(isCompound) => set({ isCompound })}
          />
        )}
      </Card>
      <Card title="Whose accounts">
        <div className={styles.fields}>
          <TypesField types={types} values={form.billingTypes} onChange={(billingTypes) => set({ billingTypes })} />
          <DateField
            label="Exclude accounts not billed since"
            value={form.notBilledSince}
            onChange={ifRead((notBilledSince) => set({ notBilledSince }))}
          />
          <MoneyField
            label="Exclude if balance is less than"
            min={-most}
            max={most}
            value={form.lessThan}
            onChange={ifRead((lessThan) => set({ lessThan }))}
          />
        </div>
        <div className={styles.checks}>
          {check("excludeInactive", "Exclude inactive families")}
          {check("excludeBadAddresses", "Exclude bad addresses (no zip code)")}
          {check("excludeInsPending", "Exclude if insurance pending")}
          {form.excludeInsPending && (
            <TextField
              label="Pending for so many days or less"
              letters={6}
              inputMode="numeric"
              value={form.days}
              onChange={(days) => set({ days })}
            />
          )}
          {check("ignoreInPerson", "Ignore walkout (In person) Statements")}
          {check("excludeWithoutTil", "Exclude accounts (guarantor) without Truth in Lending")}
        </div>
      </Card>
    </div>
  );
}
