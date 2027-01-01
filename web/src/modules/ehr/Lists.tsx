// SPDX-License-Identifier: AGPL-3.0-or-later
// The parts that are only lists: interventions, what was not performed, the orders of 2011, what was recorded about a copy and about reminders,
// and the measures as links.
import { type ReactNode, useRef, useState } from "react";
import { ask as askApi } from "../../api/client";
import type { Operations } from "../../api/types";
import { useNow, useTimeAt } from "../../app/clock";
import { useApi } from "../../app/data";
import type { AnySaved } from "../../app/form";
import { Link } from "../../app/Link";
import { useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useOpenPanel } from "../../app/panels";
import { useRights } from "../../app/rights";
import { isInDoubt, useSave } from "../../app/saving";
import { useSure } from "../../app/sure";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { addDays, shortDate } from "../../ui/dates";
import { CheckField, ChoiceField } from "../../ui/Field";
import styles from "./Ehr.module.css";
import {
  choicesOf,
  criterionText,
  type EventType,
  eventsOf,
  type Intervention,
  lacksRequest,
  type MeasureEvent,
  type MedicalOrder,
  type NotPerformed,
  type Reminder,
  spaced,
} from "./ehr";
import { type Coded, useCodeNames, useWhen } from "./fields";
import { PartCard } from "./PartCard";
import { wordsFor } from "./words";

const none: readonly never[] = [];
const Limit = 1000;
const newest = (one: string | null | undefined, other: string | null | undefined) =>
  (other ?? "").localeCompare(one ?? "");
const withSystem = ({ code, system }: Coded) => [code, system && `(${system})`].filter(Boolean).join(" ");

/** The lists have no versions: each row is read once more before the question, and has to be still what stands in the list (app/sure.ts). */
const isAsShown = (shown: object, now: object): boolean =>
  Object.entries(shown).every(([name, value]) => {
    const other = (now as Record<string, unknown>)[name];
    return other === undefined || JSON.stringify(other) === JSON.stringify(value);
  });
/** Reads the row, asks, deletes what was read, and reads the list again. */
function useDrop(readAgain: () => unknown) {
  const sure = useSure();
  const tell = useTell();
  const [trouble, setTrouble] = useState("");
  const drop = async <T extends object>(
    { what, text, shown }: { what: string; text: string; shown: T },
    read: () => Promise<{ data: T; etag: string | null }>,
    send: (etag: string | null) => Promise<AnySaved>,
  ) => {
    setTrouble("");
    try {
      const question = { title: "Delete?", text, yes: "Delete", isDanger: true };
      const now = await sure(question, read, (one) => isAsShown(shown, one));
      const gone = now && (await send(now.etag));
      if (gone?.ok) tell({ kind: "done", text: `${what}: deleted.` });
      else if (gone) setTrouble(wordsFor(gone.error));
    } catch (error) {
      setTrouble(wordsFor(error));
    }
    await readAgain();
  };
  return { drop, trouble, setTrouble };
}

/** What a code says, and below it the code: beside each other they need more room than a tablet has. */
const Code = ({ text, code }: { text: string | null | undefined; code: string }) => (
  <>
    {text}
    <div className={text ? styles.quiet : undefined}>{code}</div>
  </>
);

const Trouble = ({ children }: { children: string }) => children && <Bar kind="danger">{children}</Bar>;

const useProvider = () => {
  const { lists } = useLists("Providers");
  return (ProvNum: number | null | undefined) => lists?.Providers.find((one) => one.ProvNum === ProvNum)?.Abbr ?? "";
};

// ---- Interventions and Not Performed -------------------------------------------------------------------------------------------------

