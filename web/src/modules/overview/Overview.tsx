// SPDX-License-Identifier: AGPL-3.0-or-later
// Where a patient opens (docs/pages/overview.md): the next visit, the balance, the insurance, what happened last, what is to do, the family.

import { useRouter } from "@tanstack/react-router";
import type { PageProps } from "../../app/built";
import { Link } from "../../app/Link";
import { useOnlyShown } from "../../app/otherProgram";
import { useOpenPanel } from "../../app/panels";
import { lettersOf } from "../../app/patient";
import { useRights } from "../../app/rights";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { useToday } from "../../ui/dates";
import { Face, Mark, Meter } from "../../ui/Mark";
import { Empty, Nothing } from "../../ui/States";
import { ActivityCard } from "./ActivityCard";
import styles from "./Overview.module.css";
import { type Overview as Cards, useOverview } from "./reading";
import { Missing, Said } from "./Said";
import { ToDoCard } from "./ToDoCard";
import { pageOf, useOpens } from "./useOpens";

export function Overview({ number }: PageProps) {
  // Nothing of one patient is left for the next.
  if (number && Number.isSafeInteger(number)) return <OfPatient key={number} PatNum={number} />;
  return (
    <>
      <Name />
      <Empty title="No patient is selected">
        <p>Choose one with Select Patient, above.</p>
      </Empty>
    </>
  );
}

/** For those who hear the page. Everybody else sees it at the tab. */
const Name = () => <h1 className="only-read">Overview</h1>;

function OfPatient({ PatNum }: { PatNum: number }) {
  const today = useToday();
  const cards = useOverview(PatNum);
  if (cards.refusal)
    return (
      <>
        <Name />
        <Empty title={cards.refusal.title}>
          <p>{cards.refusal.text}</p>
        </Empty>
      </>
    );
  return (
    <div className={styles.page}>
      <Name />
      <div className={styles.cards}>
        <NextVisit {...cards} PatNum={PatNum} />
        <Balance card={cards.balance} PatNum={PatNum} isWide={!cards.insurance} />
        {cards.insurance && <Insurance card={cards.insurance} PatNum={PatNum} />}
        <div className={styles.wide}>
          <ActivityCard card={cards.activity} PatNum={PatNum} today={today} />
        </div>
        <div className={styles.beside}>
          <ToDoCard forms={cards.forms} tasks={cards.tasks} PatNum={PatNum} />
          <Family card={cards.family} balance={cards.balance} PatNum={PatNum} />
        </div>
      </div>
    </div>
  );
}

// ---- Next visit --------------------------------------------------------------------------------------------------------------------

function NextVisit({ visit, status, lab, PatNum }: Pick<Cards, "visit" | "status" | "lab"> & { PatNum: number }) {
  const open = useOpens();
  const { history } = useRouter();
  const all = pageOf("patient-appointments", PatNum);
  return (
    <Card title="Next visit" icon="appointments" actions={<Link to={all}>All visits</Link>}>
      <Said card={visit}>
        {({ next, unscheduled, planned, recall, isRecallPast, isRestricted }) => {
          const waiting = [unscheduled && `${unscheduled} unscheduled`, planned && `${planned} planned`].filter(
            Boolean,
          );
          const cases = lab.is === "There" ? lab.facts : [];
          const word = status.is === "There" ? status.facts : null;
          return (
            <>
              {next ? (
                <div>
                  <button
                    type="button"
                    className={`${styles.opens} ${styles.large}`}
                    onClick={() => open({ what: "appointment", number: next.AptNum })}
                  >
                    {next.when}
                  </button>
                  <p className={styles.quiet}>{next.about}</p>
                </div>
              ) : (
                <div>
                  <p className={styles.quiet}>No visit is scheduled.</p>
                  {waiting.length > 0 && <p>{`Waiting for a time: ${waiting.join(", ")}`}</p>}
                </div>
              )}
              {(word || cases.length > 0 || isRestricted) && (
                <div className={styles.marks}>
                  {word && <Mark kind={word.isWaiting ? "attention" : "accent"}>{word.text}</Mark>}
                  {cases.map(({ LabCaseNum, text, isHere }) => (
                    <Mark key={LabCaseNum} kind={isHere ? "good" : "attention"}>
                      {text}
                    </Mark>
                  ))}
                  {isRestricted && <Mark kind="danger">No scheduling</Mark>}
                </div>
              )}
              {recall &&
                (isRecallPast ? (
                  <div className={styles.marks}>
                    <Mark kind="danger">{recall}</Mark>
                  </div>
                ) : (
                  <p className={styles.small}>{recall}</p>
                ))}
              {next && status.is !== "There" && <Missing what="Status" card={status} />}
              {next && lab.is !== "There" && <Missing what="Lab cases" card={lab} />}
              {!next && !isRestricted && (
                <div className={styles.buttons}>
                  <Button onPress={() => history.push(all)}>Schedule a visit</Button>
                </div>
              )}
            </>
          );
        }}
      </Said>
    </Card>
  );
}

