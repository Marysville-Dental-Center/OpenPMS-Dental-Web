// SPDX-License-Identifier: AGPL-3.0-or-later
// Refund: a payment of its own that gives all or a part of this one back. Which splits it takes back is the API's. Not for a card: that goes
// back by the card's own way. For work that was not performed adjustments take it off the account, in the same save.
import { useState } from "react";
import type { Operations } from "../../../api/types";
import { useUnsaved } from "../../../app/panel";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { type Day, useToday } from "../../../ui/dates";
import { Fields, NoteField, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { type Cents, showMoney, toDollars } from "../../../ui/money";
import { Panel, Section } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import type { Lists } from "../lists";
import styles from "./Payment.module.css";
import { paymentTypes } from "./payment-save";

type Body = Operations["refundPayment"]["Body"];
type Adjustment = NonNullable<Body["Adjustments"]>[number];

/** What a part of the payment was for: it comes off the account with so much. */
export interface Work {
  key: number;
  text: string;
  amount: Cents;
  adjustment: Omit<Adjustment, "AdjAmt" | "AdjDate">;
}

export function Refund({
  amount: most,
  PayType: first,
  lists,
  work,
  onRefund,
  onClose,
}: {
  amount: Cents;
  PayType: number;
  lists: Lists;
  /** For work that was not performed: what comes off the account. */
  work?: readonly Work[] | undefined;
  /** Says what went wrong, or nothing. */
  onRefund: (body: Body) => Promise<{ text: string; isDoubt: boolean } | null>;
  onClose: () => void;
}) {
  const today = useToday();
  const [PayType, setType] = useState(first);
  const [amount, setAmount] = useState<Cents | null>(most);
  const [PayDate, setDate] = useState<Day | null>(today);
  const [CheckNum, setCheck] = useState("");
  const [PayNote, setNote] = useState("");
  const [off, setOff] = useState(work ?? []);
  const [wrong, setWrong] = useState<Readonly<Record<string, string | null | undefined>>>({});
  const [message, setMessage] = useState<{ text: string; isDoubt: boolean } | null>(null);
  const [isSaving, setSaving] = useState(false);
  const isChanged =
    PayType !== first ||
    amount !== most ||
    PayDate !== today ||
    CheckNum !== "" ||
    PayNote !== "" ||
    off !== (work ?? off);
  useUnsaved(isChanged);

  const save = async () => {
    if (isSaving) return false;
    if (Object.values(wrong).some(Boolean) || !amount || !PayDate) {
      setMessage({ text: "Please fix data entry errors first.", isDoubt: false });
      return false;
    }
    setMessage(null);
    setSaving(true);
    const Adjustments = off.map((one) => ({ ...one.adjustment, AdjDate: today, AdjAmt: -toDollars(one.amount) }));
    const fault = await onRefund({
      PayAmt: toDollars(amount),
      PayType,
      PayDate,
      CheckNum,
      PayNote,
      ...(Adjustments.length > 0 && { Adjustments }),
    });
    setSaving(false);
    setMessage(fault);
    return fault === null;
  };
  return (
    <Panel
      title={work ? "Refund (work not performed)" : "Refund"}
      isNarrow
      isSaving={isSaving}
      isUnsaved={isChanged}
      onSave={save}
      onClose={onClose}
      message={message && <Bar kind={message.isDoubt ? "warning" : "danger"}>{message.text}</Bar>}
    >
      <div className={styles.form}>
        <p className={styles.quiet}>
          Save makes a payment of its own below 0. It takes back this payment's splits in their order, up to the amount.
        </p>
        <Fields>
          <PickField
            label="Payment Type"
            value={PayType || null}
            choices={paymentTypes(lists, PayType)}
            onChange={(next) => next && setType(next)}
          />
          <MoneyField
            label="Amount to refund"
            hint={`Of ${showMoney(most)}`}
            value={amount}
            min={1}
            max={most}
            onChange={(value, fault) => {
              setAmount(value);
              setWrong((before) => ({ ...before, amount: fault }));
            }}
          />
          <DateField
            label="Payment Date"
            required
            value={PayDate}
            onChange={(value, fault) => {
              setDate(value);
              setWrong((before) => ({ ...before, day: fault }));
            }}
          />
          <TextField label="Check #" value={CheckNum} onChange={setCheck} />
        </Fields>
        <NoteField kind="Payment" label="Note" rows={2} value={PayNote} onChange={setNote} />
        {work && (
          <Section title="Comes off the account">
            {off.length === 0 && <p className={styles.quiet}>Nothing. Only the payment goes back.</p>}
            {off.map((one) => (
              <div key={one.key} className={styles.work}>
                <MoneyField
                  label={one.text}
                  value={one.amount}
                  min={0}
                  onChange={(value, fault) => {
                    setWrong((before) => ({ ...before, [one.key]: fault }));
                    setOff((all) =>
                      all.map((other) => (other.key === one.key ? { ...other, amount: value ?? 0 } : other)),
                    );
                  }}
                />
                <Button
                  icon="delete"
                  iconOnly
                  onPress={() => {
                    setWrong((before) => ({ ...before, [one.key]: null }));
                    setOff((all) => all.filter((other) => other.key !== one.key));
                  }}
                >
                  {`Leave out ${one.text}`}
                </Button>
              </div>
            ))}
          </Section>
        )}
      </div>
    </Panel>
  );
}
