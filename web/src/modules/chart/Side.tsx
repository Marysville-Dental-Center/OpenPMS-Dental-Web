// SPDX-License-Identifier: AGPL-3.0-or-later
// The treatment note and Patient Info: beside the teeth in short, and all of it in a panel.
import { useMemo } from "react";
import { useSidePanel } from "../../app/panel";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Panel, Section } from "../../ui/Panel";
import styles from "./Chart.module.css";
import { type Fact, type Summary, summaryOf } from "./info";
import { Later } from "./Later";
import { type Live, useNow } from "./live";

const EditNote = () => (
  <Later icon="edit" iconOnly>
    Edit the treatment note
  </Later>
);

/** The line of what else there is: "Medications 2 · Problems 1". */
const restOf = ({ rest }: Summary) => rest.join(" · ");

function ShowAll({ live }: { live: Live }) {
  const { open } = useSidePanel();
  return <Button onPress={() => void open(<InfoPanel live={live} />, { name: "patient info" })}>Show all</Button>;
}

export const TreatmentNote = ({ note }: { note: string }) => (
  <Card title="Treatment Note" actions={<EditNote />}>
    <p className={styles.noteShort}>{note || <span className={styles.quiet}>None</span>}</p>
  </Card>
);

/** What one must not overlook in red, then what else there is. */
export function PatientInfo({ facts, live }: { facts: readonly Fact[]; live: Live }) {
  const summary = useMemo(() => summaryOf(facts), [facts]);
  return (
    <Card title="Patient Info" actions={<ShowAll live={live} />}>
      <div className={styles.summary}>
        {summary.alerts.map(({ name, text }) => (
          <p key={`${name} ${text}`}>
            {name && <span className={styles.quiet}>{name}</span>}
            <strong className={styles.alert}>{text}</strong>
          </p>
        ))}
        {summary.rest.length > 0 && <p className={styles.quiet}>{restOf(summary)}</p>}
        {summary.alerts.length + summary.rest.length === 0 && <p className={styles.quiet}>Nothing special.</p>}
      </div>
    </Card>
  );
}

/** Both in one line, where there is no room beside the teeth. */
export function SideLine({ note, facts, live }: { note: string; facts: readonly Fact[] | null; live: Live }) {
  const summary = useMemo(() => summaryOf(facts ?? []), [facts]);
  return (
    <section className={styles.sideLine} aria-label="Treatment Note and Patient Info">
      <strong>Treatment Note</strong>
      <span className={styles.cut}>{note || "None"}</span>
      {facts && (
        <>
          <strong>Patient Info</strong>
          <span className={`${styles.cut} ${styles.more}`}>
            <span className={styles.alert}>{summary.alerts.map(({ text }) => text).join(" · ")}</span> {restOf(summary)}
          </span>
        </>
      )}
      <ShowAll live={live} />
    </section>
  );
}

/** All fields that the practice has chosen, as in the Windows app. */
export function InfoPanel({ live }: { live: Live }) {
  const { close } = useSidePanel();
  const { facts, treatment } = useNow(live);
  return (
    <Panel title="Patient Info" onClose={close}>
      <Section title="Treatment Note" actions={<EditNote />}>
        <p className={styles.text}>{treatment || "None"}</p>
      </Section>
      {facts && (
        <dl className={styles.facts}>
          {facts.map(({ key, name, value, isAlert, isAlertName, isBold }) => (
            <div key={key}>
              <dt className={isAlertName ? styles.alert : isBold ? styles.dark : undefined}>{name}</dt>
              <dd className={isAlert ? styles.alert : undefined}>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </Panel>
  );
}