export function Interventions({ PatNum }: { PatNum: number }) {
  const answer = useApi(
    "listInterventions",
    { Query: { PatNum, Limit } },
    { old: { types: ["intervention.*"], PatNum } },
  );
  const remove = useSave("deleteIntervention").save;
  const { drop, trouble } = useDrop(() => answer.refetch({ cancelRefetch: false }));
  const providerOf = useProvider();
  const rows = (answer.data?.data.Items ?? none).toSorted((one: Intervention, other: Intervention) =>
    newest(one.DateEntry, other.DateEntry),
  );
  const nameOf = (one: Intervention) => one.CodeDescription || one.CodeValue || "intervention";
  return (
    <PartCard<Intervention>
      title="Interventions"
      answer={answer}
      about={
        <>
          <Trouble>{trouble}</Trouble>
          <p>
            They are added in the Windows app, as the web app doesn't offer the codes that fit yet. Cessation
            interventions are added in <Link to={`/patients/${PatNum}/medical`}>Medical</Link>.
          </p>
        </>
      }
      rows={rows}
      keyOf={(one) => one.InterventionNum ?? 0}
      nameOf={nameOf}
      menu={(one) => [
        {
          text: "Delete",
          isDanger: true,
          onSelect: () => {
            const Path = { InterventionNum: one.InterventionNum ?? 0 };
            void drop(
              { what: "Intervention", text: nameOf(one), shown: one },
              () => askApi("getIntervention", { Path }),
              (etag) => remove({ Path }, { etag }),
            );
          },
        },
      ]}
      empty="No interventions are entered yet."
      columns={[
        { head: "Date", show: (one) => shortDate(one.DateEntry) || "No date" },
        { head: "Prov", show: (one) => providerOf(one.ProvNum) },
        { head: "Intervention Type", show: (one) => one.CodeSet && spaced(one.CodeSet) },
        {
          head: "Code",
          show: (one) => (
            <Code text={one.CodeDescription} code={withSystem({ code: one.CodeValue, system: one.CodeSystem })} />
          ),
        },
        { head: "Note", show: (one) => [one.IsPatDeclined && "Patient declined.", one.Note].filter(Boolean).join(" ") },
      ]}
    />
  );
}

const codeOf = (one: NotPerformed): Coded => ({ system: one.CodeSystem, code: one.CodeValue });
const reasonOf = (one: NotPerformed): Coded => ({ system: one.CodeSystemReason, code: one.CodeValueReason });

export function NotPerformedItems({ PatNum }: { PatNum: number }) {
  const answer = useApi(
    "listEhrNotPerformeds",
    { Query: { PatNum, Limit } },
    { old: { types: ["ehrnotperformed.*"], PatNum } },
  );
  const remove = useSave("deleteEhrNotPerformed").save;
  const { drop, trouble } = useDrop(() => answer.refetch({ cancelRefetch: false }));
  const providerOf = useProvider();
  const rows = (answer.data?.data.Items ?? none).toSorted((one: NotPerformed, other: NotPerformed) =>
    newest(one.DateEntry, other.DateEntry),
  );
  const textOf = useCodeNames(rows.flatMap((one) => [codeOf(one), reasonOf(one)]));
  const nameOf = (one: NotPerformed) => textOf(codeOf(one)) || one.CodeValue || "item";
  return (
    <PartCard<NotPerformed>
      title="Not Performed"
      answer={answer}
      about={
        <>
          <Trouble>{trouble}</Trouble>
          <p>They are added in the Windows app, as the web app doesn't offer the codes that fit yet.</p>
        </>
      }
      rows={rows}
      keyOf={(one) => one.EhrNotPerformedNum ?? 0}
      nameOf={nameOf}
      menu={(one) => [
        {
          text: "Delete",
          isDanger: true,
          onSelect: () => {
            const Path = { EhrNotPerformedNum: one.EhrNotPerformedNum ?? 0 };
            const text = `${nameOf(one)}. Where a vital signs exam refers to it, the exam no longer does.`;
            void drop(
              { what: "Item not performed", text, shown: one },
              () => askApi("getEhrNotPerformed", { Path }),
              (etag) => remove({ Path }, { etag }),
            );
          },
        },
      ]}
      empty="Nothing is entered as not performed."
      columns={[
        { head: "Date", show: (one) => shortDate(one.DateEntry) || "No date" },
        { head: "Prov", show: (one) => providerOf(one.ProvNum) },
        { head: "Code", show: (one) => <Code text={textOf(codeOf(one))} code={withSystem(codeOf(one))} /> },
        { head: "Reason", show: (one) => <Code text={textOf(reasonOf(one))} code={withSystem(reasonOf(one))} /> },
        { head: "Note", show: (one) => one.Note },
      ]}
    />
  );
}

// ---- Labs/Rads 2011 ------------------------------------------------------------------------------------------------------------------

