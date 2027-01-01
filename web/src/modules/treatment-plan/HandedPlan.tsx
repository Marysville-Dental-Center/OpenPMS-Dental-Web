// SPDX-License-Identifier: AGPL-3.0-or-later
// What the patient holds: the treatment, what it costs, and the place to sign. What else was offered stands below, to compare: the web server
// lets a patient do one thing, so another plan is chosen by the staff.
import { useState } from "react";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { dollars } from "../../ui/money";
import { SignatureBox, type Stroke } from "../../ui/SignatureBox";
import type { Plan } from "./answers";
import type { Estimate } from "./estimate";
import type { ProcedureRow } from "./rows";
import styles from "./Sign.module.css";
import type { NotDone, Outcome } from "./sending";
import { choiceNote } from "./signing";

const money = (cents: number) => dollars(cents / 100);

/** What the staff call it, in words for somebody who pays it. */
const words: Readonly<Record<string, string>> = {
  Fee: "Fees",
  Insurance: "Insurance pays, estimated",
  DPlan: "Discount plan",
  "Tax Est": "Tax, estimated",
};

export interface Option {
  plan: Plan;
  rows: readonly ProcedureRow[];
  estimate: Estimate;
}
export const headingOf = ({ plan }: Pick<Option, "plan">): string => plan.Heading || "Treatment plan";

const giveBack = "Please give this back to our staff.";
/** Nobody of the staff reads this, so it says only what the patient can do. */
const troubleFor = ({ is, code, isStale }: NotDone): string => {
  if (is === "inDoubt") return `We don't know whether your signature was saved. ${giveBack}`;
  if (isStale || code === "plan_changed" || code === "signature_changed")
    return `The plan was changed just now, so it isn't signed. ${giveBack}`;
  return `It could not be signed. ${giveBack}`;
};

export function HandedPlan({
  options: [own, ...others],
  label,
  hasName,
  onSign,
}: {
  /** The one to sign is the first. */
  options: readonly [Option, ...Option[]];
  label: string;
  hasName: boolean;
  /** When it is done, this goes away. */
  onSign: (signature: { strokes: readonly Stroke[]; name: string }) => Promise<Outcome<unknown>>;
}) {
  const [strokes, setStrokes] = useState<readonly Stroke[]>([]);
  const [name, setName] = useState("");
  const [isBusy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<NotDone | null>(null);
  const sign = async () => {
    setBusy(true);
    const done = await onSign({ strokes, name });
    if (done.is === "done") return;
    setTrouble(done);
    setBusy(false);
  };
  return (
    <>
      <p className={styles.handWords}>All amounts are estimates.</p>
      <OptionCard option={own} isOwn />
      {own.plan.Note && (
        <section className={styles.handNote} aria-label="Note">
          <strong>Note</strong>
          <p>{own.plan.Note}</p>
        </section>
      )}
      {others.length > 0 && (
        <section className={styles.others} aria-label="What else we offered">
          <h2>What else we offered</h2>
          <p className={styles.handWords}>
            {`${choiceNote([own, ...others].map((one) => one.plan))} To choose another one, give this back to our staff.`}
          </p>
          <div className={styles.options}>
            {others.map((one) => (
              <OptionCard key={one.plan.TreatPlanNum} option={one} />
            ))}
          </div>
        </section>
      )}
      <div className={styles.handFoot}>
        {trouble && <Bar kind="danger">{troubleFor(trouble)}</Bar>}
        <p className={styles.handWords}>{`For: ${headingOf(own)}, ${money(own.estimate.patient)}`}</p>
        <SignatureBox label={label} strokes={strokes} onChange={setStrokes} />
        <div className={styles.handButtons}>
          {hasName && <TextField label="Type name here" value={name} maxLength={255} onChange={setName} />}
          <Button
            kind="primary"
            busy={isBusy}
            // After a refusal the staff looks first: nothing is sent a second time from here.
            why={trouble ? giveBack : strokes.length === 0 ? "Please sign in the box first." : undefined}
            onPress={() => void sign()}
          >
            Sign
          </Button>
        </div>
      </div>
    </>
  );
}

function OptionCard({ option, isOwn = false }: { option: Option; isOwn?: boolean }) {
  const { rows, estimate } = option;
  const title = headingOf(option);
  return (
    <section className={`${styles.option} ${isOwn ? styles.own : ""}`} aria-label={title}>
      <strong>{title}</strong>
      <table>
        <thead>
          <tr>
            <th scope="col">Tooth</th>
            <th scope="col">Treatment</th>
            <th scope="col">Your part</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td>{row.tooth || "–"}</td>
              <td>{row.name}</td>
              <td>{money(row.patient)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl>
        {estimate.lines.map((line) => (
          <div key={line.name}>
            <dt>{words[line.name] ?? line.name}</dt>
            <dd>{money(line.amount)}</dd>
          </div>
        ))}
        <div className={styles.youPay}>
          <dt>You pay</dt>
          <dd>{money(estimate.patient)}</dd>
        </div>
      </dl>
    </section>
  );
}
