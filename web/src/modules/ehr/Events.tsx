// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Events: what was recorded for the measures, of this patient or of all, by kind and by date.
import { useState } from "react";
import { useApi } from "../../app/data";
import { useSidePanel } from "../../app/panel";
import { useOpenPanel } from "../../app/panels";
import { nameOf, usePatients } from "../../app/patient";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { useToday } from "../../ui/dates";
import { CheckField, ChoiceField, Fields, NoteField, TextField } from "../../ui/Field";
import styles from "./Ehr.module.css";
import { choicesOf, type EventType, eventsOf, eventTypes, type MeasureEvent, spaced } from "./ehr";
import { useCodeNames, useWhen, WhenField } from "./fields";
import { PartCard } from "./PartCard";
import { NotYet, RecordPanel } from "./RecordPanel";

const title = "EhrMeasureEvent Edit";
const Limit = 1000;
const none: readonly never[] = [];

export function Events({ PatNum }: { PatNum: number }) {
  const { open, close } = useSidePanel();
  const openPanel = useOpenPanel();
  const { missing } = useRights();
  const year = useToday().slice(0, 4);
  const when = useWhen();
  const [isAll, setAll] = useState(false);
  const [type, setType] = useState<EventType | "All">("All");
  const [DateStart, setStart] = useState<string | null>(`${year}-01-01`);
  const [DateEnd, setEnd] = useState<string | null>(`${year}-12-31`);
  const answer = useApi(
    "listEhrMeasureEvents",
    {
      Query: {
        ...(!isAll && { PatNum }),
        ...(type !== "All" && { EventType: type }),
        ...(DateStart && { DateStart }),
        ...(DateEnd && { DateEnd }),
        Limit,
      },
    },
    { old: { types: ["ehrmeasureevent.*"] } },
  );
  const rows = eventsOf(answer.data?.data.Items ?? none, ...eventTypes);
  const people = usePatients([...new Set(rows.flatMap((one) => one.PatNum || []))]).rows;
  const whose = (one: MeasureEvent) => {
    const person = people?.find((each) => each.PatNum === one.PatNum);
    return person ? nameOf(person) : "";
  };
  const blocked = missing("EhrMeasureEventEdit");
  const openOne = (EhrMeasureEventNum: number) =>
    void open(
      <EventPanel
        EhrMeasureEventNum={EhrMeasureEventNum}
        whose={whose}
        blocked={blocked}
        onChanged={() => void answer.refetch({ cancelRefetch: false })}
        onClose={close}
      />,
      { name: `measure event ${EhrMeasureEventNum}` },
    );
  return (
    <PartCard<MeasureEvent>
      title="Edit Events"
      answer={answer}
      about={
        <>
          <Fields columns={4}>
            <ChoiceField
              label="Type"
              value={type}
              choices={[{ value: "All", text: "All" }, ...choicesOf<EventType | "All">(eventTypes)]}
              onChange={setType}
            />
            <DateField label="Date Start" value={DateStart} onChange={(day, fault) => !fault && setStart(day)} />
            <DateField label="Date End" value={DateEnd} onChange={(day, fault) => !fault && setEnd(day)} />
            <CheckField label="For All Patients" checked={isAll} onChange={setAll} />
          </Fields>
          {answer.data?.data.Next && (
            <Bar kind="warning">{`Only the first ${Limit} are shown. Choose a type or fewer days.`}</Bar>
          )}
        </>
      }
      rows={rows}
      keyOf={(one) => one.EhrMeasureEventNum ?? 0}
      nameOf={(one) => `${spaced(one.EventType ?? "")}, ${when(one.DateTEvent)}`}
      onOpen={(one) => openOne(one.EhrMeasureEventNum ?? 0)}
      empty="No events of this kind on these days."
      actions={
        <Button {...blocked} onPress={() => void openPanel("audit", { Kind: "EhrMeasureEvent" })}>
          Audit Trail
        </Button>
      }
      columns={[
        { head: "Event Type", show: (one) => spaced(one.EventType ?? "") },
        { head: "Date", show: (one) => when(one.DateTEvent).split(" ")[0] || "No date" },
        { head: "Patient", show: whose },
        { head: "PatNum", show: (one) => one.PatNum },
        { head: "More Info", show: (one) => one.MoreInfo },
      ]}
    />
  );
}