export function Orders2011({ PatNum }: { PatNum: number }) {
  const [hasOld, setHasOld] = useState(false);
  const Query = { PatNum, Limit };
  const answer = useApi("listMedicalOrders", { Query }, { old: { types: ["medicalorder.*"], PatNum } });
  const panels = useApi("listLabPanels", { Query }, { old: { types: ["labpanel.*"], PatNum } });
  const providerOf = useProvider();
  const rows = (answer.data?.data.Items ?? none)
    .filter((one: MedicalOrder) => hasOld || !one.IsDiscontinued)
    .toSorted((one, other) => newest(one.DateTimeOrder, other.DateTimeOrder));
  const when = useWhen();
  return (
    <PartCard<MedicalOrder>
      title="2011 Lab and Radiology Orders"
      answer={answer}
      about={
        <div className={styles.line}>
          <span>
            Orders of the 2011 edition, to read. Newer ones are in{" "}
            <Link to={`/patients/${PatNum}/labs`}>Medical Labs</Link>.
          </span>
          <CheckField label="Show discontinued orders" checked={hasOld} onChange={setHasOld} />
        </div>
      }
      rows={rows}
      keyOf={(one) => one.MedicalOrderNum ?? 0}
      nameOf={(one) => one.Description || "order"}
      empty="There are no such orders."
      columns={[
        { head: "Date", show: (one) => when(one.DateTimeOrder).split(" ")[0] || "No date" },
        { head: "Type", show: (one) => one.MedOrderType },
        { head: "Prov", show: (one) => providerOf(one.ProvNum) },
        {
          head: "Instructions",
          show: (one) => (
            <>
              {one.Description}
              {(panels.data?.data.Items ?? none)
                .filter((panel) => panel.MedicalOrderNum && panel.MedicalOrderNum === one.MedicalOrderNum)
                .map((panel) => (
                  <div key={panel.LabPanelNum} className={styles.quiet}>
                    {panel.ServiceName}
                  </div>
                ))}
            </>
          ),
        },
        { head: "Status", show: (one) => (one.IsDiscontinued ? "Discontinued" : "Active") },
      ]}
    />
  );
}

// ---- What was recorded ---------------------------------------------------------------------------------------------------------------

/** The patient's events of these kinds, and how one is recorded or deleted. */
function useEvents(PatNum: number, ...types: readonly EventType[]) {
  const answer = useApi(
    "listEhrMeasureEvents",
    { Query: { PatNum, Limit } },
    { old: { types: ["ehrmeasureevent.*"], PatNum } },
  );
  const create = useSave("createEhrMeasureEvent");
  const remove = useSave("deleteEhrMeasureEvent").save;
  const { drop, trouble, setTrouble } = useDrop(() => answer.refetch({ cancelRefetch: false }));
  const { missing } = useRights();
  const now = useNow();
  const timeAt = useTimeAt();
  /** What nobody knows of whether it is recorded. Recorded again it is the very same, with its time, so that it is there once. */
  const lost = useRef(new Map<string, Operations["createEhrMeasureEvent"]["Body"]>());
  return {
    answer,
    trouble,
    isSaving: create.isSaving,
    rows: eventsOf(answer.data?.data.Items ?? none, ...types),
    today: now.day,
    /** Each after the other; at the first that isn't stored it stops. */
    record: async (...events: readonly { type: EventType; text?: string; minutesAgo?: number }[]) => {
      setTrouble("");
      for (const { type, text = "", minutesAgo = 0 } of events) {
        const DateTEvent = timeAt(now.day, Math.max(0, now.minutes - minutesAgo));
        const Body = lost.current.get(`${type} ${text}`) ?? { PatNum, EventType: type, DateTEvent, MoreInfo: text };
        const saved = await create.save({ Body });
        if (!saved.ok && isInDoubt(saved.error)) lost.current.set(`${type} ${text}`, Body);
        else lost.current.delete(`${type} ${text}`);
        if (!saved.ok) {
          setTrouble(wordsFor(saved.error));
          break;
        }
      }
      await answer.refetch({ cancelRefetch: false });
    },
    menuOf: (one: MeasureEvent, name: string) => [
      {
        text: "Delete",
        isDanger: true,
        ...missing("EhrMeasureEventEdit"),
        onSelect: () => {
          const Path = { EhrMeasureEventNum: one.EhrMeasureEventNum ?? 0 };
          void drop(
            { what: "Record", text: name, shown: one },
            () => askApi("getEhrMeasureEvent", { Path }),
            (etag) => remove({ Path }, { etag }),
          );
        },
      },
    ],
  };
}

