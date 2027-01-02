// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Payment Split: one split beside the payment, with the arithmetic that shows what is left on its procedure. It changes the payment on the
// screen; only Save on the page saves it.
import { useState } from "react";
import { ask as askApi } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useLists } from "../../../app/lists";
import { PatientField } from "../../../app/PatientField";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import type { Day } from "../../../ui/dates";
import { CheckField, Fields } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { type Cents, showMoney } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { worksIn } from "../adjustment/rules";
import { wordsOf } from "../claims/FinalizePayment";
import type { Lists } from "../lists";
import { cents, currency, date } from "../words";
import styles from "./Payment.module.css";
import { isPlanPrepayment, onPlan, plansFor, toChoose } from "./pay-plans";
import { SelectPayPlan } from "./SelectPayPlan";
import {
  type Charge,
  type ChargeRow,
  isEnforced,
  isForPayer,
  isOn,
  type Split,
  splitFault,
  splitOn,
  totalOf,
} from "./splits";
import type { PaymentWindow } from "./usePaymentWindow";

const title = "Edit Payment Split";

export function EditSplit({
  split: first,
  rows,
  others,
  payment,
  payDay,
  window,
  lists,
  nameOf,
  isReckoned,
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
  payDay: Day;
  window: PaymentWindow;
  lists: Lists;
  nameOf: (PatNum: number) => string;
  /** The server says which installments the money of a plan pays: then the panel names none. */
  isReckoned: boolean;
  onSave: (split: Split) => void;
  /** Not for one that is being added. */
  onDelete?: (() => void) | undefined;
  onClose: () => void;
}) {
  const ask = useAsk();
  const rights = useRights();
  const clinics = useLists("Prefs", "ProviderClinicLinks", "Userods", "UserClinics").lists;
  const [split, setSplit] = useState(first);
  const [fault, setFault] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isOutside, setOutside] = useState(!window.Patients.some((one) => one.PatNum === first.PatNum));
  const [isAttaching, setAttaching] = useState(false);
  const [isAnyway, setAnyway] = useState(first.isEditAnyway ?? false);
  const [isLooking, setLooking] = useState(false);
  /** Several plans fit. */
  const [plans, setPlans] = useState<readonly Schemas["PayPlan"][] | null>(null);
  const change = (more: Partial<Split>) => setSplit((now) => ({ ...now, ...more }));
  const isOfPlan = isReckoned && split.PayPlanNum !== 0;
  const charge = isOfPlan ? undefined : rows.find((one) => isOn(split, one.charge));
  const workOf = ({ ProcNum, AdjNum }: Split) =>
    rows.find(({ charge: { Type, ...one } }) =>
      ProcNum ? Type === "Procedure" && one.ProcNum === ProcNum : Type === "Adjustment" && one.AdjNum === AdjNum,
    );
  const isPlannedWork = (one: Split) => one.ProcNum !== 0 && workOf(one)?.charge.Procedure?.ProcStatus === "TP";

  // ---- What is held -----------------------------------------------------------------------------------------------------------------------

  // What it is attached to says whose it is, and as strictly as the practice wants it, for whom.
  const isOnWork = split.ProcNum !== 0 || split.AdjNum !== 0;
  const isHeld = isOnWork && !isAnyway;
  const isProviderHeld = isHeld && isEnforced(lists);
  const isTypeHeld = isHeld && !isPlannedWork(split);
  /** Money paid ahead has no provider, unless the practice allows that. */
  const mayBeBoth = isAnyway || lists.isOn("AllowPrepayProvider");
  const remainder = payment - totalOf(others.filter((one) => one.key !== split.key));
  const inClinic = (ProvNum: number) => !clinics || worksIn(split.ClinicNum || null, ProvNum, clinics);

  // ---- Payment plans ----------------------------------------------------------------------------------------------------------------------

  const looking = async (act: () => Promise<void>) => {
    setMessage(null);
    setLooking(true);
    try {
      await act();
    } catch (error) {
      setMessage(wordsOf(error));
    } finally {
      setLooking(false);
    }
  };
  const [taken, setTaken] = useState<Schemas["PayPlan"] | null>(null);
  /** Who pays the plan, and gets what is paid on it. */
  const payerOf = (PayPlanNum: number): number | undefined => {
    if (!isReckoned || !isForPayer(lists) || !PayPlanNum) return undefined;
    const known =
      (taken?.PayPlanNum === PayPlanNum && taken.Guarantor) ||
      window.PayPlans.find((one) => one.PayPlanNum === PayPlanNum)?.Guarantor ||
      rows.find((one) => one.charge.PayPlanNum === PayPlanNum)?.charge.Guarantor;
    return known || undefined;
  };
  /** As one speaks of somebody. */
  const fullName = (PatNum: number) => {
    const one = window.Patients.find((other) => other.PatNum === PatNum);
    return [one?.FName, one?.LName].filter(Boolean).join(" ") || nameOf(PatNum);
  };
  const pickPatient = async (PatNum: number) => {
    const payer = payerOf(split.PayPlanNum);
    if (!payer || PatNum === payer) return change({ PatNum });
    const isPayers = await ask({
      title: "Whose account?",
      text: `The plan is paid by ${fullName(payer)}. This payment would count on ${fullName(PatNum)}'s account, and on the plan.`,
      yes: `Enter it for ${fullName(payer)}`,
      no: `Keep ${fullName(PatNum)}`,
    });
    change({ PatNum: isPayers ? payer : PatNum });
  };
  const plan = (isOn: boolean) => {
    if (!isOn) {
      // Off the plan it belongs to the patient of the work again.
      const own = isOfPlan ? workOf(split)?.charge.PatNum : undefined;
      return setSplit((now) => ({ ...onPlan(now, 0), ...(own && { PatNum: own }) }));
    }
    void looking(async () => {
      const onPlans = workOf(split)?.charge.OnPlans.map(({ PayPlanNum }) => PayPlanNum) ?? [];
      const own = await askApi("listPayPlans", { Query: { ConcernsPatNums: [split.PatNum], Limit: 1000 } });
      const ofWork =
        onPlans.length > 0 ? (await askApi("listPayPlans", { Query: { PayPlanNums: onPlans } })).data.Items : [];
      const found = plansFor(split, [...own.data.Items, ...ofWork], {
        lists,
        isPlannedWork: isPlannedWork(split),
        isOutside,
        family: new Set(window.Patients.map(({ PatNum }) => PatNum)),
      });
      if ("refusal" in found) return setMessage(found.refusal);
      const [only, ...more] = found.plans;
      if (more.length > 0) setPlans(found.plans);
      else if (only) await take(only);
    });
  };
  const take = async (chosen: Schemas["PayPlan"]) => {
    const { PayPlanNum = 0, IsClosed, Guarantor } = chosen;
    const text = "The selected payment plan is closed. Attach this payment split to it anyway?";
    if (IsClosed && !(await ask({ title: "Attach to payment plan?", text, yes: "Attach" }))) return;
    const payer = isReckoned && isForPayer(lists) ? Guarantor : undefined;
    setTaken(chosen);
    if (payer && !window.Patients.some((one) => one.PatNum === payer)) setOutside(true);
    setSplit((now) => ({ ...onPlan(now, PayPlanNum), ...(payer && { PatNum: payer }) }));
  };

  // ---- What one changes -------------------------------------------------------------------------------------------------------------------

  const pickProvider = (ProvNum: number) => {
    if (!ProvNum || !split.UnearnedType || mayBeBoth) return change({ ProvNum });
    setSplit((now) => ({ ...onPlan(now, 0), ProvNum, UnearnedType: 0 }));
  };
  const pickType = (UnearnedType: number) => {
    if (mayBeBoth || !UnearnedType) return change({ UnearnedType });
    // Money paid ahead for a plan stays on it.
    const isAhead = isPlanPrepayment({ UnearnedType }, lists);
    setSplit((now) => ({ ...(isAhead ? now : onPlan(now, 0)), ProvNum: 0, UnearnedType }));
  };
  const switchFamily = (isOther: boolean) => {
    setOutside(isOther);
    setSplit((now) => ({
      ...(isAnyway ? now : { ...onPlan(now, 0), ProcNum: 0 }),
      ...(!isOther && { PatNum: window.PatNum }),
    }));
  };
  const attachTo = (row: ChargeRow) => {
    const { key, SplitNum, amount, PayPlanNum } = split;
    const next = { ...splitOn(row.charge, amount || row.left, lists), key, SplitNum };
    // It stays on its plan when that has this work too.
    const staysOn =
      PayPlanNum !== 0 &&
      !next.PayPlanNum &&
      !(next.UnearnedType && isPlannedWork(next)) &&
      row.charge.OnPlans.some((one) => one.PayPlanNum === PayPlanNum);
    const payer = payerOf(PayPlanNum);
    setSplit(staysOn ? { ...onPlan(next, PayPlanNum), ...(payer && { PatNum: payer }) } : next);
    setAttaching(false);
    setMessage(null);
  };
  const detach = () => setSplit((now) => ({ ...(isReckoned ? now : onPlan(now, 0)), ProcNum: 0, AdjNum: 0 }));
  /** On a plan its own work, whoever it was for; else the patient's. An installment is nothing that one chooses. */
  const choices = rows.filter(({ charge: one }) => {
    if (isOfPlan) return one.Type !== "PayPlanCharge" && one.OnPlans.some((on) => on.PayPlanNum === split.PayPlanNum);
    return one.PatNum === split.PatNum && !(isReckoned && one.Type === "PayPlanCharge");
  });

  const save = async () => {
    if (isLooking) return false;
    let now = split;
    // Hidden money of planned work that it is taken off becomes money that one sees.
    const isHidden = lists.find("Defs", "DefNum", first.UnearnedType)?.ItemValue;
    if (isPlannedWork(first) && !now.ProcNum && isHidden) {
      const text = "Hidden split is no longer attached to a procedure. Change unearned type to default?";
      if (await ask({ title, text, yes: "Change", no: "Leave" }))
        now = { ...now, UnearnedType: Number(lists.text("PrepaymentUnearnedType")) || 0 };
      if (!lists.isOn("AllowPrepayProvider")) now = { ...now, ProvNum: 0 };
    }
    now = { ...now, ...(isAnyway && { isEditAnyway: true }) };
    const wrong = fault ? "Please fix data entry errors first." : splitFault(now, window.AccountCharges.Charges, lists);
    if (wrong) {
      setMessage(wrong);
      return false;
    }
    if (now.UnearnedType && now.ProvNum && !isPlannedWork(now) && !lists.isOn("AllowPrepayProvider"))
      now = { ...now, UnearnedType: 0 };
    onSave(now);
    return true;
  };
  const stored = window.Splits.find((one) => one.SplitNum && one.SplitNum === split.SplitNum);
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
        <p className={styles.quiet}>
          {[
            `Payment Date ${date(payDay) || "none"}`,
            stored?.DateEntry && `Entry Date ${date(stored.DateEntry.slice(0, 10))}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <Fields>
          {isOutside ? (
            <PatientField
              label="Patient"
              value={split.PatNum}
              readOnly={isHeld}
              onChange={(PatNum) => PatNum && void pickPatient(PatNum)}
            />
          ) : (
            <PickField
              label="Patient"
              value={split.PatNum}
              readOnly={isHeld}
              choices={people.map(({ PatNum }) => ({ value: PatNum, text: nameOf(PatNum) }))}
              onChange={(PatNum) => PatNum && void pickPatient(PatNum)}
            />
          )}
          <PickField
            label="Provider"
            none="None"
            canBeNone
            readOnly={isProviderHeld}
            value={split.ProvNum || null}
            choices={lists
              .all("Providers")
              .filter((one) => (!one.IsHidden && inClinic(one.ProvNum)) || one.ProvNum === split.ProvNum)
              .map((one) => ({ value: one.ProvNum, text: one.Abbr }))}
            onChange={(ProvNum) => pickProvider(ProvNum ?? 0)}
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
            readOnly={isTypeHeld}
            value={split.UnearnedType || null}
            choices={lists
              .defs("PaySplitUnearnedType")
              .filter(
                (one) =>
                  !one.IsHidden ||
                  one.DefNum === split.UnearnedType ||
                  isPlanPrepayment({ UnearnedType: one.DefNum }, lists),
              )
              .map((one) => ({ value: one.DefNum, text: one.ItemName }))}
            onChange={(UnearnedType) => pickType(UnearnedType ?? 0)}
          />
          {lists.hasClinics && (
            <PickField
              label="Clinic"
              none="Unassigned"
              canBeNone
              readOnly={isProviderHeld}
              value={split.ClinicNum || null}
              choices={lists
                .all("Clinics")
                .filter((one) => !one.IsHidden || one.ClinicNum === split.ClinicNum)
                .map((one) => ({ value: one.ClinicNum, text: one.Abbr }))}
              onChange={(ClinicNum) => change({ ClinicNum: ClinicNum ?? 0 })}
            />
          )}
        </Fields>
        {isProviderHeld && (
          <div className={styles.spread}>
            <span className={styles.quiet}>Whose it is, for whom and where goes by what it is attached to.</span>
            <Button {...rights.missing("Setup")} onPress={() => setAnyway(true)}>
              Edit Anyway
            </Button>
          </div>
        )}
        <CheckField label="Is from another family" checked={isOutside} readOnly={isHeld} onChange={switchFamily} />
        <CheckField
          label="Attached to Payment Plan"
          checked={split.PayPlanNum !== 0}
          readOnly={isLooking}
          onChange={plan}
        />
        {isAttaching ? (
          <Card title="Attach" level={3} actions={<Button onPress={() => setAttaching(false)}>Cancel Attach</Button>}>
            <Choices rows={choices} hasAll={isOfPlan} lists={lists} onChoose={attachTo} />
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
        ) : isOfPlan ? (
          <Card
            title="On a payment plan"
            level={3}
            actions={
              isOnWork ? (
                <Button onPress={detach}>Detach</Button>
              ) : (
                <Button onPress={() => setAttaching(true)}>Attach</Button>
              )
            }
          >
            <p className={styles.quiet}>
              {[
                isOnWork && `For ${workText(workOf(split))}.`,
                "The money pays the oldest installments first, and what is left goes on to the next ones.",
              ]
                .filter(Boolean)
                .join(" ")}
            </p>
          </Card>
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
      {plans && (
        <SelectPayPlan
          plans={plans.map((one) => toChoose(one, window.PayPlans))}
          lists={lists}
          nameOf={nameOf}
          onChoose={(PayPlanNum) => {
            setPlans(null);
            const found = plans.find((one) => one.PayPlanNum === PayPlanNum);
            if (PayPlanNum && found) void take(found);
          }}
        />
      )}
    </Panel>
  );
}

/** "1/12/2027 EX002 #14 Crown" */
const workText = (row: ChargeRow | undefined): string =>
  row
    ? [row.date, row.code, row.tooth && `#${row.tooth}`, row.type].filter(Boolean).join(" ")
    : "work that is not in this list";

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
  hasAll,
  lists,
  onChoose,
}: {
  rows: readonly ChargeRow[];
  /** What is paid off as well: the work of a plan has nothing left of its own. */
  hasAll: boolean;
  lists: Lists;
  onChoose: (row: ChargeRow) => void;
}) {
  const [showsAll, setShowsAll] = useState(hasAll);
  const shown = rows.filter((one) => showsAll || one.left !== 0);
  return (
    <>
      {!hasAll && rows.some((one) => one.left === 0) && (
        <CheckField label="Also what has nothing left" checked={showsAll} onChange={setShowsAll} />
      )}
      {shown.length === 0 && <p className={styles.quiet}>Nothing with something left.</p>}
      <ul className={styles.choices} aria-label="Attach to">
        {shown.map((one) => (
          <li key={one.key}>
            <button type="button" onClick={() => onChoose(one)}>
              <span>
                {[
                  one.date,
                  one.provider,
                  lists.hasClinics && (lists.clinic(one.charge.ClinicNum)?.Abbr ?? "Unassigned"),
                  one.code,
                  one.tooth,
                ]
                  .filter(Boolean)
                  .join(" \u00b7 ")}
                <small>{`${one.type} \u00b7 Amt Orig ${currency(one.original)}`}</small>
              </span>
              <span className={styles.amount}>{showMoney(one.left)}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
