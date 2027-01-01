// SPDX-License-Identifier: AGPL-3.0-or-later
// The treatment note and Patient Info.
import { useMemo, useState } from "react";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import type { Day } from "../../ui/dates";
import styles from "./Chart.module.css";
import { type Fact, factsOf } from "./info";
import { Later } from "./Later";
import type { Lists } from "./lists";
import type { Chart } from "./rows";

export const TreatmentNote = ({ chart }: { chart: Chart }) => (
  <Card
    title="Treatment Note"
    actions={
      <Later icon="edit" iconOnly>
        Edit the treatment note
      </Later>
    }
  >
    <p className={styles.text}>{chart.PatientNote?.Treatment || <span className={styles.quiet}>None</span>}</p>
  </Card>
);

/** So many lines show until somebody asks for all: what one must not overlook first. */
const few = 6;

/** The fields that the practice has chosen, what one must not overlook in red. */
export function PatientInfo({ chart, lists, today }: { chart: Chart; lists: Lists; today: Day }) {
  const [isAll, setAll] = useState(false);
  const facts = useMemo(() => factsOf(chart, lists, today), [chart, lists, today]);
  const isAlerting = (fact: Fact) => Boolean(fact.isAlert || fact.isAlertName);
  const short = [...facts.filter(isAlerting), ...facts.filter((fact) => !isAlerting(fact) && fact.value)].slice(0, few);
  const shown = isAll ? facts : short;
  return (
    <Card
      title="Patient Info"
      actions={
        facts.length > short.length && (
          <Button onPress={() => setAll(!isAll)}>{isAll ? "Show less" : "Show all"}</Button>
        )
      }
    >
      <dl className={styles.facts}>
        {shown.map(({ key, name, value, isAlert, isAlertName, isBold }) => (
          <div key={key}>
            <dt className={isAlertName ? styles.alert : isBold ? styles.dark : undefined}>{name}</dt>
            <dd className={isAlert ? styles.alert : undefined}>{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
