// SPDX-License-Identifier: AGPL-3.0-or-later
// Settle: a question about one card transaction or one save that stopped, its facts, and two answers of which none is chosen beforehand.
import { type ReactNode, useId, useMemo, useRef, useState } from "react";
import { ApiError, ask as askApi } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { type Answers, isCancelled } from "../../../app/questions";
import { isInDoubt, questionOf, type Saved, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Facts } from "../../../ui/Card";
import { useAsk, useChoose } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import { TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { type Cents, showMoney, toCents } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import { ifRead } from "../../../ui/wrong";
import styles from "../Billing.module.css";
import { useGo, wordsFor } from "../parts";
import tables from "../Tables.module.css";
import { amountOf, type Names, patNumOf, type Row, unallocatedOf } from "./list";
import { enteredOf } from "./saves";
import * as rules from "./settle";

type Payment = Schemas["Payment"];
const inDoubt = "No answer came, so it may be settled by now. Close this and press Refresh before you settle it again.";

export function SettlePanel({
  row: given,
  names,
  onDone,
}: {
  row: Row;
  names: Names;
  /** `said`: what there is to say after it. */
  onDone: (said: readonly string[]) => void;
}) {
  const today = useToday();
  const { close } = useSidePanel();
  const ask = useAsk();
  const choose = useChoose();
  const go = useGo();
  const name = useId();
  // The answer can bring up another question about the same save.
  const [row, setRow] = useState(given);
  const question = rules.questionOf(row, names);
  const [answer, setAnswer] = useState<"first" | "second" | null>(null);
  const [number, setNumber] = useState("");
  const [amount, setAmount] = useState<Cents | null>(() => Math.abs(amountOf(given) ?? 0) || null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);
  const isRunning = useRef(false);
  useUnsaved(number !== "");
  const settleCard = useSave("settleCardTransaction").save;
  const settleRecurring = useSave("resolveRecurringChargeInDoubt").save;
  const settleSave = useSave("settleLedgerSave").save;

  const PatNum = patNumOf(row);
  const needsPayments = question?.hasPayments === true && PatNum !== null;
  const mine = useApi("listPayments", { Query: { PatNum: PatNum ?? 0, Limit: 1000 } }, { isOn: needsPayments });
  const cards = useApi(
    "listCardTransactions",
    { Query: { PatNum: PatNum ?? 0, Limit: 1000 } },
    { isOn: needsPayments },
  );
  const payments = useMemo(() => {
    if (!mine.data || !cards.data) return null;
    const taken = new Set(cards.data.data.Items.flatMap(({ PayNum }) => PayNum ?? []));
    return rules.paymentsFor(row, mine.data.data.Items, taken);
  }, [mine.data, cards.data, row]);
  const PayNum = chosen ?? payments?.[0]?.PayNum ?? null;
  if (!question) return null;

  /** The payment that may be this charge already, read only when the server asks about it. */
  const existing = async (): Promise<Payment | undefined> => {
    if (PatNum === null) return undefined;
    const Query = { PatNum, Limit: 1000 };
    const [all, listed] = await Promise.all([
      askApi("listPayments", { Query }),
      askApi("listCardTransactions", { Query }),
    ]);
    return rules.paymentsFor(row, all.data.Items, new Set(listed.data.Items.flatMap((one) => one.PayNum ?? [])))[0];
  };
  const sendCard = async (CardTransactionNum: number, first: Extract<rules.Sending, { to: "card" }>["body"]) => {
    let body = first;
    const answers: Answers = {};
    for (;;) {
      const saved: Saved<"settleCardTransaction"> = await settleCard({
        Path: { CardTransactionNum },
        Body: { ...body, ...(Object.keys(answers).length > 0 && { Answers: { ...answers } }) },
      });
      const asked = saved.ok ? undefined : questionOf(saved.error);
      if (!asked || asked.code in answers) return saved;
      const payment = asked.code === "payment_exists" ? await existing().catch(() => undefined) : undefined;
      if (!payment) {
        const isYes = await ask({ title: "One question", text: asked.text, yes: "Yes", no: "No", isCareful: true });
        if (!isYes) return null;
        answers[asked.code] = "Yes";
        continue;
      }
      const which = await choose({
        title: "Is it this payment?",
        text: rules.existingText(payment),
        choices: [
          { value: "same", label: "Yes, it is this one" },
          { value: "other", label: "No, put another payment on the account" },
        ],
      });
      if (which === null) return null;
      if (which === "same") body = { ...body, PayNum: payment.PayNum ?? 0 };
      else answers[asked.code] = "Yes";
    }
  };

  /** What there is to say when it is settled; null when it isn't. */
  const send = async (sending: rules.Sending): Promise<string[] | null> => {
    const fail = (error: unknown): null => {
      if (isCancelled(error)) return null;
      setWrong(isInDoubt(error) ? inDoubt : wordsFor(error));
      return null;
    };
    if (sending.to === "card") {
      const saved = await sendCard(sending.CardTransactionNum, sending.body);
      if (!saved) return null;
      if (saved.ok) return unallocatedOf(saved.data, names);
      const isGone = saved.error instanceof ApiError && saved.error.code === "card_transaction_state";
      if (!isGone || sending.body.Action !== "Write") return fail(saved.error);
      setWrong(
        "The server no longer has what this payment was for. Enter the payment in the patient's account, without running the card. Then settle this row again with Yes.",
      );
      return null;
    }
    if (sending.to === "recurring") {
      const { RecurringChargeNum, body } = sending;
      const saved = await settleRecurring({ Path: { RecurringChargeNum }, Body: body });
      if (!saved.ok) return fail(saved.error);
      return body.Outcome === "Charged" ? [] : [rules.nextDue(saved.data.DateNextDue, today)];
    }
    const { LedgerSaveNum, body } = sending;
    const was = row.is === "save" ? row.of : null;
    for (let count = 0; ; count++) {
      const saved = await settleSave({ Path: { LedgerSaveNum }, Body: body });
      if (saved.ok) return [rules.saveSaid(body.Action, saved.data.State)].filter(Boolean);
      const problem = saved.error instanceof ApiError ? saved.error.problem : null;
      const path = problem?.Resource ?? null;
      const again = (EnteredSince: string | null, said: string | null) => {
        if (was) setRow({ is: "save", of: { ...was, EnteredSince } });
        setAnswer(null);
        setWrong(said);
        return null;
      };
      if (problem?.code === "entered_since" && was && path) {
        // The server hadn't asked yet, and this is what was answered.
        if (count === 0 && enteredOf(path) && path === was.EnteredSince) continue;
        return again(path, null);
      }
      const why = rules.notFinished(problem?.code ?? "");
      if (!why) return fail(saved.error);
      if (was?.EnteredSince) return again(null, why);
      setWrong(why);
      return null;
    }
  };

  const save = async (): Promise<boolean> => {
    if (isRunning.current) return false;
    setWrong(null);
    if (answer === null) {
      setWrong("Choose an answer first.");
      return false;
    }
    const isFirst = answer === "first";
    const values = { number, amount, PayNum: question.hasPayments ? PayNum : null };
    const missing = isFirst ? rules.missingFor(question, values) : null;
    if (missing) {
      setWrong(missing);
      return false;
    }
    isRunning.current = true;
    try {
      if (!isFirst && question.askAgain) {
        const isSure = await ask({
          title: question.second?.first ?? "",
          text: question.askAgain,
          yes: "Yes",
          no: "No",
          isCareful: true,
        });
        if (!isSure) return false;
      }
      const sending = rules.sendingOf(row, isFirst, values);
      if (!sending) return false;
      setSaving(true);
      const said = await send(sending);
      if (said === null) return false;
      setNumber("");
      onDone(said);
      return true;
    } finally {
      isRunning.current = false;
      setSaving(false);
    }
  };

  const option = (which: "first" | "second", { first, text }: rules.Answer, more?: ReactNode) => (
    <div className={styles.stack}>
      <label className={styles.option}>
        <input type="radio" name={name} checked={answer === which} onChange={() => setAnswer(which)} />
        <span>
          <strong>{first}</strong> {text}
        </span>
      </label>
      {answer === which && more}
    </div>
  );
  const entered = row.is === "save" ? enteredOf(row.of.EnteredSince) : null;
  return (
    <Panel
      title={question.title}
      onClose={close}
      message={wrong && <Bar kind="danger">{wrong}</Bar>}
      onSave={save}
      isSaving={isSaving}
      buttons={
        entered?.is === "payment" && (
          <Button onPress={() => go(`/payments/${entered.num}`)}>Open the one entered since</Button>
        )
      }
    >
      <div className={styles.stack}>
        <p>
          <strong>{question.question}</strong>
        </p>
        <Facts
          facts={question.facts.map(({ name: title, value }) => ({
            name: title,
            value: <span className={styles.words}>{value}</span>,
          }))}
        />
        <fieldset className={styles.options}>
          <legend className="only-read">Answer</legend>
          {option(
            "first",
            question.first,
            <>
              {(question.hasNumber || question.hasAmount) && (
                <div className={styles.fields}>
                  {question.hasNumber && (
                    <TextField label="Transaction number" maxLength={100} value={number} onChange={setNumber} />
                  )}
                  {question.hasAmount && <MoneyField label="Amount" value={amount} onChange={ifRead(setAmount)} />}
                </div>
              )}
              {question.hasPayments &&
                (mine.error || cards.error ? (
                  <p role="alert">{wordsFor(mine.error ?? cards.error)}</p>
                ) : !payments ? (
                  <Loading>Loading the payments</Loading>
                ) : payments.length === 0 ? (
                  <p>No payment of this amount is on the account.</p>
                ) : (
                  <Payments payments={payments} names={names} chosen={PayNum} onChoose={setChosen} />
                ))}
            </>,
          )}
          {question.second && option("second", question.second)}
        </fieldset>
        {question.notSure && <p className={styles.quiet}>{question.notSure}</p>}
      </div>
    </Panel>
  );
}

function Payments({
  payments,
  names: { words },
  chosen,
  onChoose,
}: {
  payments: readonly Payment[];
  names: Names;
  chosen: number | null;
  onChoose: (PayNum: number) => void;
}) {
  const name = useId();
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: where there is little room it is scrolled sideways with the keys
    <section className={tables.table} aria-label="Payments on the account" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Type</th>
            <th scope="col" className={tables.amount}>
              Amount
            </th>
            <th scope="col">Entered By</th>
          </tr>
        </thead>
        <tbody>
          {payments.map(({ PayNum = 0, PayDate, PayType, PayAmt = 0, SecUserNumEntry }) => (
            <tr key={PayNum}>
              <td>
                <label className={styles.option}>
                  <input type="radio" name={name} checked={PayNum === chosen} onChange={() => onChoose(PayNum)} />
                  {shortDate(PayDate)}
                </label>
              </td>
              <td>{PayType ? words.def(PayType) : "Income Transfer"}</td>
              <td className={tables.amount}>{showMoney(toCents(PayAmt))}</td>
              <td>{words.user(SecUserNumEntry ?? null)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