const copyText = (one: MeasureEvent) =>
  one.EventType === "ElectronicCopyRequested" ? "Requested by patient" : "Provided to patient";

export function ElectronicCopy({ PatNum }: { PatNum: number }) {
  const when = useWhen();
  const events = useEvents(PatNum, "ElectronicCopyRequested", "ElectronicCopyProvidedToPt");
  const request = { type: "ElectronicCopyRequested", minutesAgo: 1 } as const;
  const provided = { type: "ElectronicCopyProvidedToPt" } as const;
  const isReady = events.answer.data !== undefined && !events.isSaving;
  const wait = isReady ? {} : { why: "The record is being read or saved." };
  return (
    <PartCard<MeasureEvent>
      title="Electronic Copy for Patient"
      answer={events.answer}
      actions={
        <>
          <Button {...wait} onPress={() => void events.record(request)}>
            Requested
          </Button>
          <Button
            {...wait}
            onPress={() =>
              void events.record(...(lacksRequest(events.rows, addDays(events.today, -5)) ? [request] : []), provided)
            }
          >
            Provided
          </Button>
        </>
      }
      about={
        <>
          <Trouble>{events.trouble}</Trouble>
          <p>
            Here it is recorded that the patient asked for a copy and that it was provided. The copy itself is made in
            the Windows app. Provided also records the request where there is none in the last 5 days.
          </p>
        </>
      }
      rows={events.rows}
      keyOf={(one) => one.EhrMeasureEventNum ?? 0}
      nameOf={(one) => `${copyText(one)}, ${when(one.DateTEvent)}`}
      menu={(one) => events.menuOf(one, `${copyText(one)}, ${when(one.DateTEvent)}`)}
      empty="Nothing is recorded yet."
      columns={[
        { head: "DateTime", show: (one) => when(one.DateTEvent) },
        { head: "Type", show: copyText },
        { head: "Details", show: (one) => one.MoreInfo },
      ]}
    />
  );
}

/** A medication by its name, with the generic one's. */
function Medicine({ MedicationNum }: { MedicationNum: number }) {
  const one = useApi("getMedication", { Path: { MedicationNum } });
  const generic = one.data?.data?.GenericNum ?? 0;
  const other = useApi(
    "getMedication",
    { Path: { MedicationNum: generic } },
    { isOn: generic > 0 && generic !== MedicationNum },
  );
  const isGone = (one.error as { status?: number } | null)?.status === 404;
  const name = isGone ? "(medication deleted)" : (one.data?.data?.MedName ?? "");
  return `Medication = ${name}${other.data?.data ? ` (${other.data.data.MedName})` : ""}`;
}

const ways = [
  "None",
  "DoNotCall",
  "HmPhone",
  "WkPhone",
  "WirelessPh",
  "Email",
  "SeeNotes",
  "Mail",
  "TextMessage",
] as const;
/** How the patient wants to be told what nobody else may hear (FormEhrPatientConfidentialPrefEdit). Saved as it is chosen. */
function Confidential({
  PatNum,
  value,
  etag,
  onSaved,
}: {
  PatNum: number;
  value: (typeof ways)[number] | null;
  etag: string | null | undefined;
  onSaved: () => Promise<unknown>;
}) {
  const update = useSave("updatePatient");
  const { missingAny } = useRights();
  const [trouble, setTrouble] = useState("");
  const { needs } = missingAny(["ChartModule", "PatientEdit"]);
  return (
    <>
      <ChoiceField
        label="Confidential Communication Preference"
        value={value}
        none="Not read yet"
        choices={choicesOf(ways)}
        readOnly={value === null || update.isSaving || needs !== undefined}
        onChange={(PreferContactConfidential) =>
          void (async () => {
            // newest: nothing is typed for it, the row is what one sees
            const saved = await update.save({ Path: { PatNum }, Body: { PreferContactConfidential } }, { etag });
            setTrouble(saved.ok ? "" : wordsFor(saved.error));
            await onSaved();
          })()
        }
      />
      <Trouble>{trouble}</Trouble>
    </>
  );
}

