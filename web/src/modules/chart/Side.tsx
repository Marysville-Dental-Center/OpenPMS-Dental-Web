// SPDX-License-Identifier: AGPL-3.0-or-later
// The treatment note and Patient Info: beside the teeth in short, and all of it in a panel.
import { useRouter } from "@tanstack/react-router";
import { useMemo } from "react";
import { useSidePanel } from "../../app/panel";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Panel, Section } from "../../ui/Panel";
import styles from "./Chart.module.css";
import { type Fact, type Summary, summaryOf } from "./info";
import { Later } from "./Later";
import { type Live, useNow } from "./live";
import { useRoom } from "./useRoom";

const EditNote = () => (
  <Later icon="edit" iconOnly>
    Edit the treatment note
  </Later>
);

/** The line of what else there is: "Medications 2 · Problems 1". */
const restOf = ({ rest }: Summary) => rest.join(" · ");

const useOpenInfo = (live: Live) => {
  const { open } = useSidePanel();
  return () => void open(<InfoPanel live={live} />, { name: "patient info" });
};

/**
 * What warns somebody is never cut off: it stands there whole, or a red button says how many there are and opens them. `fits`: whether it has
 * room, as `useRoom` has measured it.
 */
function Alerts({ alerts, fits, onOpen }: { alerts: Summary["alerts"]; fits: boolean; onOpen: () => void }) {
  if (!fits)
    return (
      <Button kind="danger" icon="warning" onPress={onOpen}>
        {alerts.length === 1 ? "1 alert" : `${alerts.length} alerts`}
      </Button>
    );
  return alerts.map(({ name, text }) => (
    <p key={`${name} ${text}`} data-alert="">
      {name && <span className={styles.quiet}>{name}</span>}
      <strong className={styles.alert}>{text}</strong>
    </p>
  ));
}

/** Beside the teeth. The treatment note gives way to what warns. */
export function Side({ note, facts, live }: { note: string; facts: readonly Fact[] | null; live: Live }) {
  const summary = useMemo(() => summaryOf(facts ?? []), [facts]);
  const openInfo = useOpenInfo(live);
  const isAny = summary.alerts.length > 0;
  /** The note in four lines, or in one. */
  const ofNote = useRoom(1, note);
  /** 1: without what only counts. 2: the alerts as a number. */
  const { step, box } = useRoom(isAny ? 2 : 0, JSON.stringify(summary));
  return (
    <div className={styles.side}>
      <Card title="Treatment Note" actions={<EditNote />}>
        <div ref={ofNote.box} className={styles.noteBox}>
          <p className={ofNote.step === 0 ? styles.noteShort : styles.noteLine}>
            {note || <span className={styles.quiet}>None</span>}
          </p>
        </div>
      </Card>
      {facts && (
        <Card title="Patient Info" actions={<Button onPress={openInfo}>Show all</Button>}>
          <div ref={box} className={styles.summary}>
            {isAny && <Alerts alerts={summary.alerts} fits={step < 2} onOpen={openInfo} />}
            {step !== 1 && summary.rest.length > 0 && <p className={styles.quiet}>{restOf(summary)}</p>}
            {!isAny && summary.rest.length === 0 && <p className={styles.quiet}>Nothing special.</p>}
          </div>
        </Card>
      )}
    </div>
  );
}

/** In the head of the page, where the cards beside the teeth have no room: what warns, in as many lines as it takes, and two buttons. */
export function SideLine({
  note,
  facts,
  live,
  isAlone,
}: {
  note: string;
  facts: readonly Fact[] | null;
  live: Live;
  /** The list has the whole page, and the cards are away at any width. */
  isAlone: boolean;
}) {
  const { alerts } = useMemo(() => summaryOf(facts ?? []), [facts]);
  const openInfo = useOpenInfo(live);
  /** 0: beside the title. 1: below it, over the whole width. 2: as a number. */
  const { step, box } = useRoom(2, JSON.stringify(alerts));
  return (
    <section
      className={`${styles.sideLine} ${isAlone ? styles.alone : ""}`}
      aria-label="Treatment Note and Patient Info"
    >
      <div ref={box} className={`${styles.alerts} ${step === 1 ? styles.below : ""}`}>
        {alerts.length > 0 && <Alerts alerts={alerts} fits={step < 2} onOpen={openInfo} />}
      </div>
      {note && <Button onPress={openInfo}>Treatment Note</Button>}
      {facts && <Button onPress={openInfo}>Patient Info</Button>}
    </section>
  );
}

/** All fields that the practice has chosen, as in the Windows app. */
export function InfoPanel({ live }: { live: Live }) {
  const { close } = useSidePanel();
  const { facts, treatment, PatNum } = useNow(live);
  const router = useRouter();
  return (
    <Panel
      title="Patient Info"
      onClose={close}
      buttons={facts && <Button onPress={() => router.history.push(`/patients/${PatNum}/medical`)}>Medical</Button>}
    >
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
