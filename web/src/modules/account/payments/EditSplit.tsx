// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Payment Split: one split beside the payment, with the arithmetic that shows what is left on its procedure. It changes the payment on the
// screen; only Save on the page saves it.
import { useState } from "react";
import { PatientField } from "../../../app/PatientField";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, Fields } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { type Cents, showMoney } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import type { Lists } from "../lists";
import { cents, currency } from "../words";
import styles from "./Payment.module.css";
import { attach, chosen, onPlan } from "./pay-plans";
import { SelectPayPlan } from "./SelectPayPlan";
import { type Charge, type ChargeRow, isEnforced, isOn, type Split, splitFault, splitOn, totalOf } from "./splits";
import type { PaymentWindow } from "./usePaymentWindow";

const title = "Edit Payment Split";

export function EditSplit({
  split: first,
  rows,
  others,
  payment,
  window,
  lists,
  nameOf,
  onSave,
  onDelete,
  onClose,
}: {
  split: Split;
  rows: readonly ChargeRow[];
  /** The other splits of this payment. */
  others: readonly Split[];
  /** The amount of the payment. */
  payment: Cents;
  window: PaymentWindow;
  lists: Lists;
  nameOf: (PatNum: number) => string;
  onSave: (split: Split) => void;
  /** Not for one that is being added. */
  onDelete?: (() => void) | undefined;
  onClose: () => void;
}) {
  const ask = useAsk();
  const [split, setSplit] = useState(first);
  const [fault, setFault] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isOutside, setOutside] = useState(!window.Patients.some((one) => one.PatNum === first.PatNum));
  const [isAttaching, setAttaching] = useState(false);
  const [asksPlan, setAsksPlan] = useState(false);
  const change = (more: Partial<Split>) => setSplit((now) => ({ ...now, ...more }));
  const charge = rows.find((one) => isOn(split, one.charge));
  /** With it the splits are as much as the payment. */
  const remainder = payment - totalOf(others.filter((one) => one.key !== split.key));

  const save = async () => {
    const wrong = fault
      ? "Please fix data entry errors first."
      : splitFault(split, window.AccountCharges.Charges, lists);
    if (wrong) {
      // What the practice doesn't want as a rule can be done all the same, and the log says so.
      const isUnusual =
        split.UnearnedType && split.ProcNum && isEnforced(lists) && !fault && !split.AdjNum && !split.PayPlanNum;
      if (!isUnusual || !(await ask({ title: "Edit Anyway?", text: wrong, yes: "Edit Anyway", isCareful: true }))) {
        setMessage(wrong);
        return false;
      }
      onSave({ ...split, isEditAnyway: true });
      return true;
    }
    onSave(split);
    return true;
  };

  const plan = async (isOn: boolean) => {
    if (!isOn) return setSplit(onPlan(split, 0));
    const found = attach(window.PayPlans);
    if (found === "none") return setMessage("The selected patient is not the guarantor for any payment plans.");
    if (found === "choose") return setAsksPlan(true);
    await take(found);
  };
  const take = async ({ plan: { PayPlanNum = 0 }, question }: ReturnType<typeof chosen>) => {
    if (question && !(await ask({ title: "Attach to payment plan?", text: question, yes: "Attach" }))) return;
    setSplit((now) => onPlan(now, PayPlanNum));
  };

  const attachTo = (row: ChargeRow) => {
    const { key, SplitNum, amount } = split;
    setSplit({ ...splitOn(row.charge, amount || row.left, lists), key, SplitNum });
    setAttaching(false);
    setMessage(null);
  };
  const detach = () =>
    change({ ProcNum: 0, AdjNum: 0, PayPlanNum: 0, PayPlanChargeNum: 0, PayPlanDebitType: "Unknown" });
  const people = window.Patients.filter((one) => !one.IsMerged || one.PatNum === split.PatNum);

  return (
    <Panel
      title={title}
      isNarrow
      isUnsaved={split !== first}
      onSave={save}
      onClose={onClose}
      message={
        message && (
          <Bar kind="danger" onClose={() => setMessage(null)}>
            {message}
          </Bar>
        )
      }
      buttons={
        onDelete && (
          <Button kind="danger" onPress={onDelete}>
            Delete
          </Button>
        )
      }
    >
      <div className={styles.form}>
        <Fields>
          {isOutside ? (
            <PatientField label="Patient" value={split.PatNum} onChange={(PatNum) => PatNum && change({ PatNum })} />
          ) : (
            <PickField
              label="Patient"
              value={split.PatNum}
              choices={people.map(({ PatNum }) => ({ value: PatNum, text: nameOf(PatNum) }))}
              onChange={(PatNum) => PatNum && change({ PatNum })}
            />
          )}
          <PickField
            label="Provider"
            none="None"
            canBeNone
            value={split.ProvNum || null}
            choices={lists
              .all("Providers")
              .filter((one) => !one.IsHidden || one.ProvNum === split.ProvNum)
              .map((one) => ({ value: one.ProvNum, text: one.Abbr }))}
            onChange={(ProvNum) => change({ ProvNum: ProvNum ?? 0 })}
          />
          <MoneyField
            label="Amount"
            value={split.amount}
            onChange={(amount, wrong) => {
              setFault(wrong);
              if (wrong === null) change({ amount: amount ?? 0 });
            }}
          />
          <div className={styles.remainder}>
            <Button
              {...(remainder === split.amount && { why: "The splits are as much as the payment already." })}
              onPress={() => change({ amount: remainder })}
            >
              {`Remainder ${currency(remainder)}`}
            </Button>
          </div>
          <PickField
            label="Unearned Type"
            none="None"
            canBeNone
            value={split.UnearnedType || null}
            choices={lists
              .defs("PaySplitUnearnedType")
              .filter((one) => !one.IsHidden || one.DefNum === split.UnearnedType)
              .map((one) => ({ value: one.DefNum, text: one.ItemName }))}
            onChange={(UnearnedType) => change({ UnearnedType: UnearnedType ?? 0 })}
          />
          {lists.hasClinics && (
            <PickField
              label="Clinic"
              none="Unassigned"
              canBeNone
              value={split.ClinicNum || null}
              choices={lists
                .all("Clinics")
                .filter((one) => !one.IsHidden || one.ClinicNum === split.ClinicNum)
                .map((one) => ({ value: one.ClinicNum, text: one.Abbr }))}
              onChange={(ClinicNum) => change({ ClinicNum: ClinicNum ?? 0 })}
            />
          )}
        </Fields>
        <CheckField label="Is from another family" checked={isOutside} onChange={setOutside} />
        <CheckField
          label="Attached to Payment Plan"
          checked={split.PayPlanNum !== 0}
          onChange={(isOn) => void plan(isOn)}
        />
        {isAttaching ? (
          <Card title="Attach" level={3} actions={<Button onPress={() => setAttaching(false)}>Cancel Attach</Button>}>
            <Choices rows={rows} PatNum={split.PatNum} onChoose={attachTo} />
          </Card>
        ) : charge ? (
          <Attached
            row={charge}
            amount={split.amount}
            other={others
              .filter((one) => one.key !== split.key && isOn(one, charge.charge))
              .reduce((all, one) => all + one.amount, 0)}
            lists={lists}
            onDetach={detach}
          />
        ) : split.ProcNum || split.AdjNum || split.PayPlanChargeNum ? (
          <Card title="Attached" level={3} actions={<Button onPress={detach}>Detach</Button>}>
            <p className={styles.quiet}>What it is attached to is not in this list.</p>
          </Card>
        ) : (
          <Card title="Not attached" level={3} actions={<Button onPress={() => setAttaching(true)}>Attach</Button>}>
            <p className={styles.quiet}>To no procedure and no adjustment.</p>
          </Card>
        )}
      </div>
      {asksPlan && (
        <SelectPayPlan
          plans={window.PayPlans}
          lists={lists}
          nameOf={nameOf}
          onChoose={(PayPlanNum) => {
            setAsksPlan(false);
            const found = window.PayPlans.find((one) => one.PayPlanNum === PayPlanNum);
            if (PayPlanNum && found) void take(chosen(found));
          }}
        />
      )}
    </Panel>
  );
}

