// SPDX-License-Identifier: AGPL-3.0-or-later
// Tobacco use: the smoking status with its assessments, and what was done against it. The codes come from the practice's value sets.
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useInPractice, useNow, useTimeAt } from "../../app/clock";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { usePatients } from "../../app/patient";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { useAsk } from "../../ui/Dialog";
import { addMonths, type Day, shortDate } from "../../ui/dates";
import { CheckField, ChoiceField, Fields, NoteField, TextField } from "../../ui/Field";
import { PickField } from "../../ui/PickField";
import { Segments } from "../../ui/Segments";
import { TimeField } from "../../ui/TimeField";
import { Beside, Entry, type Ready, useMayChange } from "./Entry";
import { assessmentFaults, assessmentFields, interventionFaults, interventionFields, numberIn } from "./fields";
import { useForm } from "./form";
import {
  type Code,
  etagOf,
  type History,
  type InterventionFilter,
  interventionCodes,
  type StatusFilter,
  smokingCode,
  smokingStatus,
  statusCodes,
  statusName,
  type Tobacco,
} from "./history";
import { FindSnomed } from "./Lookups";
import styles from "./Medical.module.css";
import { MedicationPanel } from "./Panels";
import { isChangedElsewhere, useAssessments, useInfo, useInterventions } from "./saves";

const nobody: Tobacco = {
  SmokingStatuses: [],
  Assessments: [],
  Interventions: [],
  CessationMedications: [],
  AssessmentCodes: [],
  UserCodes: [],
  NonUserCodes: [],
  UsedStatusCodes: [],
  CounselingCodes: [],
  MedicationCodes: [],
  UsedInterventionCodes: [],
};
const gone = () => undefined;
const choicesOf = (codes: readonly Code[]) => codes.map((one) => ({ value: one.CodeValue, text: one.Description }));

// ---- A new assessment ----------------------------------------------------------------------------------------------------------------

export function AddAssessment({ PatNum }: { PatNum: number }) {
  return (
    <Beside PatNum={PatNum} title="Tobacco Use Assessment">
      {(medical) => <NewAssessment PatNum={PatNum} medical={medical} />}
    </Beside>
  );
}

interface NewFields {
  smoking: string;
  day: Day | null;
  time: number | null;
  type: string;
  status: string | null;
}

