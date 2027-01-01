// SPDX-License-Identifier: AGPL-3.0-or-later
// Insurance in short: each coverage and what is left of its year. What is pending and a discount plan stand here as well.
import { useMemo } from "react";
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { Link } from "../../app/Link";
import { addressFor, isBuilt } from "../../app/places";
import { troubleOf } from "../../app/problems";
import { Button } from "../../ui/Button";
import { Card, Facts } from "../../ui/Card";
import { useToday } from "../../ui/dates";
import { Mark, type MarkKind, Meter } from "../../ui/Mark";
import { Loading, Nothing } from "../../ui/States";
import { Actions } from "./Actions";
import type { CardActions } from "./card-actions";
import { coverageCards, discountCard, type PlanCard, pendingCards } from "./coverage";
import styles from "./Family.module.css";
import { later } from "./later";
import type { Lists } from "./lists";
import { Value } from "./Value";

const kinds: Readonly<Record<string, MarkKind>> = { Pending: "attention", Ended: "danger" };

const Plan = ({ plan: { title, about, marks, left, rows } }: { plan: PlanCard }) => (
  <li className={styles.plan}>
    <p className={styles.name}>
      <strong>{title}</strong>
      {about && <span className={styles.quiet}>{about}</span>}
      <span className={styles.marks}>
        {marks.map((mark) => (
          <Mark key={mark} kind={kinds[mark] ?? "accent"}>
            {mark}
          </Mark>
        ))}
      </span>
    </p>
    {left && <Meter label="Annual maximum" text={left.text} value={left.share} max={1} />}
    <Facts
      facts={rows.map(({ label, value, isAlert }) => ({
        name: label,
        value: value && <Value value={value} look={{ isAlert: isAlert ?? false }} />,
      }))}
    />
  </li>
);

export function Insurance({
  answer,
  lists,
  actions,
}: {
  answer: Schemas["FamilyModule"];
  lists: Lists;
  actions: CardActions;
}) {
  const { PatNum } = answer;
  const today = useToday();
  const summary = useApi(
    "getPatientInsuranceSummary",
    { Query: { PatNum } },
    { old: { as: "getFamilyModule" }, shown: { PatNums: answer.Covers } },
  );
  const items = summary.data?.data.Items;
  const beside = useMemo(
    () => [...pendingCards(answer), ...discountCard(answer, lists, today)],
    [answer, lists, today],
  );
  const plans = [...beside, ...coverageCards(items ?? [])];
  const hasLost = answer.InvalidPatPlans?.some((one) => one.PatNum === PatNum);
  const page = isBuilt("patient-insurance") ? addressFor("patient-insurance", "", PatNum) : null;
  return (
    <Card title="Insurance" icon="insurance" actions={<Actions of={actions} more="More for insurance" />}>
      {hasLost && <p>An insurance of this patient doesn't show: its plan or its subscriber is gone.</p>}
      {plans.length > 0 && (
        <ul className={styles.plans}>
          {plans.map((plan) => (
            <Plan key={plan.key} plan={plan} />
          ))}
        </ul>
      )}
      {summary.isPending && <Loading>Loading...</Loading>}
      {summary.isError && (
        <Nothing
          action={
            <Button kind="subtle" onPress={() => void summary.refetch()}>
              Retry
            </Button>
          }
        >
          {`The coverage cannot be shown now. ${troubleOf(summary.error).title}.`}
        </Nothing>
      )}
      {items && plans.length === 0 && <Nothing>No insurance.</Nothing>}
      <p className={page ? "" : styles.more}>
        {page ? (
          <Link to={page} className={styles.all}>
            All of insurance
          </Link>
        ) : (
          <Button kind="subtle" {...later}>
            All of insurance
          </Button>
        )}
      </p>
    </Card>
  );
}