const names: Readonly<Record<Charge["Type"], string>> = {
  Procedure: "Procedure",
  Adjustment: "Adjustment",
  PayPlanCharge: "Payment Plan Charge",
  PaySplit: "Payment Split",
};

/** What is left of it: a sum of the lines that stand there. */
function Attached({
  row: { charge, tooth, provider, date: day, original },
  amount,
  other,
  lists,
  onDetach,
}: {
  row: ChargeRow;
  amount: Cents;
  other: Cents;
  lists: Lists;
  onDetach: () => void;
}) {
  const of = charge.Procedure;
  const facts: readonly (readonly [string, string])[] = [
    ["Date", day || "None"],
    ["Provider", provider],
    ...(of
      ? ([
          ["Tooth", tooth],
          ["Description", of.Descript],
        ] as const)
      : []),
    ...(charge.Type === "Adjustment" ? ([["Type", lists.defName(charge.AdjType)]] as const) : []),
  ];
  const figures: readonly (readonly [string, Cents])[] = [
    ...(of
      ? ([
          ["Fee", cents(of.Fee)],
          ["Writeoffs", -cents(of.WriteOff) - cents(of.WriteOffEst)],
          ["Ins Paid", -cents(of.InsPaid)],
          ["Ins Est", -cents(of.InsEst)],
          ["Adjustments", cents(of.Adjusted)],
          ["Patient Paid", -cents(of.PatientPaid)],
        ] as const)
      : ([
          ["Amount", original],
          ["Credits on it", cents(charge.LeftAttached) - original],
        ] as const)),
    ...(other ? ([["Other splits of this payment", -other]] as const) : []),
    ["This Payment Split", -amount],
  ];
  const left = figures.reduce((all, [, one]) => all + one, 0);
  return (
    <Card title={names[charge.Type]} level={3} actions={<Button onPress={onDetach}>Detach</Button>}>
      <dl className={styles.figures}>
        {facts
          .filter(([, text]) => text)
          .map(([name, text]) => [<dt key={name}>{name}</dt>, <dd key={`${name} text`}>{text}</dd>])}
      </dl>
      <dl className={`${styles.figures} ${styles.sum}`}>
        {figures.map(([name, one]) => [<dt key={name}>{name}</dt>, <dd key={`${name} amount`}>{showMoney(one)}</dd>])}
        <dt className={styles.strong}>Remaining</dt>
        <dd className={styles.strong}>{currency(left)}</dd>
      </dl>
    </Card>
  );
}

function Choices({
  rows,
  PatNum,
  onChoose,
}: {
  rows: readonly ChargeRow[];
  PatNum: number;
  onChoose: (row: ChargeRow) => void;
}) {
  const open = rows.filter((one) => one.charge.PatNum === PatNum && one.left !== 0);
  if (open.length === 0) return <p className={styles.quiet}>Nothing with something left.</p>;
  return (
    <ul className={styles.choices} aria-label="Attach to">
      {open.map((one) => (
        <li key={one.key}>
          <button type="button" onClick={() => onChoose(one)}>
            <span>
              {[one.date, one.provider, one.code, one.tooth].filter(Boolean).join(" \u00b7 ")}
              <small>{one.charge.Procedure?.Descript ?? names[one.charge.Type]}</small>
            </span>
            <span className={styles.amount}>{showMoney(one.left)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
