// SPDX-License-Identifier: AGPL-3.0-or-later
// Beside what is signed: the other plans that the patient could choose, and one box for each signature.
import type { ChangeOfUser } from "../../app/Signer";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { showMoney } from "../../ui/money";
import { SignatureBox } from "../../ui/SignatureBox";
import { headingOf, type Option } from "./HandedPlan";
import type { SignBoxRules } from "./lists";
import styles from "./Sign.module.css";
import type { BoxDraft } from "./signing";

/** One box: who signs, the signature, and the name in letters where the layout has a line for it. */
export function BoxCard({
  rule,
  box,
  isSigned,
  about,
  right,
  user,
  isProvider,
  other,
  onChange,
}: {
  rule: SignBoxRules;
  box: BoxDraft;
  isSigned: boolean;
  about: string | undefined;
  /** The permission that is missing, in words. */
  right: string | undefined;
  user: { UserNum: number; UserName: string };
  isProvider: (UserNum: number) => boolean;
  other: ChangeOfUser;
  onChange: (next: Partial<BoxDraft>) => void;
}) {
  const who = other.signer?.User ?? user;
  const noProvider = other.signer
    ? "This signature box is restricted to providers, and the selected user is not linked to a provider."
    : "This signature box is restricted to providers, and you are not linked to a provider.";
  const why = right ?? (rule.isForProviders && !isProvider(who.UserNum) ? noProvider : undefined);
  const now = box.isElectronic
    ? `Signed electronically by ${who.UserName}, not saved yet`
    : box.isCleared
      ? "The signature is cleared when you save."
      : about;
  const isThere = box.isElectronic || (isSigned && !box.isCleared);
  return (
    <section className={styles.boxCard} aria-label={rule.label}>
      <SignatureBox
        label={rule.label}
        strokes={box.strokes}
        about={now}
        why={why}
        onChange={(strokes) => onChange({ strokes, isElectronic: false })}
        onClear={isThere ? () => onChange({ isElectronic: false, isCleared: isSigned }) : undefined}
        actions={
          (rule.allowsElectronic || rule.isForProviders) && (
            <Button why={right} onPress={other.open}>
              Change User
            </Button>
          )
        }
      />
      {other.form}
      {other.signer && (
        <p className={styles.signer}>
          {`Signer: ${other.signer.User.UserName}`}
          <Button kind="subtle" onPress={other.clear}>
            {`Back to ${user.UserName}`}
          </Button>
        </p>
      )}
      {rule.allowsElectronic && (
        <div>
          <Button why={why} onPress={() => onChange({ isElectronic: true, strokes: [] })}>
            Sign electronically
          </Button>
        </div>
      )}
      {rule.hasName && (
        <TextField
          label="Type name here"
          value={box.name}
          maxLength={255}
          readOnly={Boolean(why)}
          onChange={(name) => onChange({ name })}
        />
      )}
    </section>
  );
}

/** The one that shows is the first. Another one has its own address. */
export function OptionList({
  options,
  onChoose,
}: {
  options: readonly Option[];
  onChoose: (TreatPlanNum: number) => void;
}) {
  return (
    <fieldset className={styles.optionList}>
      <legend className="only-read">Options of this patient</legend>
      {options.map(({ plan, rows, estimate }, at) => (
        <label key={plan.TreatPlanNum}>
          <input type="radio" name="option" checked={at === 0} onChange={() => onChoose(plan.TreatPlanNum)} />
          <span>
            <strong>{headingOf({ plan })}</strong>
            <small>
              {plan.IsRowsLeftOut
                ? "Open it to see its procedures"
                : `${at === 0 ? "This one. " : ""}${rows.length === 1 ? "1 procedure" : `${rows.length} procedures`}`}
            </small>
          </span>
          {!plan.IsRowsLeftOut && <strong>{`$${showMoney(estimate.patient)}`}</strong>}
        </label>
      ))}
    </fieldset>
  );
}
