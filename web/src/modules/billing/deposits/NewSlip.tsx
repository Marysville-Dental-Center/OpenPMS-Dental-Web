// SPDX-License-Identifier: AGPL-3.0-or-later
// A new deposit slip: which payments it can take, and those that it takes.
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { nameOf } from "../../../app/patient";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { type Day, useToday } from "../../../ui/dates";
import { ChoiceField } from "../../../ui/Field";
import { PickManyField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import { clinicAtFirst, type Words } from "../lists";
import { Find, Trouble, wordsFor } from "../parts";
import { PaymentsOf } from "./Payments";
import { SlipCard } from "./SlipCard";
import * as rules from "./slip";

interface Question {
  from: Day;
  clinic: number | null;
  payTypes: ReadonlySet<number>;
  insPayTypes: ReadonlySet<number>;
}
const isDay = (text: string): boolean => /^\d{4}-\d\d-\d\d$/.test(text);
/** Only types that go on deposit slips. */
const typesOf = (words: Words, category: string) => words.defs(category).filter(({ value }) => value === "");

export function NewSlip({
  words,
  slips,
  onSaved,
  onCancel,
}: {
  words: Words;
  /** The list of the old ones, at the left. */
  slips: (amount: rules.Sum) => ReactNode;
  onSaved: (DepositNum: number) => void;
  onCancel: () => void;
}) {
  const today = useToday();
  const started = words.pref("DateDepositsStarted");
  const [question, setQuestion] = useState<Question>({
    from: isDay(started) ? started : today,
    // FormDepositEdit:121: at the headquarters all of them.
    clinic: clinicAtFirst(words, "All"),
    payTypes: new Set(),
    insPayTypes: new Set(),
  });
  const ask = (more: Partial<Question>) => setQuestion({ ...question, ...more });
  const query = useMemo(() => {
    const { from, clinic, payTypes, insPayTypes } = question;
    return {
      DateFrom: from,
      ...(clinic !== null && { ClinicNum: clinic }),
      ...(payTypes.size > 0 && { PayTypes: [...payTypes] }),
      ...(insPayTypes.size > 0 && { InsPayTypes: [...insPayTypes] }),
    };
  }, [question]);
  const answer = useApi("getNewDepositEdit", { Query: query });
  const newest = answer.data?.data;
  const now = useMemo(() => newest && rules.paymentsOf(newest, nameOf), [newest]);
  /** What is shown stays until somebody asks for another: the marks are of these payments. */
  const [shown, setShown] = useState<{ of: object; payments: rules.Payments; bank: string } | null>(null);
  const [marked, setMarked] = useState<rules.Marked>({ patient: new Set(), insurance: new Set() });
  const take = (of: object, payments: rules.Payments, bank: string) => {
    setMarked((before) => rules.marksFor(payments, shown ? { payments: shown.payments, marked: before } : undefined));
    setShown({ of, payments, bank });
  };
  useEffect(() => {
    if (now && newest && shown?.of !== query) take(query, now, newest.BankAccountInfo);
  });
  const [search, setSearch] = useState({ checkNum: "", amount: "" });
  const [isTouched, setTouched] = useState(false);
  useUnsaved(isTouched);
  const saveAsking = useSaveAsking();
  const { save } = useSave("saveDeposit");
  const remember = useSave("savePreferences").save;
  const tell = useTell();

  const payments = shown?.payments;
  const isOther = !!payments && !!now && shown.of === query && rules.isOther(payments, now);
  const sum = payments ? rules.sumOf(payments, marked) : { count: 0, amount: 0 };
  const startWith = (from: Day) => {
    ask({ from });
    // The next one begins with the same day. Whoever may not keep it goes on all the same.
    if (from !== started)
      void remember({ Body: { Items: [{ PrefName: "DateDepositsStarted", ValueString: from, ValueOld: started }] } });
  };
  const keep = async (form: rules.Form): Promise<{ text: string } | null> => {
    if (!payments || sum.count === 0) return { text: rules.noPayment };
    const { saved } = await saveAsking((answers) =>
      save({ Body: rules.newBody(form, payments, marked, today, answers) }),
    );
    if (saved.ok) {
      setTouched(false);
      tell({ kind: "done", text: "The deposit slip is saved." });
      onSaved(saved.data.Deposit.DepositNum ?? 0);
      return null;
    }
    if (isCancelled(saved.error)) return null;
    void answer.refetch();
    return { text: wordsFor(saved.error) };
  };
  const types = (name: "payTypes" | "insPayTypes", category: string, label: string, none: string) => (
    <PickManyField
      label={label}
      things="types"
      none={none}
      choices={typesOf(words, category).map(({ num, name }) => ({ value: num, text: name }))}
      values={question[name]}
      onChange={(values) => ask({ [name]: values })}
    />
  );
  return (
    <>
      <div className={styles.filters}>
        <DateField
          label="Start Date"
          value={question.from}
          onChange={() => {}}
          onDone={(day) => day && startWith(day)}
        />
        {types("payTypes", "PaymentTypes", "Patient payments", "All types")}
        {types("insPayTypes", "InsurancePaymentType", "Insurance payments", "All types")}
        {words.hasClinics && (
          <ChoiceField
            label="Clinic"
            value={question.clinic ?? -1}
            choices={[
              { value: -1, text: "All clinics" },
              ...words.clinics.map(({ num, name }) => ({ value: num, text: name })),
            ]}
            onChange={(num) => ask({ clinic: num < 0 ? null : num })}
          />
        )}
        <Find
          label="Check Number"
          value={search.checkNum}
          onChange={(checkNum) => setSearch({ ...search, checkNum })}
        />
        <Find
          label="Amount"
          letters={9}
          value={search.amount}
          onChange={(amount) => setSearch({ ...search, amount })}
        />
      </div>
      {isOther && (
        <Bar
          kind="info"
          actions={<Button onPress={() => now && newest && take(query, now, newest.BankAccountInfo)}>Refresh</Button>}
        >
          The payments were changed meanwhile.
        </Bar>
      )}
      <div className={styles.three}>
        {slips(sum)}
        <div className={styles.stack}>
          {answer.error && !newest ? (
            <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
          ) : !payments || shown.of !== query ? (
            <Loading>Loading the payments</Loading>
          ) : (
            (["patient", "insurance"] as const).map((kind) => (
              <PaymentsOf
                key={kind}
                kind={kind}
                rows={payments[kind]}
                words={words}
                marked={marked[kind]}
                found={rules.foundIn(payments[kind], search)}
                onMark={(some) => {
                  setTouched(true);
                  setMarked({ ...marked, [kind]: some });
                }}
              />
            ))
          )}
        </div>
        {shown && (
          <SlipCard
            words={words}
            first={{ date: today, batch: "", bankAccount: shown.bank, memo: "", autoAccount: null, account: null }}
            sum={sum}
            isNew
            onSave={keep}
            onCancel={onCancel}
          />
        )}
      </div>
    </>
  );
}