function NewAssessment({ PatNum, medical }: { PatNum: number; medical: Ready }) {
  const { history, readAgain } = medical;
  const tobacco = history.Tobacco ?? nobody;
  const now = useNow();
  const inPractice = useInPractice();
  const timeAt = useTimeAt();
  const ask = useAsk();
  const info = useInfo(medical);
  const assessments = useAssessments(medical);
  const [filter, setFilter] = useState<StatusFilter>("Frequent");
  const [own, setOwn] = useState<Code[]>([]);
  const [isFinding, setFinding] = useState(false);
  /** The smoking status as it is stored: what is saved of two things isn't sent again with the other. */
  const stored = useRef(history.Patient.SmokingSnoMed);
  const code = smokingCode(history.Patient);
  const otherCode = tobacco.SmokingStatuses.some(({ SnomedCode }) => SnomedCode === code) ? "" : code;
  const last = tobacco.Assessments.at(-1)?.CodeValueEvent;
  const form = useForm<NewFields>({
    stored: {
      fields: {
        smoking: code,
        day: now.day,
        time: now.minutes,
        type:
          (tobacco.AssessmentCodes.find((one) => one.CodeValue === last) ?? tobacco.AssessmentCodes[0])?.CodeValue ??
          "",
        status: null,
      },
      etag: undefined,
    },
    isNew: true,
    check: ({ smoking, status, day, time }) => ({
      status: status || smoking !== stored.current ? null : "You must select a tobacco status.",
      day: day ? null : "Please enter a valid date time.",
      time: time !== null ? null : "Please enter a valid date time.",
    }),
    send: async ({ smoking, day, time, type, status }) => {
      const isOther = smoking !== stored.current;
      if (isOther) {
        const sent = await info.saveOver({ SmokingSnoMed: smoking }, { SmokingSnoMed: stored.current ?? "" });
        const isRefused = sent !== null && !sent.ok && isChangedElsewhere(sent.error);
        if (sent && !sent.ok && !isRefused) return sent;
        // A server of before knows no version here, so what somebody else has chosen meanwhile is looked for first.
        const now = sent?.ok ? smoking : ((await readAgain()) ?? history).Patient.SmokingSnoMed;
        if (isRefused || (now !== stored.current && now !== smoking)) {
          stored.current = now;
          form.say(
            "Someone else changed the smoking status just now; it stands in the card beside. Saving again puts yours in place of theirs.",
          );
          return null;
        }
        const saved = sent?.ok ? sent : await info.save({ SmokingSnoMed: smoking });
        if (!saved.ok) return saved;
        stored.current = smoking;
        // As in the old window: to choose a status is to assess it, once for a day.
        const isAssessed = tobacco.Assessments.some(
          ({ DateTEvent }) => DateTEvent && inPractice(DateTEvent).day === day,
        );
        if (!status && (!smoking || isAssessed)) return saved;
      }
      const code = tobacco.AssessmentCodes.find((one) => one.CodeValue === type);
      return await assessments.add({
        PatNum,
        EventType: "TobaccoUseAssessed",
        DateTEvent: timeAt(day ?? now.day, time ?? 0),
        CodeValueEvent: type,
        CodeSystemEvent: code?.CodeSystem ?? "LOINC",
        CodeValueResult: status ?? smoking,
        CodeSystemResult: "SNOMEDCT",
        MoreInfo: "",
      });
    },
    readAgain,
    pick: gone,
  });
  const { mine, faults, set, take } = form;
  const statuses = statusCodes(tobacco, filter, own);
  const choices = statuses.some((one) => one.CodeValue === mine.status)
    ? statuses
    : [...statuses, ...statusCodes(tobacco, "All", own).filter((one) => one.CodeValue === mine.status)];
  const find = async () => {
    const isYes = await ask({
      title: "Choose from all SNOMED CT codes?",
      text: "Selecting a code that is not in the recommended list of codes may make it more difficult to meet CQM's.",
      yes: "Choose from all",
    });
    if (isYes) setFinding(true);
  };
  return (
    <Entry title="Tobacco Use Assessment" about="Used for calculating MU measures." form={form}>
      <Fields>
        <ChoiceField
          label="Current Smoking Status"
          isWide
          value={mine.smoking}
          choices={[
            { value: "", text: "None" },
            ...tobacco.SmokingStatuses.map(({ SnomedCode, Description }) => ({
              value: SnomedCode,
              text: statusName(SnomedCode, Description),
            })),
            // One that isn't among the usual ones stays as it is, until somebody chooses another.
            ...(otherCode ? [{ value: otherCode, text: smokingStatus(history) }] : []),
          ]}
          onChange={(smoking) => set({ smoking })}
        />
        <DateField label="Date Assessed" required value={mine.day} fault={faults.day} onChange={take("day")} />
        <TimeField
          label="Time"
          required
          now={now.minutes}
          value={mine.time}
          fault={faults.time}
          onChange={take("time")}
        />
        <ChoiceField
          label="Assessment Type"
          isWide
          value={mine.type}
          choices={choicesOf(tobacco.AssessmentCodes)}
          onChange={(type) => set({ type })}
        />
      </Fields>
      <Segments
        label="Filter Statuses By"
        value={filter}
        segments={(["Frequent", "All", "User", "Non-user"] as const).map((value) => ({ value, text: value }))}
        onChange={setFilter}
      />
      <Fields>
        <PickField
          label="Tobacco Status"
          isWide
          value={mine.status}
          choices={choicesOf(choices)}
          none="None chosen"
          canBeNone
          hint="Without one, the smoking status is what was found."
          fault={faults.status}
          onChange={(status) => set({ status })}
        />
      </Fields>
      {isFinding ? (
        <FindSnomed
          label="All SNOMED CT codes"
          onFind={({ code, text }) => {
            setOwn([...own, { CodeValue: code, CodeSystem: "SNOMEDCT", Description: text }]);
            set({ status: code });
            setFinding(false);
          }}
        />
      ) : (
        <div className={styles.toList}>
          <Button kind="subtle" icon="search" onPress={() => void find()}>
            Choose from all SNOMED CT codes
          </Button>
        </div>
      )}
    </Entry>
  );
}

// ---- An assessment that is there -----------------------------------------------------------------------------------------------------

export function AssessmentPanel({ PatNum, number }: { PatNum: number; number: number }) {
  return (
    <Beside PatNum={PatNum} title="Tobacco Use Assessment">
      {(medical) => <OfAssessment number={number} medical={medical} />}
    </Beside>
  );
}

