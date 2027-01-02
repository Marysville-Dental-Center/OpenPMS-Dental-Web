// SPDX-License-Identifier: AGPL-3.0-or-later
// The patient pays more than a payment plan has charged until now: what becomes of that, for each plan. It is always asked, and before anything is
// saved or a card is charged.
import { useState } from "react";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { RadioField } from "../../../ui/Field";
import type { Cents } from "../../../ui/money";
import { currency } from "../words";
import type { PlanAnswer } from "./plan-preview";

export interface Overpaid {
  PayPlanNum: number;
  /** "Payment plan of 12/10/2026, Sample, Anna" */
  name: string;
  above: Cents;
}
export type PlanAnswers = readonly { PayPlanNum: number; Becomes: PlanAnswer }[];

const choices = [
  { value: "Prepayment", text: "Keep it for the next payments" },
  { value: "Principal", text: "Pay down the plan now" },
] as const satisfies readonly { value: PlanAnswer; text: string }[];

export function PlanOverpaid({
  plans,
  onAnswer,
}: {
  plans: readonly Overpaid[];
  /** `null`: back to the payment. */
  onAnswer: (answers: PlanAnswers | null) => void;
}) {
  const [chosen, setChosen] = useState<ReadonlyMap<number, PlanAnswer>>(new Map());
  const [only, ...others] = plans;
  const back = <Button onPress={() => onAnswer(null)}>Back to the payment</Button>;
  if (!only) return null;
  if (others.length === 0)
    return (
      <Dialog
        title={only.name}
        onClose={() => onAnswer(null)}
        buttons={
          <>
            {choices.map(({ value, text }) => (
              <Button key={value} onPress={() => onAnswer([{ PayPlanNum: only.PayPlanNum, Becomes: value }])}>
                {text}
              </Button>
            ))}
            {back}
          </>
        }
      >
        {`The patient pays ${currency(only.above)} more than this plan has charged until now. What should happen with it?`}
      </Dialog>
    );
  const answers = plans.flatMap(({ PayPlanNum }) => {
    const Becomes = chosen.get(PayPlanNum);
    return Becomes ? [{ PayPlanNum, Becomes }] : [];
  });
  return (
    <Dialog
      title="Payment plans"
      onClose={() => onAnswer(null)}
      buttons={
        <>
          <Button
            kind="primary"
            {...(answers.length < plans.length && { why: "Choose for each plan." })}
            onPress={() => onAnswer(answers)}
          >
            Continue
          </Button>
          {back}
        </>
      }
    >
      <p>The patient pays more than these plans have charged until now. What should happen with it?</p>
      {plans.map(({ PayPlanNum, name, above }) => (
        <RadioField
          key={PayPlanNum}
          label={`${name}: ${currency(above)} more`}
          value={chosen.get(PayPlanNum) ?? null}
          choices={choices}
          onChange={(value) => setChosen((now) => new Map(now).set(PayPlanNum, value))}
        />
      ))}
    </Dialog>
  );
}
