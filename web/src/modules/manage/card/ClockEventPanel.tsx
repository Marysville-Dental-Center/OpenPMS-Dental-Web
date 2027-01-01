// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Clock Event: what was clocked stays visible beside what counts (FormClockEventEdit).
import { useState } from "react";
import { useNow, useTimeAt } from "../../../app/clock";
import { useForm } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateTimeField, type DayTime } from "../../../ui/DateTimeField";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import { NoteField, RadioField, TextField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { timeFrom } from "../../../ui/times";
import { outsOf } from "../clock/standing";
import styles from "./Card.module.css";
import { dayIn, type EventRow, momentText } from "./card";
import { changesFor, type Fields, faultsOf, fieldsOf, spansFor } from "./event";
import { type HoursLook, hoursText } from "./hours";
import { cardWords } from "./refusals";

const at = (time: string | null | undefined): DayTime => ({ day: dayIn(time) || null, minutes: timeFrom(time) });
const enteredText = (time: string | null | undefined): string =>
  time ? `${shortDate(dayIn(time))} ${momentText(time, true)}` : "-";

export function ClockEventPanel({
  event,
  look,
  hasBreaks,
  clinics,
  readAgain,
  onClose,
}: {
  event: EventRow;
  look: HoursLook;
  hasBreaks: boolean;
  /** None in a practice without clinics. */
  clinics: readonly { value: number; text: string; isHidden?: boolean }[];
  /** Reads the card again; `null`: this row is gone. */
  readAgain: () => Promise<EventRow | null | undefined>;
  onClose: () => void;
}) {
  const ClockEventNum = event.ClockEventNum ?? 0;
  const isBreak = event.ClockStatus === "Break";
  const today = useToday();
  const now = useNow();
  const timeAt = useTimeAt();
  const ask = useAsk();
  const tell = useTell();
  const saveAsking = useSaveAsking();
  const { missing } = useRights();
  const { save } = useSave("updateClockEvent");
  const { save: remove } = useSave("deleteClockEvent");
  const [stored, setStored] = useState(event);
  const again = async () => {
    const found = await readAgain();
    if (!found) return found;
    setStored(found);
    return { fields: fieldsOf(found, look), etag: found.ETag };
  };
  const form = useForm<Fields>({
    stored: { fields: fieldsOf(event, look), etag: event.ETag },
    isNew: false,
    check: (mine) => faultsOf(mine, { isBreak, today, entered2: stored.TimeEntered2 ?? null }),
    send: async (mine, _changes, etag) => {
      const changes = changesFor(stored, mine, { look, timeAt });
      const { saved } = await saveAsking<"updateClockEvent">((Answers) =>
        save(
          { Path: { ClockEventNum }, Body: { ...changes, ...(Object.keys(Answers).length > 0 && { Answers }) } },
          { etag },
        ),
      );
      // Who doesn't want a clock-out ahead of time goes back to the form.
      return !saved.ok && isCancelled(saved.error) ? null : saved;
    },
    readAgain: again,
    words: cardWords,
  });
  const { mine, take, faults } = form;
  const mayDelete = missing("TimecardDeleteEntry", { day: dayIn(event.TimeEntered1) });
  const [first, second] = isBreak ? ["Clock Out", "Clock In"] : ["Clock In", "Clock Out"];
  const spans = spansFor(stored, mine, { look, timeAt });
  const text = (seconds: number | null) => (seconds === null ? "" : hoursText(seconds, look, true));
  const statuses = outsOf(hasBreaks || event.ClockStatus === "Break");
  const noStatus = missing("TimecardsEditAll");

  const onDelete = async () => {
    if (!(await ask({ title: "Delete this clock event?", text: "It can't be taken back.", yes: "Delete" }))) return;
    const isDone = await form.sendWith((_, etag) => remove({ Path: { ClockEventNum } }, { etag }), { isAnyway: true });
    if (!isDone) return;
    tell({ kind: "done", text: "The clock event is deleted." });
    void readAgain();
    onClose();
  };
  const hours = (field: "adjust" | "overtime" | "rate2" | "rate3", label: string) => (
    <TextField
      label={`${label}, override`}
      labelHidden
      align="right"
      value={mine[field]}
      onChange={(value) => {
        // No clock event has both rate 2 and rate 3 hours.
        const other = field === "rate2" ? "rate3" : field === "rate3" ? "rate2" : null;
        const isZero = !value.trim() || /^-?0*([:.]0*)*$/.test(value.trim());
        form.set({ [field]: value, ...(other && !isZero && { [other]: "0" }) });
      }}
      fault={faults[field]}
    />
  );
  return (
    <Panel
      title="Edit Clock Event"
      onClose={onClose}
      isUnsaved={form.isUnsaved}
      isSaving={form.isSaving}
      onSave={async () => {
        const isDone = await form.save();
        if (isDone) {
          void readAgain();
          tell({ kind: "done", text: "The time card is saved." });
          onClose();
        }
        return isDone;
      }}
      message={form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
      buttons={
        <Button kind="danger" {...mayDelete} onPress={() => void onDelete()}>
          Delete
        </Button>
      }
    >
      <div className={styles.form}>
        <Section title={`${first} Date and Time`}>
          <p className={styles.entered}>{`Entered: ${enteredText(stored.TimeEntered1)}`}</p>
          <DateTimeField label="Displayed" value={mine.first} fault={faults.first} onChange={take("first")} />
          <div className={styles.buttons}>
            <Button {...mayDelete} onPress={() => form.set({ first: { day: now.day, minutes: now.minutes } })}>
              Now
            </Button>
          </div>
        </Section>
        <Section title={`${second} Date and Time`}>
          <p className={styles.entered}>{`Entered: ${enteredText(stored.TimeEntered2)}`}</p>
          <DateTimeField
            label="Displayed"
            value={mine.second}
            fault={faults.second}
            onChange={(value, fault) => {
              form.set({ isCleared: false });
              take("second")(value, fault);
            }}
          />
          <div className={styles.buttons}>
            <Button
              {...mayDelete}
              onPress={() => form.set({ second: { day: now.day, minutes: now.minutes }, isCleared: false })}
            >
              Now
            </Button>
            <Button {...mayDelete} onPress={() => form.set({ second: at(null), isCleared: true })}>
              Clear
            </Button>
          </div>
        </Section>
        <RadioField
          label="Out Status"
          value={mine.status}
          choices={statuses.map((one) => ({
            ...one,
            ...(noStatus.needs &&
              one.value !== mine.status && { why: 'It needs the permission "Edit All Time Cards".' }),
          }))}
          onChange={(status) => form.set({ status })}
        />
        {!isBreak && (
          <Section title="Time Spans">
            <table className={styles.spans}>
              <thead>
                <tr>
                  <td />
                  <th scope="col">Calculated</th>
                  <th scope="col">Override</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Clocked Time</th>
                  <td>{text(spans.clocked)}</td>
                  <td />
                </tr>
                <tr>
                  <th scope="row">+ Adj</th>
                  <td>{text(spans.adjustAuto)}</td>
                  <td>{hours("adjust", "Adj")}</td>
                </tr>
                <tr className={styles.sum}>
                  <th scope="row">Total Time</th>
                  <td>{text(spans.total)}</td>
                  <td />
                </tr>
                <tr>
                  <th scope="row">- Overtime</th>
                  <td>{text(spans.overtimeAuto)}</td>
                  <td>{hours("overtime", "Overtime")}</td>
                </tr>
                <tr>
                  <th scope="row">Regular Time</th>
                  <td>{text(spans.regular)}</td>
                  <td />
                </tr>
                <tr>
                  <th scope="row">- Rate 2 Time</th>
                  <td>{text(spans.rate2Auto)}</td>
                  <td>{hours("rate2", "Rate 2 Time")}</td>
                </tr>
                <tr>
                  <th scope="row">- Rate 3 Time</th>
                  <td>{text(spans.rate3Auto)}</td>
                  <td>{hours("rate3", "Rate 3 Time")}</td>
                </tr>
                <tr className={styles.sum}>
                  <th scope="row">Rate 1 Time</th>
                  <td>{text(spans.rate1)}</td>
                  <td />
                </tr>
              </tbody>
            </table>
            {form.isUnsaved && <p className={styles.entered}>Not saved yet. Calc Daily works out the others anew.</p>}
          </Section>
        )}
        {clinics.length > 0 && (
          <PickField label="Clinic" value={mine.clinic} choices={clinics} onChange={(clinic) => form.set({ clinic })} />
        )}
        <NoteField kind="CommLog" label="Note" value={mine.note} onChange={(note) => form.set({ note })} />
      </div>
    </Panel>
  );
}
