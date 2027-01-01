// SPDX-License-Identifier: AGPL-3.0-or-later
// A patient's insurance: each plan with its benefits, what is left of them, what was done when, and what waits to be taken over.
import { useRouter } from "@tanstack/react-router";
import { useMemo } from "react";
import type { PageProps } from "../../../app/built";
import { Link } from "../../../app/Link";
import { elsewhere } from "../../../app/otherProgram";
import { addressFor } from "../../../app/places";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { useToday } from "../../../ui/dates";
import { Loading, Nothing } from "../../../ui/States";
import { Actions } from "../Actions";
import { cardActions } from "../card-actions";
import { discountCard, pendingCards } from "../coverage";
import { CoverageCard, DiscountCard, HistoryCard, PendingCard, RemainingCard, VerifiedCard } from "../insurance/Cards";
import { coveragesOf } from "../insurance/coverages";
import { faultSentence } from "../insurance/FamilyPanel";
import styles from "../insurance/Insurance.module.css";
import { useSummary } from "../insurance/RemainingPanel";
import { useInsurance } from "../insurance/useInsurance";
import { NoPatient, OnePatient, type ShownPatient, Stale } from "../OnePatient";

const title = "Insurance";

export default function PatientInsurancePage({ number }: PageProps) {
  if (number)
    return (
      <OnePatient key={number} PatNum={number} title={title}>
        {(given) => <Shown {...given} />}
      </OnePatient>
    );
  return (
    <NoPatient page={title} title="No patient is selected">
      Select a patient to see the insurance.
    </NoPatient>
  );
}

function Shown({ answer, lists, trouble, onScreen }: ShownPatient) {
  const { PatNum } = answer;
  const today = useToday();
  const { missing } = useRights();
  const { insurance } = useMemo(
    () => cardActions(answer, { missing, isElsewhere: lists.isElsewhere, isFamilyElsewhere: lists.isFamilyElsewhere }),
    [answer, missing, lists],
  );
  const summary = useSummary(answer);
  const items = summary.data?.data.Items;
  const coverages = useMemo(() => coveragesOf(answer, items, lists, today), [answer, items, lists, today]);
  const pending = useMemo(() => pendingCards(answer), [answer]);
  const [discount] = useMemo(() => discountCard(answer, lists, today), [answer, lists, today]);
  const { doing, ...actions } = useInsurance({ answer, onScreen });
  const family = addressFor("family", "", PatNum);
  const eligibility = addressFor("eligibility", "", PatNum);
  const router = useRouter();

  const off = lists.isFamilyElsewhere ? { why: elsewhere } : undefined;
  const isWhole = coverages.length > 1;
  const only = isWhole ? undefined : coverages[0];
  const hasLost = answer.InvalidPatPlans?.some((one) => one.PatNum === PatNum);
  const retry = (
    <Button kind="subtle" onPress={() => void summary.refetch()}>
      Retry
    </Button>
  );
  const notYet = summary.isError ? (
    <Nothing action={retry}>{`The amounts cannot be shown now. ${faultSentence(summary.error)}`}</Nothing>
  ) : summary.isPending ? (
    <Loading />
  ) : undefined;
  const cards = coverages.map((one) => (
    <CoverageCard key={one.PatPlanNum} coverage={one} doing={actions} {...{ isWhole, off }} hasAmounts={!notYet} />
  ));
  const beside = (
    <>
      {pending.length > 0 && <PendingCard {...{ pending, off }} onOpen={actions.review} />}
      {coverages.length > 0 && <VerifiedCard {...{ PatNum, coverages, off }} />}
    </>
  );
  return (
    <div className={`${styles.whole} ${styles.stack}`}>
      <div>
        <PageHead
          title={title}
          actions={
            <Actions of={insurance} more="More for insurance" doing={doing}>
              {isWhole && <Button onPress={actions.remaining}>Insurance remaining</Button>}
              {coverages.length > 0 && eligibility && (
                <Button onPress={() => router.history.push(eligibility)}>Request benefits</Button>
              )}
            </Actions>
          }
        >
          {family && <Link to={family}>Family</Link>}
        </PageHead>
        {trouble && <Stale trouble={trouble} />}
        {hasLost && (
          <Bar kind="warning">An insurance of this patient doesn't show: its plan or its subscriber is gone.</Bar>
        )}
        {isWhole && summary.isError && (
          <Bar kind="warning" actions={retry}>{`The amounts cannot be shown now. ${faultSentence(summary.error)}`}</Bar>
        )}
      </div>
      {discount && (
        <DiscountCard
          plan={discount}
          onEdit={doing["Discount Plan"] ?? (() => {})}
          onDrop={doing["Drop Discount Plan"] ?? (() => {})}
          off={off}
        />
      )}
      {coverages.length === 0 && !discount && pending.length === 0 && (
        <Card title="Insurance" icon="insurance">
          <Nothing>No insurance.</Nothing>
        </Card>
      )}
      {isWhole ? (
        <>
          <div className={`${styles.page} ${styles.hasMany}`}>{cards}</div>
          <div className={`${styles.page} ${styles.hasMany}`}>{beside}</div>
        </>
      ) : only ? (
        <div className={`${styles.page} ${styles.hasSide}`}>
          {cards}
          <div className={styles.stack}>
            <RemainingCard coverage={only} onOpen={actions.remaining}>
              {notYet}
            </RemainingCard>
            <HistoryCard coverage={only} off={off} onOpen={() => actions.history(only)} />
            {beside}
          </div>
        </div>
      ) : (
        beside
      )}
    </div>
  );
}
