// SPDX-License-Identifier: AGPL-3.0-or-later
// The treatment note and Patient Info: beside the teeth in short, and all of it in a panel.
import { useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { useOpenPanel } from "../../app/panels";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { type Day, shortDate } from "../../ui/dates";
import { Panel, Section } from "../../ui/Panel";
import styles from "./Chart.module.css";
import { type Fact, placeOfField, type Summary, summaryOf } from "./info";
import { type Live, useNow } from "./live";
import { useTreatmentNote } from "./note/TreatmentNotePanel";
import { useRoom } from "./useRoom";
import { WholeText } from "./WholeText";

const EditNote = ({ live }: { live: Live }) => (
  <Button kind="subtle" icon="edit" iconOnly onPress={useTreatmentNote(live)}>
    Edit the treatment note
  </Button>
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
  /** 1: without what only counts. 2: the alerts as a number. */
  const { step, box } = useRoom(isAny ? 2 : 0, JSON.stringify(summary));
  return (
    <div className={styles.side}>
      <Card title="Treatment Note" actions={<EditNote live={live} />}>
        {note ? (
          <WholeText text={note} title="Treatment Note" button="Read the treatment note" onOpen={openInfo} />
        ) : (
          <p className={styles.quiet}>None</p>
        )}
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
  facts,
  live,
  isAlone,
}: {
  facts: readonly Fact[] | null;
  live: Live;
  /** The list has the whole page, and the cards are away at any width. */
  isAlone: boolean;
}) {
  const { alerts } = useMemo(() => summaryOf(facts ?? []), [facts]);
  const openInfo = useOpenInfo(live);
  const editNote = useTreatmentNote(live);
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
      <Button onPress={editNote}>Treatment Note</Button>
      {facts && <Button onPress={openInfo}>Patient Info</Button>}
    </section>
  );
}

/** The birth date where it is masked. It is shown on request, which the audit trail says, and only as long as the panel is there. */
function useBirthdate(PatNum: number) {
  const tell = useTell();
  const { save, isSaving } = useSave("showPatientField", { isAside: true });
  const [day, setDay] = useState<Day | null>(null);
  const view = async () => {
    const shown = await save({ Path: { PatNum }, Body: { Field: "Birthdate", Place: "ChartModule" } });
    if (shown.ok) return setDay(shown.data.Birthdate ?? null);
    const { title, text } = troubleOf(shown.error);
    tell({ kind: "danger", text: [title, text].filter(Boolean).join(". ") });
  };
  return { day, view: () => void view(), hide: () => setDay(null), isSaving };
}

/** All fields that the practice has chosen, as in the Windows app: each leads to where it is changed. */
export function InfoPanel({ live }: { live: Live }) {
  const { close } = useSidePanel();
  const { facts, treatment, PatNum } = useNow(live);
  const router = useRouter();
  const openPanel = useOpenPanel();
  const { missing, may } = useRights();
  const shown = useBirthdate(PatNum);
  const leads = {
    medical: { onPress: () => router.history.push(`/patients/${PatNum}/medical`) },
    family: { onPress: () => router.history.push(`/patients/${PatNum}/family`) },
    referrals: { onPress: () => void openPanel("referrals-patient", { PatNum }, { comesBack: true }) },
    patient: {
      onPress: () => void openPanel("patient-edit", { PatNum }, { comesBack: true }),
      ...missing("PatientEdit"),
    },
  };
  /** The first line of a field leads to where it is changed. */
  const leading = (fact: Fact, text: string) => {
    const place = placeOfField(fact.field);
    return place && text && fact.key.endsWith(" 0") ? (
      <Button kind="link" {...leads[place]}>
        {text}
      </Button>
    ) : (
      text
    );
  };
  return (
    <Panel
      title="Patient Info"
      onClose={close}
      buttons={facts && <Button onPress={() => router.history.push(`/patients/${PatNum}/medical`)}>Medical</Button>}
    >
      <Section title="Treatment Note" actions={<EditNote live={live} />}>
        <p className={styles.text}>{treatment || "None"}</p>
      </Section>
      {facts && (
        <dl className={styles.facts}>
          {facts.map((fact) => {
            const { key, name, value, isAlert, isAlertName, isBold, isMasked, ground } = fact;
            return (
              <div key={key} style={ground ? { borderLeftColor: ground } : undefined}>
                <dt className={isAlertName ? styles.alert : isBold ? styles.dark : undefined}>{leading(fact, name)}</dt>
                <dd className={isAlert ? styles.alert : undefined}>
                  {isMasked && shown.day ? shortDate(shown.day) : name ? value : leading(fact, value)}
                  {isMasked && may("PatientDOBView") && (
                    <Button kind="link" busy={shown.isSaving} onPress={shown.day ? shown.hide : shown.view}>
                      {shown.day ? "Hide" : "View DOB"}
                    </Button>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </Panel>
  );
}
