// SPDX-License-Identifier: AGPL-3.0-or-later
// Where each measure is entered, and the explanations that a practice records for an audit (FormEHR). Whether one is met isn't worked out here.
import type { ReactNode } from "react";
import { useNow, useTimeAt } from "../../app/clock";
import { useApi } from "../../app/data";
import { Link } from "../../app/Link";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { useOpenPanel } from "../../app/panels";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { useToday } from "../../ui/dates";
import { Fields, NoteField } from "../../ui/Field";
import styles from "./Ehr.module.css";
import { type EventType, eventsOf, type MeasureEvent, type Part, spaced } from "./ehr";
import { useWhen, WhenField } from "./fields";
import { NotYet, RecordPanel } from "./RecordPanel";

/** What is asked of the practice, and not of a patient. */
const questions = {
  DrugDrugInteractChecking: "Explain how you have enabled Drug-Drug Interaction Checking",
  DrugFormularyChecking: "Explain how you have enabled Drug Formulary Checks",
  ProtectElectHealthInfo: "Have you performed your security risk analysis?  Explain.",
  ImmunizationRegistries: "Check with your state agency for guidance and recommendations.  Usually excluded.  Explain.",
  SyndromicSurveillance: "Check with your state agency for guidance and recommendations.  Usually excluded.  Explain.",
} as const satisfies Partial<Record<EventType, string>>;
type Asked = keyof typeof questions;