// ---- Money -------------------------------------------------------------------------------------------------------------------------

function Balance({ card, PatNum, isWide }: { card: Cards["balance"]; PatNum: number; isWide: boolean }) {
  const openPanel = useOpenPanel();
  const { missing } = useRights();
  return (
    <div className={isWide ? styles.wide : styles.one}>
      <Card title="Balance" icon="account">
        <Said card={card}>
          {({ balance, patientPart, insurancePending, addsUp }) => (
            <>
              <div>
                <p className={styles.large}>{balance}</p>
                <p className={styles.quiet}>
                  {[`Patient part ${patientPart}`, insurancePending && `insurance pending ${insurancePending}`]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {!addsUp && (
                  <p className={styles.small}>
                    {"These don't add up to the balance. How it comes about is in "}
                    <Link to={pageOf("account", PatNum)}>Account</Link>.
                  </p>
                )}
              </div>
              <div className={styles.buttons}>
                <Button {...missing("PaymentCreate")} onPress={() => void openPanel("payment", { PatNum })}>
                  Take payment
                </Button>
                <Button onPress={() => void openPanel("statement", { PatNum })}>Statement</Button>
              </div>
            </>
          )}
        </Said>
      </Card>
    </div>
  );
}

function Insurance({ card, PatNum }: { card: NonNullable<Cards["insurance"]>; PatNum: number }) {
  const openPanel = useOpenPanel();
  const onlyShown = useOnlyShown();
  return (
    <Card title="Insurance" icon="insurance">
      <Said card={card}>
        {({ coverages, discountPlan }) => (
          <>
            {coverages.map(({ PatPlanNum, order, name, state, maximum, deductible }) => (
              <div key={PatPlanNum} className={styles.coverage}>
                <p className={styles.name}>
                  <strong>{name || order}</strong>
                  {coverages.length > 1 && <span className={styles.small}>{order}</span>}
                  {state && <Mark kind="attention">{state}</Mark>}
                </p>
                {maximum && (
                  <Meter
                    label="Annual maximum"
                    text={`${maximum.left} of ${maximum.of} left`}
                    value={maximum.used}
                    max={1}
                  />
                )}
                {deductible && (
                  <dl>
                    <dt>Deductible</dt>
                    <dd>{deductible}</dd>
                  </dl>
                )}
              </div>
            ))}
            {discountPlan && (
              <p className={styles.name}>
                <span className={styles.quiet}>Discount plan</span>
                <strong>{discountPlan.name}</strong>
                {discountPlan.state && <Mark kind="attention">{discountPlan.state}</Mark>}
              </p>
            )}
            {coverages.length === 0 && !discountPlan && (
              <Nothing
                action={
                  <Button onPress={() => void openPanel("patient-insurance", { PatNum })} {...onlyShown}>
                    Add insurance
                  </Button>
                }
              >
                No insurance is entered.
              </Nothing>
            )}
          </>
        )}
      </Said>
    </Card>
  );
}

// ---- Family ------------------------------------------------------------------------------------------------------------------------

function Family({ card, balance, PatNum }: Pick<Cards, "balance"> & { card: Cards["family"]; PatNum: number }) {
  const { history } = useRouter();
  const together = balance.is === "There" ? balance.facts.family : "";
  return (
    <Card
      title="Family"
      icon="family"
      actions={together && <Link to={pageOf("account", PatNum)}>{`${together} together`}</Link>}
    >
      <Said card={card}>
        {(members) =>
          members.length === 0 ? (
            <Nothing action={<Button onPress={() => history.push(pageOf("family", PatNum))}>Add family member</Button>}>
              Nobody else in this family.
            </Nothing>
          ) : (
            <ul className={styles.family}>
              {members.map(({ PatNum: number, name, about }) => (
                <li key={number}>
                  <Face letters={lettersOf(name)} size="small" />
                  <Link to={pageOf("overview", number)}>{name}</Link>
                  <span className={styles.small}>{about}</span>
                </li>
              ))}
            </ul>
          )
        }
      </Said>
    </Card>
  );
}
