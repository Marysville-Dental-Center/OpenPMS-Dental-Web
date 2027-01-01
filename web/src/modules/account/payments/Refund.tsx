// SPDX-License-Identifier: AGPL-3.0-or-later
// Refund: a payment of its own that gives all or a part of this one back. Which splits it takes back is the API's. Not for a card: that goes
// back by the card's own way.
import { useState } from "react";
import type { Operations } from "../../../api/types";
import { useUnsaved } from "../../../app/panel";
import { Bar } from "../../../ui/Bar";
import { DateField } from "../../../ui/DateField";
import { type Day, useToday } from "../../../ui/dates";
import { Fields, NoteField, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { type Cents, showMoney, toDollars } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import type { Lists } from "../lists";
import styles from "./Payment.module.css";
import { paymentTypes } from "./payment-save";

type Body = Operations["refundPayment"]["Body"];

export function Refund({
  amount: most,
  PayType: first,
  lists,
  onRefund,
  onClose,
}: {
  amount: Cents;
  PayType: number;
  lists: Lists;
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
  const [wrong, setWrong] = useState<{ amount?: string | null; day?: string | null }>({});
  const [message, setMessage] = useState<{ text: string; isDoubt: boolean } | null>(null);
  const [isSaving, setSaving] = useState(false);
  const isChanged = PayType !== first || amount !== most || PayDate !== today || CheckNum !== "" || PayNote !== "";
  useUnsaved(isChanged);

  const save = async () => {
    if (isSaving) return false;
    if (wrong.amount || wrong.day || !amount || !PayDate) {
      setMessage({ text: "Please fix data entry errors first.", isDoubt: false });
      return false;
    }
    setMessage(null);
    setSaving(true);
    const fault = await onRefund({ PayAmt: toDollars(amount), PayType, PayDate, CheckNum, PayNote });
    setSaving(false);
    setMessage(fault);
    return fault === null;
  };
  return (
    <Panel
      title="Refund"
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
        <NoteField label="Note" rows={2} value={PayNote} onChange={setNote} />
      </div>
    </Panel>
  );
}