/** How long the patient has used tobacco: "12y 3m". */
export function duration(from: string | null, today: string): string {
  if (!from || from > today) return "";
  const [year = 0, month = 0, day = 0] = from.split("-").map(Number);
  const [nowYear = 0, nowMonth = 0, nowDay = 0] = today.split("-").map(Number);
  const months = (nowYear - year) * 12 + nowMonth - month - (nowDay < day ? 1 : 0);
  return `${Math.floor(months / 12)}y ${months % 12}m`;
}

function EventPanel({
  EhrMeasureEventNum,
  whose,
  blocked,
  onChanged,
  onClose,
}: {
  EhrMeasureEventNum: number;
  whose: (one: MeasureEvent) => string;
  blocked: ReturnType<ReturnType<typeof useRights>["missing"]>;
  onChanged: () => void;
  onClose: () => void;
}) {
  const Path = { EhrMeasureEventNum };
  const today = useToday();
  const answer = useApi("getEhrMeasureEvent", { Path }, { old: { types: ["ehrmeasureevent.*"] } });
  const update = useSave("updateEhrMeasureEvent");
  const remove = useSave("deleteEhrMeasureEvent");
  const one = answer.data?.data;
  const event = { system: "LOINC", code: one?.CodeValueEvent };
  const result = { system: "SNOMEDCT", code: one?.CodeValueResult };
  const textOf = useCodeNames(one?.EventType === "TobaccoUseAssessed" ? [event, result] : none);
  if (!one)
    return <NotYet title={title} error={answer.error} onRetry={() => void answer.refetch()} onClose={onClose} />;
  const isTobacco = one.EventType === "TobaccoUseAssessed";
  return (
    <RecordPanel
      title={title}
      about={whose(one)}
      isNew={false}
      answer={answer}
      blocked={blocked}
      fieldsOf={(own) => ({
        DateTEvent: own?.DateTEvent ?? null,
        MoreInfo: own?.MoreInfo ?? "",
        DateStartTobacco: own?.DateStartTobacco ?? null,
        TobaccoCessationDesire: String(own?.TobaccoCessationDesire ?? 0),
      })}
      check={(mine) => ({
        DateTEvent: !mine.DateTEvent && one.DateTEvent ? "Please enter a valid date time." : null,
        TobaccoCessationDesire:
          isTobacco && !/^\d{1,2}$/.test(mine.TobaccoCessationDesire) ? "Please enter a number." : null,
      })}
      send={(_mine, { TobaccoCessationDesire: desire, ...changes }, etag) =>
        update.save(
          { Path, Body: { ...changes, ...(desire !== undefined && { TobaccoCessationDesire: Number(desire) }) } },
          { etag },
        )
      }
      // Only these can be deleted here; the others where they are recorded.
      {...(isTobacco && {
        remove: { text: "The event is deleted.", blocked, send: (etag) => remove.save({ Path }, { etag }) },
      })}
      onChanged={onChanged}
      onClose={onClose}
    >
      {({ mine, faults, set, take }, readOnly) => (
        <>
          <dl className={styles.facts}>
            <dt>Event</dt>
            <dd>{(isTobacco && textOf(event)) || spaced(one.EventType ?? "")}</dd>
            {isTobacco && (
              <>
                <dt>Result</dt>
                <dd>{textOf(result) || one.CodeValueResult}</dd>
              </>
            )}
          </dl>
          <Fields>
            <WhenField
              label="Date Time"
              value={mine.DateTEvent}
              readOnly={readOnly}
              fault={faults.DateTEvent}
              onChange={take("DateTEvent")}
            />
            {isTobacco && (
              <>
                <DateField
                  label="Tobacco Use Start Date"
                  hint={duration(mine.DateStartTobacco, today) || undefined}
                  value={mine.DateStartTobacco}
                  readOnly={readOnly}
                  fault={faults.DateStartTobacco}
                  onChange={take("DateStartTobacco")}
                />
                <TextField
                  label="Tobacco Use Desire to Quit"
                  hint="scale of 1-10"
                  inputMode="numeric"
                  value={mine.TobaccoCessationDesire}
                  fault={faults.TobaccoCessationDesire}
                  readOnly={readOnly}
                  onChange={(TobaccoCessationDesire) => set({ TobaccoCessationDesire })}
                />
              </>
            )}
            <NoteField
              label="More information about the event"
              value={mine.MoreInfo}
              readOnly={readOnly}
              onChange={(MoreInfo) => set({ MoreInfo })}
            />
          </Fields>
        </>
      )}
    </RecordPanel>
  );
}