export function Reminders({ PatNum }: { PatNum: number }) {
  const when = useWhen();
  const { lists } = useLists("DiseaseDefs");
  const answer = useApi(
    "listReminderRulesForPatient",
    { Query: { PatNum } },
    { old: { types: ["reminderrule.*", "disease.*", "medicationpat.*", "allergy.*", "patient.updated"] } },
  );
  const patient = useApi("getPatient", { Path: { PatNum } }, { old: { types: ["patient.updated"], PatNum } });
  const rules = answer.data?.data.Items ?? none;
  const allergies = useApi(
    "listAllergyDefs",
    { Query: { Limit } },
    { isOn: rules.some((one: Reminder) => one.ReminderCriterion === "Allergy") },
  );
  const sent = useEvents(PatNum, "ReminderSent");
  const nameOf = (one: Reminder) =>
    criterionText(one, {
      Problem: (number) => lists?.DiseaseDefs.find((each) => each.DiseaseDefNum === number)?.DiseaseName,
      Allergy: (number) => allergies.data?.data.Items.find((each) => each.AllergyDefNum === number)?.Description,
    });
  return (
    <>
      <PartCard<Reminder>
        title="Reminders"
        answer={answer}
        about={
          <Confidential
            PatNum={PatNum}
            value={patient.data?.data.PreferContactConfidential ?? null}
            etag={patient.data?.etag}
            onSaved={() => patient.refetch({ cancelRefetch: false })}
          />
        }
        rows={rules}
        keyOf={(one) => one.ReminderRuleNum ?? 0}
        nameOf={nameOf}
        empty="No reminder applies to this patient."
        columns={[
          {
            head: "Reminder Criterion",
            show: (one) =>
              one.ReminderCriterion === "Medication" && one.CriterionFK ? (
                <Medicine MedicationNum={one.CriterionFK} />
              ) : (
                nameOf(one)
              ),
          },
          { head: "Message", show: (one) => one.Message },
          {
            head: "Record",
            show: (one) => (
              <Button
                {...(sent.isSaving && { why: "It is being saved." })}
                onPress={() => void sent.record({ type: "ReminderSent", text: one.Message ?? "" })}
              >
                Record as sent
              </Button>
            ),
          },
        ]}
      />
      <PartCard<MeasureEvent>
        title="Reminders Sent"
        answer={sent.answer}
        actions={
          <Button
            {...(sent.isSaving && { why: "It is being saved." })}
            onPress={() => void sent.record({ type: "ReminderSent" })}
          >
            Record another
          </Button>
        }
        about={
          <>
            <Trouble>{sent.trouble}</Trouble>
            <p>This is the record only. It sends nothing to the patient.</p>
          </>
        }
        rows={sent.rows}
        keyOf={(one) => one.EhrMeasureEventNum ?? 0}
        nameOf={(one) => `reminder of ${when(one.DateTEvent)}`}
        menu={(one) => sent.menuOf(one, `The record of ${when(one.DateTEvent)}`)}
        empty="No reminder is recorded as sent."
        columns={[
          { head: "DateTime", show: (one) => when(one.DateTEvent) },
          { head: "Details", show: (one) => one.MoreInfo },
        ]}
      />
    </>
  );
}

// ---- Measures ------------------------------------------------------------------------------------------------------------------------

export function Measures({ PatNum }: { PatNum: number }) {
  const openPanel = useOpenPanel();
  const medical = (text: string): ReactNode => <Link to={`/patients/${PatNum}/medical`}>{text}</Link>;
  const rows: readonly { name: string; where: ReactNode }[] = [
    { name: "ProblemList", where: medical("Enter problems") },
    { name: "MedicationList", where: medical("Enter medications") },
    { name: "AllergyList", where: medical("Enter allergies") },
    { name: "VitalSigns", where: medical("Enter vital signs") },
    { name: "Smoking", where: medical("Edit smoking status") },
    { name: "FamilyHistory", where: medical("Enter family history") },
    { name: "LabOrders", where: <Link to={`/patients/${PatNum}/labs`}>Lab Orders</Link> },
    {
      name: "Demographics",
      where: (
        <Button kind="link" onPress={() => void openPanel("patient-edit", { PatNum })}>
          Enter demographics
        </Button>
      ),
    },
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
