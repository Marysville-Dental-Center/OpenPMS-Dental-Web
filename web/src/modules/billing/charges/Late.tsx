// SPDX-License-Identifier: AGPL-3.0-or-later
// Late charges for statements that were not paid.
import { useMemo, useState } from "react";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useToday } from "../../../ui/dates";
import { CheckField, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import styles from "../Billing.module.css";
import type { Words } from "../lists";
import { wordsFor } from "../parts";
import { fixFirst, type WrongFields } from "../wrongFields";
import { firstLate, type LateForm, lateDefaults } from "./forms";
import { ProviderField, TypesField } from "./parts";

const most = 10_000_000_000;

/** Also those billing types that were hidden since somebody saved them as default. */
export function useLateTypes(words: Words) {
  return useMemo(() => {
    const shown = words.defs("BillingTypes").map(({ num, name }) => ({ value: num, text: name }));
    const saved = words.pref("LateChargeDefaultBillingTypes").split(",").map(Number);
    const hidden = saved.filter((num) => words.def(num) && !shown.some(({ value }) => value === num));
    return [...shown, ...hidden.map((num) => ({ value: num, text: words.def(num) }))];
  }, [words]);
}
export function useLateForm(words: Words) {
  const today = useToday();
  const types = useLateTypes(words);
  return useState<LateForm>(() => firstLate(words.pref, new Set(types.map(({ value }) => value)), today));
}

export function Late({
  words,
  form,
  fields,
  onChange,
}: {
  words: Words;
  form: LateForm;
  fields: WrongFields;
  onChange: (form: LateForm) => void;
}) {
  const set = (more: Partial<LateForm>) => onChange({ ...form, ...more });
  const put = (more: Partial<LateForm>, why: string | null) => {
    fields.note(Object.keys(more)[0] ?? "", why);
    set(more);
  };
  const { lists } = useLists("Prefs");
  const types = useLateTypes(words);
  const tell = useTell();
  const { save, isSaving } = useSave("savePreferences");
  const [wrong, setWrong] = useState<string | null>(null);
  const saveDefaults = async () => {
    if (fields.isAny()) return setWrong(fixFirst);
    setWrong(null);
    const made = lateDefaults(form, lists?.Prefs ?? []);
    if ("fault" in made) return setWrong(made.fault);
    if (made.items.length > 0) {
      const saved = await save({ Body: { Items: made.items } });
      if (!saved.ok) return setWrong(wordsFor(saved.error));
    }
    tell({ kind: "done", text: "Settings saved." });
  };
  const number = (name: "percent" | "from" | "to", label: string) => (
    <TextField
      label={label}
      align="right"
      inputMode="numeric"
      value={form[name]}
      onChange={(text) => set({ [name]: text })}
    />
  );
  return (
    <div className={styles.halves}>
      <Card
        title="Late charge settings"
        actions={
          <Button busy={isSaving} onPress={() => void saveDefaults()} {...(lists ? {} : { why: "Loading" })}>
            Save As Default
          </Button>
        }
      >
        {wrong && (
          <Bar kind="danger" onClose={() => setWrong(null)}>
            {wrong}
          </Bar>
        )}
        <div className={styles.fields}>
          <DateField label="Date of new charges" value={form.date} onChange={(date, why) => put({ date }, why)} />
          {number("percent", "Percentage (% fee on amt due)")}
          <MoneyField
            label="Minimum charge"
            min={0}
            max={most}
            value={form.min}
            onChange={(min, why) => put({ min }, why)}
          />
          <MoneyField
            label="Maximum charge"
            min={0}
            max={most}
            value={form.max}
            onChange={(max, why) => put({ max }, why)}
          />
          {number("from", "Statements sent between, days ago")}
          {number("to", "and, days ago")}
          <ProviderField
            words={words}
            first="Guarantor's Primary Provider"
            value={form.provider}
            onChange={(provider) => set({ provider })}
          />
        </div>
        <CheckField
          label="Exclude existing late charges"
          checked={form.excludeExisting}
          onChange={(excludeExisting) => set({ excludeExisting })}
        />
      </Card>
      <Card title="Whose accounts">
        <div className={styles.fields}>
          <TypesField types={types} values={form.billingTypes} onChange={(billingTypes) => set({ billingTypes })} />
          <MoneyField
            label="Exclude if balance is less than"
            min={1}
            max={most}
            value={form.lessThan}
            onChange={(lessThan, why) => put({ lessThan }, why)}
          />
        </div>
        <CheckField
          label="Exclude accounts (guarantor) without Truth in Lending"
          checked={form.excludeWithoutTil}
          onChange={(excludeWithoutTil) => set({ excludeWithoutTil })}
        />
      </Card>
    </div>
  );
}
