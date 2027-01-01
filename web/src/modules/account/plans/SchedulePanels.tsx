// SPDX-License-Identifier: AGPL-3.0-or-later
// What is done to a schedule that has begun: Recalculate (FormPayPlanRecalculate), and a negative adjustment. Both are stored with the plan.
import { useState } from "react";
import { useUnsaved } from "../../../app/panel";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button, blockedText } from "../../../ui/Button";
import { CheckField, RadioField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import type { Cents } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import styles from "../payments/Payment.module.css";
import { currency } from "../words";
import { adjustmentFault, type How } from "./recalculate";

export function RecalculatePanel({
  lostWith,
  onDone,
  onClose,
}: {
  /** What falls away when it is done so. */
  lostWith: (how: How) => string | undefined;
  onDone: (how: How) => void;
  onClose: () => void;
}) {
  const [how, setHow] = useState<How>({ isPrepay: true, isInterestAnew: true });
  const lost = lostWith(how);
  return (
    <Panel
      title="Payment Plan Recalculate"
      about="The charges until today stay, and those to come are made anew. It is stored when the plan is saved."
      isNarrow
      onClose={onClose}
      hasCancel
      buttons={
        <Button
          kind="primary"
          onPress={() => {
            onDone(how);
            onClose();
          }}
        >
          Recalculate
        </Button>
      }
    >
      <div className={styles.form}>
        <RadioField
          label="Payment Allocation Method"
          value={how.isPrepay ? "prepay" : "principal"}
          choices={[
            { value: "prepay", text: "Prepay: what was paid ahead pays the next charges" },
            { value: "principal", text: "Pay on principal: what was paid ahead makes the rest smaller" },
          ]}
          onChange={(value) => setHow((now) => ({ ...now, isPrepay: value === "prepay" }))}
        />
        <CheckField
          label="Recalculate Interest"
          checked={how.isInterestAnew}
          onChange={(isInterestAnew) => setHow((now) => ({ ...now, isInterestAnew }))}
        />
        {lost && <Bar kind="warning">{lost}</Bar>}
      </div>
    </Panel>
  );
}

export function AdjustPanel({
  balance,
  account,
  onDone,
  onClose,
}: {
  /** What is still to be paid. */
  balance: Cents;
  /** Why it can't go to the account as well. */
  account: Blocked;
  onDone: (amount: Cents, isInAccount: boolean) => void;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState<Cents | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const [isInAccount, setInAccount] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  useUnsaved(amount !== null);
  const why = blockedText(account);
  return (
    <Panel
      title="Negative Pay Plan Adjustment"
      about={`${currency(balance)} is still to be paid. The last charges become smaller first. It is stored when the plan is saved.`}
      isNarrow
      onClose={onClose}
      isUnsaved={amount !== null}
      onSave={async () => {
        const fault = wrong ? "Please fix data entry errors first." : adjustmentFault(amount, balance);
        setTrouble(fault ?? null);
        if (fault) return false;
        onDone(amount ?? 0, isInAccount);
        onClose();
        return true;
      }}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
    >
      <div className={styles.form}>
        <MoneyField
          label="Amount"
          value={amount}
          onChange={(next, fault) => {
            setWrong(fault);
            setTrouble(null);
            if (fault === null) setAmount(next);
          }}
        />
        <CheckField
          label="Also make line item in Account Module"
          checked={isInAccount}
          readOnly={why !== undefined}
          onChange={setInAccount}
        />
        {why && <p className={styles.quiet}>{why}</p>}
      </div>
    </Panel>
  );
}
