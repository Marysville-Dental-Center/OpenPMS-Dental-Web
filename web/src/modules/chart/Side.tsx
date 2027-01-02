// SPDX-License-Identifier: AGPL-3.0-or-later
// The treatment note and Patient Info: beside the teeth in short, and all of it in a panel.
import { useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { FromForms } from "../../app/FromForms";
import { countOf, countWords, type FormWaits, isAny, kinds } from "../../app/healthWaiting";
import { Inside } from "../../app/Inside";
import { useTell } from "../../app/notice";
import { useAlerts } from "../../app/PatientAlerts";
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

/** Problems and medications that wait on a form, by count: the allergies stand in the patient's header, and all of it by name in the panel. */
const besideAllergies = ({ of: { Problems, Medications } }: FormWaits) =>
  countWords({ Allergies: 0, Problems: countOf(Problems), Medications: countOf(Medications) });
/** Something waits, or it isn't known whether it does. */
const mayWait = ({ is, of }: FormWaits) => is !== "none" && (is !== "read" || kinds.some((kind) => isAny(of[kind])));

/** Beside the teeth. What warns stands above it, in the patient's header. */
export function Side({ note, facts, live }: { note: string; facts: readonly Fact[] | null; live: Live }) {
  const summary = useMemo(() => summaryOf(facts ?? []), [facts]);
  const openInfo = useOpenInfo(live);
  const { waits } = useAlerts(useNow(live).PatNum);
  const waiting = besideAllergies(waits);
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
          <div className={styles.summary}>
            {waiting && <p className={styles.alert}>{waiting}</p>}
            {summary.rest.length > 0 && <p className={styles.quiet}>{restOf(summary)}</p>}
            {!summary.isWarning && summary.rest.length === 0 && !mayWait(waits) && (
              <p className={styles.quiet}>Nothing special.</p>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}

/** In the head of the page, where the cards beside the teeth have no room: their two buttons. */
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
  const openInfo = useOpenInfo(live);
  const editNote = useTreatmentNote(live);
  const { Problems, Medications } = useAlerts(useNow(live).PatNum).waits.of;
  const count = countOf(Problems) + countOf(Medications);
  return (
    <section
      className={`${styles.sideLine} ${isAlone ? styles.alone : ""}`}
      aria-label="Treatment Note and Patient Info"
    >
      <span className={styles.space} />
      <Button onPress={editNote}>Treatment Note</Button>
      {facts && <Button onPress={openInfo}>{count > 0 ? `Patient Info, ${count} from a form` : "Patient Info"}</Button>}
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
  const { open, close } = useSidePanel();
  const { facts, treatment, PatNum } = useNow(live);
  const router = useRouter();
  const openPanel = useOpenPanel();
  const { missing, may } = useRights();
  const shown = useBirthdate(PatNum);
  const { waits } = useAlerts(PatNum);
  const leads = {
    medical: { onPress: () => router.history.push(`/patients/${PatNum}/medical`) },
    family: { onPress: () => router.history.push(`/patients/${PatNum}/family`) },
    referrals: { onPress: () => void openPanel("referrals-patient", { PatNum }, { comesBack: true }) },
    payors: {
      onPress: () =>
        void open((done) => <Inside id="payor-types" PatNum={PatNum} onClose={done} />, {
          name: `payor types of ${PatNum}`,
          comesBack: true,
        }),
    },
    patient: {
      onPress: () => void openPanel("patient-edit", { PatNum }, { comesBack: true }),
      ...missing("PatientEdit"),
    },
  };
  /** "none" is what the chart says, and a form may say otherwise. */
  const inChart = ({ field, value }: Fact) =>
    value === "none" && mayWait(waits) && kinds.some((kind) => kind === field) ? "none in the chart" : value;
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
        <>
          <FromForms of={waits} />
          <dl className={styles.facts}>
            {facts.map((fact) => {
              const { key, name, value, isAlert, isAlertName, isBold, isMasked, ground } = fact;
              return (
                <div key={key} style={ground ? { borderLeftColor: ground } : undefined}>
                  <dt className={isAlertName ? styles.alert : isBold ? styles.dark : undefined}>
                    {leading(fact, name)}
                  </dt>
                  <dd className={isAlert ? styles.alert : undefined}>
                    {isMasked && shown.day ? shortDate(shown.day) : name ? inChart(fact) : leading(fact, value)}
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
        </>
      )}
    </Panel>
  );
}
