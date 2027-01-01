// SPDX-License-Identifier: AGPL-3.0-or-later
// What stands beside the procedures: the estimate with the buttons, the benefits, the preauthorizations; and the note below them.
import { type FocusEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { Link } from "../../app/Link";
import { useUnsaved } from "../../app/panel";
import { Bar } from "../../ui/Bar";
import { type Blocked, Button } from "../../ui/Button";
import { Card, Facts } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import { type Day, shortDate } from "../../ui/dates";
import { CheckField, NoteField } from "../../ui/Field";
import { Mark, Meter } from "../../ui/Mark";
import { showMoney } from "../../ui/money";
import { ifRead } from "../../ui/wrong";
import type { Plan, PreAuth, Screen } from "./answers";
import { type BenefitShown, benefitCards, type Estimate } from "./estimate";
import type { Lists } from "./lists";
import type { PredetMark } from "./predetermination";
import type { NoteConflict, usePlanSaves } from "./saves";
import type { NotDone } from "./sending";
import styles from "./TreatmentPlan.module.css";

const dollars = (cents: number) => `${cents < 0 ? "-" : ""}$${showMoney(Math.abs(cents))}`;

// ---- Estimate ---------------------------------------------------------------------------------------------------------------------

export interface Basis {
  day: Day;
  today: Day;
  isReading: boolean;
  /** Only where the practice checks frequencies there is another day than today. */
  hasDay: boolean;
  onDay: (day: Day | null) => void;
  isLimited: boolean;
  /** Without insurance there is no maximum and no deductible. */
  hasLimits: boolean;
  onLimits: (isLimited: boolean) => void;
}

export function EstimateCard({
  estimate,
  basis,
  notes,
  children,
}: {
  estimate: Estimate | null;
  /** null: it can't be another one. */
  basis: Basis | null;
  /** Under the buttons: why one that one may look for isn't there. */
  notes: readonly string[];
  /** The buttons. */
  children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  return (
    <Card title="Estimate" icon="account">
      {!estimate && <p className={styles.quiet}>There is no treatment plan yet.</p>}
      {estimate && (
        <>
          <dl className={styles.sums}>
            {estimate.lines.map(({ name, hint, amount }) => (
              <div key={name} title={hint}>
                <dt>{name}</dt>
                <dd>{dollars(amount)}</dd>
              </div>
            ))}
            <div className={styles.patient}>
              <dt>Patient</dt>
              <dd>{dollars(estimate.patient)}</dd>
            </div>
          </dl>
          {estimate.trouble && <Bar kind="warning">{estimate.trouble}</Bar>}
          <p className={styles.quiet} role="status">
            {basis?.isReading ? "Reading the amounts" : estimate.basis}
          </p>
        </>
      )}
      {estimate && basis && (basis.hasDay || basis.hasLimits) && (
        <div className={styles.basis}>
          <Button kind="subtle" aria={{ "aria-expanded": isOpen }} onPress={() => setOpen(!isOpen)}>
            Change
          </Button>
          {isOpen && <BasisFields {...basis} />}
        </div>
      )}
      <div className={styles.buttons}>{children}</div>
      {notes.map((note) => (
        <p key={note} className={styles.quiet}>
          {note}
        </p>
      ))}
    </Card>
  );
}

function BasisFields({ day, today, hasDay, onDay, isLimited, hasLimits, onLimits }: Basis) {
  const [typed, setTyped] = useState<Day | null>(day);
  const [given, setGiven] = useState(day);
  if (day !== given) {
    setGiven(day);
    setTyped(day);
  }
  const take = (next: Day | null) => {
    // Nothing typed is today, as is today itself.
    if (next === null) setTyped(today);
    if ((next ?? today) !== day) onDay(next === today ? null : next);
  };
  return (
    <div className={styles.basisFields}>
      {hasDay && <DateField label="Estimates as of" value={typed} onChange={ifRead(setTyped)} onDone={take} />}
      {hasDay && day !== today && <Button onPress={() => onDay(null)}>Today</Button>}
      {hasLimits && <CheckField label="Use Ins Max and Deduct" checked={isLimited} onChange={onLimits} />}
    </div>
  );
}

// ---- Benefits ---------------------------------------------------------------------------------------------------------------------

const says = ({ amount, says: word }: BenefitShown): string =>
  word === "none" ? "None" : word === "met" ? "Met" : `${dollars(amount ?? 0)} left`;

export function BenefitsCard({
  screen,
}: {
  screen: Pick<Screen, "PatNum" | "Summary" | "DiscountPlan" | "DiscountPlanSub">;
}) {
  const cards = benefitCards(screen);
  const [isAll, setAll] = useState(false);
  if (cards.length === 0) return null;
  const hasMore = cards.some((card) => card.more.length > 0);
  return (
    <Card title="Benefits" icon="insurance">
      {cards.map(({ title, main, more }) => (
        <div key={title} className={styles.benefit}>
          {main.map((one) =>
            one.used === null ? (
              <div key={one.name} className={styles.pair}>
                <span className={styles.benefitName}>{`${title}, ${one.name}`}</span>
                <strong>{says(one)}</strong>
              </div>
            ) : (
              <Meter key={one.name} label={`${title}, ${one.name}`} text={says(one)} value={one.used} max={1} />
            ),
          )}
          {isAll && <Facts facts={more.map(({ name, amount }) => ({ name, value: showMoney(amount) }))} />}
        </div>
      ))}
      <div className={styles.buttons}>
        {hasMore && (
          <Button kind="subtle" aria={{ "aria-expanded": isAll }} onPress={() => setAll(!isAll)}>
            {isAll ? "Show less" : "Show all"}
          </Button>
        )}
        <Link to={`/patients/${screen.PatNum}/insurance`}>Insurance remaining</Link>
      </div>
    </Card>
  );
}

// ---- Pre Authorizations -----------------------------------------------------------------------------------------------------------

/** What the letter of a claim's status says of a preauthorization. */
const statuses: Readonly<Record<string, readonly [text: string, kind: "plain" | "accent" | "good"]>> = {
  U: ["Unsent", "plain"],
  H: ["Hold", "plain"],
  W: ["Waiting to send", "accent"],
  I: ["Hold", "plain"],
  P: ["Probably sent", "plain"],
  S: ["Sent", "plain"],
  R: ["Received", "good"],
};

export function PreAuthsCard({
  preAuths,
  marks,
  lists,
  chosen,
  onChoose,
  onPanel,
}: {
  preAuths: readonly PreAuth[];
  marks: ReadonlyMap<number, PredetMark>;
  lists: Lists;
  /** The claim whose procedures are selected. */
  chosen: number | null;
  onChoose: (one: PreAuth) => void;
  onPanel: () => void;
}) {
  const waiting = [...marks.values()].filter(({ kind }) => kind === "onItsWay").length;
  return (
    <Card title="Pre Authorizations">
      {waiting > 0 && <p className={styles.quiet}>{`${waiting} on its way`}</p>}
      {preAuths.length === 0 && waiting === 0 && <p className={styles.quiet}>None</p>}
      {preAuths.length > 0 && (
        <ul className={styles.preAuths}>
          {preAuths.map((one) => {
            const [text, kind] = statuses[one.ClaimStatus] ?? [one.ClaimStatus, "plain"];
            return (
              <li key={one.ClaimNum}>
                <Button kind="subtle" pressed={chosen === one.ClaimNum} onPress={() => onChoose(one)}>
                  {shortDate(one.DateSent) || "No date"}
                </Button>
                <Mark kind={kind}>{text}</Mark>
                <Link to={`/claims/${one.ClaimNum}`}>Open</Link>
                <span className={styles.quiet}>{lists.carrier(one.CarrierNum)}</span>
              </li>
            );
          })}
        </ul>
      )}
      <div className={styles.buttons}>
        <Button onPress={onPanel}>Predeterminations</Button>
      </div>
    </Card>
  );
}

// ---- Note -------------------------------------------------------------------------------------------------------------------------

type Draft = Parameters<ReturnType<typeof usePlanSaves>["saveNote"]>[1];
/**
 * The plan's note, changed in place. It is saved when one leaves the field; `register` gives the page a way to save it before something else
 * is done with the plan.
 */
export function NoteCard({
  plan,
  etag,
  blocked,
  saveNote,
  register,
}: {
  plan: Pick<Plan, "TreatPlanNum" | "Note">;
  etag: string | undefined;
  blocked: Blocked;
  saveNote: ReturnType<typeof usePlanSaves>["saveNote"];
  register: (commit: (() => Promise<boolean>) | null) => void;
}) {
  /** With the version on which it was begun: when somebody else has changed the note since, the save hears of it, though the page shows it already. */
  const [draft, setDraft] = useState<Draft | null>(null);
  const [trouble, setTrouble] = useState<NotDone | NoteConflict | null>(null);
  useUnsaved(draft !== null && draft.text !== draft.before);
  const reason = blocked.needs || blocked.why;
  const box = useRef<HTMLDivElement>(null);
  const isOpen = draft !== null;
  // One goes into the field at once. Leaving it saves.
  useEffect(() => {
    if (isOpen) box.current?.querySelector("textarea")?.focus();
  }, [isOpen]);

  const take = async (begun: Draft) => {
    const done = await saveNote(plan.TreatPlanNum, begun);
    if (done.is === "done" || done.is === "nothing") {
      setDraft(null);
      setTrouble(null);
      register(null);
      return true;
    }
    setTrouble(done);
    return false;
  };
  const change = (next: Draft) => {
    setDraft(next);
    register(() => take(next));
  };
  const leave = (event: FocusEvent<HTMLDivElement>) => {
    // To the buttons of this card, or to another window: one comes back.
    if (event.currentTarget.contains(event.relatedTarget) || !document.hasFocus() || !draft) return;
    if (trouble?.is !== "conflict") void take(draft);
  };
  return (
    <section className={styles.note} aria-label="Note of this plan" onBlur={leave}>
      {draft ? (
        <div className={styles.noteField} ref={box}>
          <NoteField
            kind="TreatPlan"
            label="Note"
            value={draft.text}
            onChange={(text) => change({ ...draft, text })}
            rows={3}
          />
        </div>
      ) : (
        <>
          <strong>Note</strong>
          <p className={styles.noteText}>{plan.Note}</p>
          <Button
            kind="subtle"
            icon="edit"
            iconOnly
            {...(reason ? blocked : {})}
            onPress={() => change({ before: plan.Note, text: plan.Note, etag })}
          >
            Edit Note
          </Button>
        </>
      )}
      {trouble?.is === "conflict" && draft && (
        <Bar
          kind="warning"
          actions={
            <>
              <Button onPress={() => void take({ before: trouble.theirs, text: draft.text, etag: trouble.etag })}>
                Save mine
              </Button>
              <Button
                onPress={() => {
                  setDraft(null);
                  setTrouble(null);
                  register(null);
                }}
              >
                Keep theirs
              </Button>
            </>
          }
        >
          Someone else changed this note meanwhile. It is now: {trouble.theirs || "(empty)"}
        </Bar>
      )}
      {trouble && trouble.is !== "conflict" && <Bar kind="danger">{`${trouble.title}. ${trouble.text}`}</Bar>}
    </section>
  );
}
