// SPDX-License-Identifier: AGPL-3.0-or-later
// What the patient holds: the treatments to choose from, what each costs, and the place to sign.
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
  if (is === "inDoubt")
    return "We don't know whether your signature was saved. Press Sign once more, or give this back to our staff.";
  if (isStale || code === "plan_changed" || code === "signature_changed")
    return `The plan was changed just now, so it isn't signed. ${giveBack}`;
  return `It could not be signed. ${giveBack}`;
};

export function HandedPlan({
  options,
  declinesOthers,
  label,
  hasName,
  onSign,
}: {
  /** What the patient may sign. The one that the staff has open is the first. */
  options: readonly [Option, ...Option[]];
  /** The patient has other open offers, and the signature says no to them. */
  declinesOthers: boolean;
  label: string;
  hasName: boolean;
  /** When it is done, this goes away. */
  onSign: (option: Option, signature: { strokes: readonly Stroke[]; name: string }) => Promise<Outcome<unknown>>;
}) {
  const [chosen, setChosen] = useState(options[0].plan.TreatPlanNum);
  const [strokes, setStrokes] = useState<readonly Stroke[]>([]);
  const [name, setName] = useState("");
  const [isBusy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<NotDone | null>(null);
  const own = options.find((one) => one.plan.TreatPlanNum === chosen) ?? options[0];
  const sign = async () => {
    setBusy(true);
    const done = await onSign(own, { strokes, name });
    if (done.is === "done") return;
    setTrouble(done);
    setBusy(false);
  };
  // What is in doubt can be sent again just as it was, and nothing else. After any other refusal the staff looks first.
  const isOver = trouble !== null;
  const canSign = trouble === null || trouble.is === "inDoubt";
  const choose = (TreatPlanNum: number) => {
    if (isBusy || isOver) return;
    setChosen(TreatPlanNum);
    // What was signed was signed for the other one.
    setStrokes([]);
  };
  return (
    <>
      <p className={styles.handWords}>
        {options.length > 1 && "Choose one, then sign below. "}
        All amounts are estimates.
      </p>
      <div className={styles.options} {...(options.length > 1 && { role: "radiogroup", "aria-label": "Treatments" })}>
        {options.map((one) => (
          <OptionCard
            key={one.plan.TreatPlanNum}
            option={one}
            isOwn={one === own}
            isClosed={isBusy || isOver}
            {...(options.length > 1 && { onChoose: () => choose(one.plan.TreatPlanNum) })}
          />
        ))}
      </div>
      {own.plan.Note && (
        <section className={styles.handNote} aria-label="Note">
          <strong>Note</strong>
          <p>{own.plan.Note}</p>
        </section>
      )}
      <div className={styles.handFoot}>
        {trouble && <Bar kind="danger">{troubleFor(trouble)}</Bar>}
        <p className={styles.handWords}>
          {`For: ${headingOf(own)}, ${money(own.estimate.patient)}`}
          {declinesOthers && ". When you sign, we note that you don't want our other offers."}
        </p>
        <SignatureBox
          label={label}
          strokes={strokes}
          onChange={setStrokes}
          why={isOver ? "This stays as you signed it." : undefined}
        />
        <div className={styles.handButtons}>
          {hasName && (
            <TextField label="Type name here" value={name} maxLength={255} readOnly={isOver} onChange={setName} />
          )}
          <Button
            kind="primary"
            busy={isBusy}
            why={!canSign ? giveBack : strokes.length === 0 ? "Please sign in the box first." : undefined}
            onPress={() => void sign()}
          >
            Sign
          </Button>
        </div>
      </div>
    </>
  );
}

function OptionCard({
  option,
  isOwn,
  isClosed,
  onChoose,
}: {
  option: Option;
  isOwn: boolean;
  /** One of them is on its way, or was: another one can't be chosen any more. */
  isClosed: boolean;
  /** Nothing where there is only one. */
  onChoose?: () => void;
}) {
  const { rows, estimate } = option;
  const title = headingOf(option);
  return (
    <section className={`${styles.option} ${isOwn ? styles.own : ""}`} aria-label={title}>
      {onChoose ? (
        <label className={styles.pick}>
          <input type="radio" name="treatment" checked={isOwn} disabled={isClosed && !isOwn} onChange={onChoose} />
          <strong>{title}</strong>
        </label>
      ) : (
        <strong>{title}</strong>
      )}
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