function OfAssessment({ number, medical }: { number: number; medical: Ready }) {
  const { history, readAgain } = medical;
  const inPractice = useInPractice();
  const timeAt = useTimeAt();
  const saves = useAssessments(medical);
  const { isLocked, why } = useMayChange("EhrMeasureEventEdit");
  const find = (now: History) => now.Tobacco?.Assessments.find((one) => one.EhrMeasureEventNum === number);
  const [row] = useState(() => find(history) ?? { EventDescription: null, ResultDescription: null });
  const fieldsOf = (one: typeof row) =>
    assessmentFields(one, "DateTEvent" in one && one.DateTEvent ? inPractice(one.DateTEvent) : null);
  const form = useForm({
    stored: { fields: fieldsOf(row), etag: etagOf(history, "ehrmeasureevents", number) },
    isNew: false,
    check: assessmentFaults,
    send: (mine, { day, time, TobaccoCessationDesire, ...changes }, etag) =>
      saves.change(
        number,
        {
          ...changes,
          ...((day !== undefined || time !== undefined) &&
            mine.day && { DateTEvent: timeAt(mine.day, mine.time ?? 0) }),
          ...(TobaccoCessationDesire !== undefined && {
            TobaccoCessationDesire: numberIn(TobaccoCessationDesire, true) ?? 0,
          }),
        },
        etag,
      ),
    readAgain,
    pick: (now) => {
      const own = find(now);
      return own && { fields: fieldsOf(own), etag: etagOf(now, "ehrmeasureevents", number) };
    },
  });
  const { mine, faults, set, take } = form;
  return (
    <Entry
      title="Tobacco Use Assessment"
      about={[
        row.EventDescription,
        statusName(("CodeValueResult" in row && row.CodeValueResult) || "", row.ResultDescription),
      ]
        .filter(Boolean)
        .join(" · ")}
      form={form}
      why={why}
      remove={{ word: "Delete", question: "Delete this assessment?", send: (etag) => saves.remove(number, etag) }}
    >
      <Fields>
        <DateField label="Date" readOnly={isLocked} value={mine.day} fault={faults.day} onChange={take("day")} />
        <TimeField label="Time" readOnly={isLocked} value={mine.time} fault={faults.time} onChange={take("time")} />
        <DateField
          label="Tobacco Use Start Date"
          readOnly={isLocked}
          value={mine.DateStartTobacco}
          fault={faults.DateStartTobacco}
          onChange={take("DateStartTobacco")}
        />
        <TextField
          label="Tobacco Use Desire to Quit"
          hint="Scale of 1-10"
          letters={4}
          inputMode="numeric"
          readOnly={isLocked}
          value={mine.TobaccoCessationDesire}
          fault={faults.TobaccoCessationDesire}
          onChange={(TobaccoCessationDesire) => set({ TobaccoCessationDesire })}
        />
        <NoteField
          label="Documentation"
          rows={3}
          readOnly={isLocked}
          value={mine.MoreInfo}
          fault={mine.MoreInfo.length > 255 ? "255 letters at most." : null}
          onChange={(MoreInfo) => set({ MoreInfo })}
        />
      </Fields>
    </Entry>
  );
}

// ---- What is done against it ---------------------------------------------------------------------------------------------------------

export function AddIntervention({ PatNum }: { PatNum: number }) {
  return (
    <Beside PatNum={PatNum} title="Cessation Intervention">
      {(medical) => <NewIntervention PatNum={PatNum} medical={medical} />}
    </Beside>
  );
}