export function Measures({ PatNum }: { PatNum: number }) {
  const openPanel = useOpenPanel();
  const { open, close } = useSidePanel();
  const way = (to: string, text: string): ReactNode => <Link to={to}>{text}</Link>;
  const own = `/patients/${PatNum}`;
  const { missing } = useRights();
  const today = useToday();
  const tell = useTell();
  const attach = useSave("createRefAttach");
  /** A patient who comes from another doctor has medications to reconcile: FormEHR asks who it was before it. */
  const refer = async ({ ReferralNum, IsDoctor }: { ReferralNum: number; IsDoctor: boolean }) => {
    const Body = { PatNum, ReferralNum, RefType: "RefFrom", RefDate: today, IsTransitionOfCare: IsDoctor } as const;
    const added = await attach.save({ Body });
    if (added.ok) tell({ kind: "done", text: "The referring doctor is added to the patient's referrals." });
    else tell({ kind: "danger", text: troubleOf(added.error).title });
  };
  const medical = (text: string) => way(`${own}/medical`, text);
  const part = (id: Part, text: string) => way(`${own}/ehr?part=${id}`, text);
  const rows: readonly { name: string; where: ReactNode }[] = [
    { name: "ProblemList", where: medical("Enter problems") },
    { name: "MedicationList", where: medical("Enter medications") },
    { name: "AllergyList", where: medical("Enter allergies") },
    { name: "VitalSigns", where: medical("Enter vital signs") },
    { name: "Smoking", where: medical("Edit smoking status") },
    { name: "FamilyHistory", where: medical("Enter family history") },
    {
      name: "MedReconcile",
      where: (
        <>
          {way(`${own}/medical?reconcile=1`, "Medication Reconcile")} ·{" "}
          <Button
            kind="link"
            {...missing("RefAttachAdd")}
            onPress={() => void openPanel("referrals", { doctorsOnly: true, onPick: (source) => void refer(source) })}
          >
            Enter referring doctor
          </Button>
        </>
      ),
    },
    {
      name: "Demographics",
      where: (
        <Button kind="link" onPress={() => void openPanel("patient-edit", { PatNum })}>
          Enter demographics
        </Button>
      ),
    },
    { name: "Rx", where: way(`${own}/chart`, "Edit Rxs from Chart") },
    { name: "LabOrders", where: way(`${own}/labs`, "Lab Orders") },
    { name: "LabImages", where: way(`${own}/labs`, "Manage Lab Images") },
    { name: "RadiologyOrders", where: way("/chart/radiology-orders", "Approve radiology orders") },
    { name: "ElectronicNote", where: way(`${own}/chart`, "Sign all procedure notes") },
    { name: "Education", where: part("education", "Provide education resources") },
    { name: "ElectronicCopy", where: part("electronic-copy", "Provide elect copy to Pt") },
    { name: "ClinicalSummaries", where: part("clinical-summary", "Clinical summaries given to Pt") },
    { name: "Reminders", where: part("reminders", "Send reminders") },
    {
      name: "SummaryOfCare",
      where: (
        <>
          {part("summary-of-care", "Send/Receive summary of care")} · {way(`${own}/family`, "Enter Referrals")}
        </>
      ),
    },
    { name: "PatientList", where: way("/reports/patient-list", "Generate List") },
    { name: "ClinicalInterventionRules", where: way("/setup/ehr", "Edit triggers") },
    ...(Object.keys(questions) as Asked[]).map((name) => ({
      name,
      where: (
        <Button
          kind="link"
          onPress={() => void open(<Explanation type={name} onClose={close} />, { name: `explanation ${name}` })}
        >
          Edit Explanation
          <span className="only-read">{` of ${spaced(name)}`}</span>
        </Button>
      ),
    })),
  ];
  return (
    <Card title="Measures" isFlush>
      <p className={styles.about}>Where each is entered. Whether a measure is met is worked out in the Windows app.</p>
      <table className={styles.list} aria-label="Measures">
        <thead>
          <tr>
            <th scope="col">MeasureType</th>
            <th scope="col">Click to Take Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ name, where }) => (
            <tr key={name}>
              <th scope="row">{spaced(name)}</th>
              <td>{where}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

/** A new one each time, that begins with the words of the newest: what was said before stays with its day. */
function Explanation({ type, onClose }: { type: Asked; onClose: () => void }) {
  const title = "EhrMeasureEvent Edit";
  const now = useNow();
  const timeAt = useTimeAt();
  const when = useWhen();
  const answer = useApi(
    "listEhrMeasureEvents",
    { Query: { EventType: type, Limit: 1000 } },
    { old: { types: ["ehrmeasureevent.*"] } },
  );
  const { save } = useSave("createEhrMeasureEvent");
  if (!answer.data)
    return <NotYet title={title} error={answer.error} onRetry={() => void answer.refetch()} onClose={onClose} />;
  const [newest] = eventsOf(answer.data.data.Items, type);
  return (
    <RecordPanel<MeasureEvent, { DateTEvent: string | null; MoreInfo: string }>
      title={title}
      about={spaced(type)}
      isNew
      answer={{ data: undefined, refetch: async () => ({ data: undefined, error: null }) }}
      fieldsOf={() => ({ DateTEvent: timeAt(now.day, now.minutes), MoreInfo: newest?.MoreInfo ?? "" })}
      check={(mine) => ({ DateTEvent: mine.DateTEvent ? null : "Please enter a valid date time." })}
      send={(mine) => save({ Body: { EventType: type, DateTEvent: mine.DateTEvent, MoreInfo: mine.MoreInfo } })}
      onChanged={() => void answer.refetch({ cancelRefetch: false })}
      onClose={onClose}
    >
      {({ mine, faults, set, take }, readOnly) => (
        <Fields>
          <WhenField
            label="Date Time"
            value={mine.DateTEvent}
            readOnly={readOnly}
            fault={faults.DateTEvent}
            onChange={take("DateTEvent")}
          />
          <NoteField
            label={questions[type]}
            hint={
              newest ? `Last answered ${when(newest.DateTEvent)}` : "It counts for the practice, not for one patient"
            }
            value={mine.MoreInfo}
            readOnly={readOnly}
            onChange={(MoreInfo) => set({ MoreInfo })}
          />
        </Fields>
      )}
    </RecordPanel>
  );
}