function NewIntervention({ PatNum, medical }: { PatNum: number; medical: Ready }) {
  const tobacco = medical.history.Tobacco ?? nobody;
  const { day: today } = useNow();
  const { open } = useSidePanel();
  const tell = useTell();
  const saves = useInterventions(medical);
  const findOrCreate = useSave("findOrCreateMedication");
  const ProvNum = usePatients([PatNum]).rows?.[0]?.PriProv ?? null;
  const [filter, setFilter] = useState<InterventionFilter>("Frequent");
  const form = useForm<{ code: string | null; DateEntry: Day | null; IsPatDeclined: boolean }>({
    stored: { fields: { code: null, DateEntry: today, IsPatDeclined: false }, etag: undefined },
    isNew: true,
    check: ({ code, DateEntry }) => ({
      code: code ? null : "You must select an intervention code.",
      DateEntry: DateEntry ? null : "Please enter a date.",
    }),
    send: async ({ code, DateEntry, IsPatDeclined }) => {
      const CodeSystem = all.find((one) => one.CodeValue === code)?.CodeSystem ?? "";
      if (CodeSystem !== "RXNORM" || IsPatDeclined)
        return await saves.add({
          PatNum,
          ProvNum,
          DateEntry,
          CodeValue: code ?? "",
          CodeSystem,
          CodeSet: "TobaccoCessation",
          IsPatDeclined,
        });
      // A medication that the patient takes is one of the medications, and opens there.
      const found = await findOrCreate.save({ Body: { RxCui: Number(code) } });
      if (found.ok && found.data.MedicationNum && DateEntry) {
        opensNext.current = true;
        setNext([found.data.MedicationNum, DateEntry]);
      }
      return found;
    },
    readAgain: medical.readAgain,
    pick: gone,
  });
  /** The medication that was found or made, and the day of the intervention. */
  const opensNext = useRef(false);
  const [next, setNext] = useState<[MedicationNum: number, DateEntry: Day] | null>(null);
  const all = interventionCodes(tobacco, "All").concat(interventionCodes(tobacco, "Frequent"));
  const { mine, faults, set, take } = form;
  const shown = interventionCodes(tobacco, filter);
  const choices = shown.some((one) => one.CodeValue === mine.code)
    ? shown
    : [...shown, ...all.filter((one) => one.CodeValue === mine.code).slice(0, 1)];
  const { isUnsaved } = form;
  const openMedication = useEffectEvent(([MedicationNum, DateEntry]: [number, Day]) => {
    const check = (DateStart: Day | null) => {
      if (DateStart && DateStart <= DateEntry && DateStart >= addMonths(DateEntry, -6)) return;
      tell({
        kind: "warning",
        text: `The medication order just entered is not within the 6 months prior to the date of this intervention, ${shortDate(DateEntry)}. Its date can be changed under Medications.`,
      });
    };
    void open(
      <MedicationPanel PatNum={PatNum} first={{ MedicationNum, DateStart: DateEntry, ProvNum }} onSaved={check} />,
      { name: `medication for ${MedicationNum}` },
    );
  });
  // Once nothing waits here any more: the other panel takes the place of this one.
  useEffect(() => {
    if (next && !isUnsaved) openMedication(next);
  }, [next, isUnsaved]);
  return (
    <Entry
      title="Cessation Intervention"
      about="Used for calculating MU measures."
      form={form}
      staysOpen={() => opensNext.current}
    >
      <Segments
        label="Filter Codes By"
        value={filter}
        segments={(["Frequent", "All", "Counsel", "Med"] as const).map((value) => ({ value, text: value }))}
        onChange={setFilter}
      />
      <Fields>
        <PickField
          label="Intervention Code"
          required
          isWide
          value={mine.code}
          choices={choicesOf(choices)}
          none="None chosen"
          fault={faults.code}
          onChange={(code) => set({ code })}
        />
        <DateField
          label="Date Intervened"
          required
          value={mine.DateEntry}
          fault={faults.DateEntry}
          onChange={take("DateEntry")}
        />
      </Fields>
      <CheckField
        label="Patient Declined"
        checked={mine.IsPatDeclined}
        onChange={(IsPatDeclined) => set({ IsPatDeclined })}
      />
    </Entry>
  );
}

export function InterventionPanel({ PatNum, number }: { PatNum: number; number: number }) {
  return (
    <Beside PatNum={PatNum} title="Cessation Intervention">
      {(medical) => <OfIntervention number={number} medical={medical} />}
    </Beside>
  );
}

function OfIntervention({ number, medical }: { number: number; medical: Ready }) {
  const { history, readAgain } = medical;
  const saves = useInterventions(medical);
  const find = (now: History) => now.Tobacco?.Interventions.find((one) => one.InterventionNum === number);
  const [row] = useState(() => find(history));
  const form = useForm({
    stored: { fields: interventionFields(row ?? {}), etag: etagOf(history, "interventions", number) },
    isNew: false,
    check: interventionFaults,
    send: (_, changes, etag) => saves.change(number, changes, etag),
    readAgain,
    pick: (now) => {
      const own = find(now);
      return own && { fields: interventionFields(own), etag: etagOf(now, "interventions", number) };
    },
  });
  const { mine, faults, set, take } = form;
  return (
    <Entry
      title="Cessation Intervention"
      about={row?.CodeDescription || row?.CodeValue}
      form={form}
      remove={{ word: "Delete", question: "Delete this intervention?", send: (etag) => saves.remove(number, etag) }}
    >
      <Fields>
        <DateField label="Date" required value={mine.DateEntry} fault={faults.DateEntry} onChange={take("DateEntry")} />
        <NoteField label="Note" rows={3} value={mine.Note} onChange={(Note) => set({ Note })} />
      </Fields>
      <CheckField
        label="Patient Declined"
        checked={mine.IsPatDeclined}
        onChange={(IsPatDeclined) => set({ IsPatDeclined })}
      />
    </Entry>
  );
}
