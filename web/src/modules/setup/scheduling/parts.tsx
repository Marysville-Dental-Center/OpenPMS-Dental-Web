// SPDX-License-Identifier: AGPL-3.0-or-later
// The parts of a rule set, each as its tab in the old window.
import { type ReactNode, useState } from "react";
import { Button } from "../../../ui/Button";
import { CheckField, ChoiceField, Fields, NoteField, SwitchField, TextField } from "../../../ui/Field";
import { PickField, PickManyField } from "../../../ui/PickField";
import { CodesField } from "../CodesField";
import type { Choice, PartProps } from "./Editor";
import {
  type Audience,
  type AutoRule,
  audiences,
  type Day,
  listKinds,
  newAutoRule,
  newVisit,
  type Reason,
  statusKinds,
  taskKinds,
  type Visit,
} from "./rule";
import styles from "./Scheduling.module.css";
import { type Weekday, weekdays } from "./typed";

const why = (readOnly: boolean) => (readOnly ? "It needs the permission Patient Services Setup." : undefined);

function Who({
  value,
  readOnly,
  onChange,
}: {
  value: readonly Audience[];
  readOnly: boolean;
  onChange: (value: readonly Audience[]) => void;
}) {
  return (
    <fieldset className={styles.marks}>
      <legend>Who may book</legend>
      {audiences.map(({ value: one, text }) => (
        <CheckField
          key={one}
          label={text}
          readOnly={readOnly}
          checked={value.includes(one)}
          onChange={(isOn) => onChange(isOn ? [...value, one] : value.filter((other) => other !== one))}
        />
      ))}
    </fieldset>
  );
}

/** Some of them, or, with `all`, every one of them: then nothing is named. */
function Some({
  label,
  hint,
  all,
  things,
  choices,
  value,
  readOnly,
  onChange,
}: {
  label: string;
  hint?: string;
  all?: string;
  things: string;
  choices: readonly Choice[];
  value: readonly number[] | null;
  readOnly: boolean;
  onChange: (value: readonly number[] | null) => void;
}) {
  return (
    <div className={styles.stack}>
      {all && (
        <ChoiceField
          label={label}
          hint={hint}
          readOnly={readOnly}
          value={value === null ? 0 : 1}
          choices={[
            { value: 0, text: all },
            { value: 1, text: "Only these" },
          ]}
          onChange={(next) => onChange(next === 0 ? null : [])}
        />
      )}
      {value && (
        <PickManyField
          label={all ? `${label}: these` : label}
          hint={all ? undefined : hint}
          things={things}
          none="None"
          showHidden="Show hidden"
          readOnly={readOnly}
          values={new Set(value)}
          choices={choices}
          onChange={(next) => onChange([...next])}
        />
      )}
    </div>
  );
}

/** A record of the practice, or none. */
const One = ({
  label,
  hint,
  choices,
  value,
  readOnly,
  onChange,
}: {
  label: string;
  hint?: string;
  choices: readonly Choice[];
  value: number | null;
  readOnly: boolean;
  onChange: (value: number | null) => void;
}) => (
  <PickField
    label={label}
    hint={hint}
    none="None"
    canBeNone
    showHidden="Show hidden"
    readOnly={readOnly}
    value={value}
    choices={choices}
    onChange={onChange}
  />
);

/** Rows at the left, the chosen one at the right. */
function Several<Row extends { key: number }>({
  rows,
  one,
  textOf,
  readOnly,
  onAdd,
  onRemove,
  children,
}: {
  rows: readonly Row[];
  /** "visit type" */
  one: string;
  textOf: (row: Row) => string;
  readOnly: boolean;
  onAdd: (key: number) => void;
  onRemove: (row: Row) => void;
  children: (row: Row) => ReactNode;
}) {
  const [wanted, setWanted] = useState<number | null>(null);
  const now = rows.find(({ key }) => key === wanted) ?? rows[0];
  const add = () => {
    const key = Math.max(-1, ...rows.map((row) => row.key)) + 1;
    onAdd(key);
    setWanted(key);
  };
  return (
    <div className={styles.several}>
      <div>
        <ul className={styles.rows} aria-label={`Each ${one}`}>
          {rows.map((row) => (
            <li key={row.key}>
              <button type="button" aria-pressed={row === now} onClick={() => setWanted(row.key)}>
                {textOf(row)}
              </button>
            </li>
          ))}
        </ul>
        {!readOnly && (
          <Button icon="add" onPress={add}>
            {`Add a ${one}`}
          </Button>
        )}
      </div>
      {now ? (
        <div className={styles.stack} key={now.key}>
          {children(now)}
          {!readOnly && (
            <div>
              <Button kind="danger" onPress={() => onRemove(now)}>
                Remove
              </Button>
            </div>
          )}
        </div>
      ) : (
        <p className={styles.quiet}>{`There is no ${one} yet.`}</p>
      )}
    </div>
  );
}

export function General({ draft, choices, readOnly, change }: PartProps) {
  const { clinics } = choices;
  return (
    <div className={styles.stack}>
      <Fields>
        <TextField
          label="Name"
          required
          maxLength={100}
          readOnly={readOnly}
          value={draft.name}
          onChange={(name) => change({ name })}
        />
        {clinics.isOn && (
          <ChoiceField
            label="Clinic"
            readOnly={readOnly}
            value={draft.clinic ?? 0}
            none={clinics.nameOf(draft.clinic)}
            choices={[
              { value: 0, text: "All clinics" },
              ...clinics.shown.map(({ ClinicNum, Abbr }) => ({ value: ClinicNum, text: Abbr })),
            ]}
            onChange={(clinic) => change({ clinic: clinic || null })}
          />
        )}
      </Fields>
      <SwitchField label="Enabled" why={why(readOnly)} checked={draft.isOn} onChange={(isOn) => change({ isOn })} />
      <Who value={draft.who} readOnly={readOnly} onChange={(who) => change({ who })} />
      <Some
        label="Operatories booked online"
        things="operatories"
        choices={choices.operatories}
        value={draft.operatories}
        readOnly={readOnly}
        onChange={(operatories) => change({ operatories: operatories ?? [] })}
      />
      <Some
        label="Appointments block a time"
        all="In their own operatory only"
        hint="Others too, where one provider works every chair"
        things="operatories"
        choices={choices.operatories}
        value={draft.busy}
        readOnly={readOnly}
        onChange={(busy) => change({ busy })}
      />
      <Some
        label="Blockouts that block a time"
        all="Every blockout"
        things="types"
        choices={choices.blockouts}
        value={draft.blockouts}
        readOnly={readOnly}
        onChange={(blockouts) => change({ blockouts })}
      />
    </div>
  );
}

export function VisitTypes({ draft, choices, readOnly, change }: PartProps) {
  const nameOf = (type: number) => choices.types.find(({ value }) => value === type)?.text ?? "Choose a type";
  const put = (row: Visit, more: Partial<Visit>) =>
    change({ visits: draft.visits.map((one) => (one.key === row.key ? { ...one, ...more } : one)) });
  return (
    <Several
      rows={draft.visits}
      one="visit type"
      textOf={(row) => `${row.label.trim() || nameOf(row.type)}${row.isFirst ? ", first" : ""}`}
      readOnly={readOnly}
      onAdd={(key) => change({ visits: [...draft.visits, newVisit(key, draft.who)] })}
      onRemove={(row) => change({ visits: draft.visits.filter((one) => one !== row) })}
    >
      {(row) => (
        <>
          <PickField
            label="Appointment type"
            none="Choose one"
            showHidden="Show hidden"
            readOnly={readOnly}
            value={row.type || null}
            choices={choices.types}
            onChange={(type) => put(row, { type: type ?? 0 })}
          />
          <TextField
            label="Name patients see"
            hint="Blank: the appointment type's name"
            maxLength={100}
            readOnly={readOnly}
            value={row.label}
            onChange={(label) => put(row, { label })}
          />
          <NoteField
            label="Description"
            rows={2}
            readOnly={readOnly}
            value={row.description}
            onChange={(description) => put(row, { description: description.slice(0, 500) })}
          />
          <Who value={row.who} readOnly={readOnly} onChange={(who) => put(row, { who })} />
          <ChoiceField
            label="Patients may"
            readOnly={readOnly}
            value={row.mode}
            choices={[
              { value: "Book", text: "Book a time" },
              { value: "Request", text: "Request a time" },
              { value: "Both", text: "Book or request" },
            ]}
            onChange={(mode) => put(row, { mode })}
          />
          <CheckField
            label="Offered first"
            readOnly={readOnly}
            checked={row.isFirst}
            onChange={(isFirst) => put(row, { isFirst })}
          />
          <Some
            label="Operatories"
            all="All of the rule set's"
            things="operatories"
            choices={choices.operatories}
            value={row.operatories}
            readOnly={readOnly}
            onChange={(operatories) => put(row, { operatories })}
          />
          <Some
            label="Providers"
            all="Any provider scheduled"
            things="providers"
            choices={choices.providers}
            value={row.providers}
            readOnly={readOnly}
            onChange={(providers) => put(row, { providers })}
          />
        </>
      )}
    </Several>
  );
}

export function Hours({ draft, readOnly, change }: PartProps) {
  const put = (day: Weekday, more: Partial<Day>) =>
    change({ days: { ...draft.days, [day]: { ...draft.days[day], ...more } } });
  const field = (day: Weekday, name: "open" | "close" | "latest" | "breaks", label: string, letters: number) => (
    <TextField
      label={`${label}, ${day}`}
      labelHidden
      letters={letters}
      readOnly={readOnly}
      value={draft.days[day][name]}
      onChange={(text) => put(day, { [name]: text })}
    />
  );
  return (
    <div className={styles.stack}>
      <div className={styles.hours}>
        <div aria-hidden="true">
          {["Open on", "Open", "Close", "Latest start", "Breaks"].map((head) => (
            <span key={head}>{head}</span>
          ))}
        </div>
        {weekdays.map((day) => (
          <div key={day}>
            <CheckField
              label={day}
              readOnly={readOnly}
              checked={draft.days[day].isOpen}
              onChange={(isOpen) => put(day, { isOpen })}
            />
            {draft.days[day].isOpen ? (
              <>
                {field(day, "open", "Open", 6)}
                {field(day, "close", "Close", 6)}
                {field(day, "latest", "Latest start", 6)}
                {field(day, "breaks", "Breaks", 14)}
              </>
            ) : (
              <span className={styles.quiet}>closed</span>
            )}
          </div>
        ))}
      </div>
      <p className={styles.quiet}>
        Times are the practice's, HH:MM. No visit starts before Open, and every visit ends by Close. Latest start: no
        visit starts after it; blank is any time that ends by Close. Breaks: 12:00-13:00, with commas between them.
      </p>
    </div>
  );
}

export function Booking({ draft, readOnly, change }: PartProps) {
  return (
    <div className={styles.stack}>
      <Fields>
        <TextField
          label="Times are offered every"
          hint="h:mm, from the hour"
          readOnly={readOnly}
          value={draft.step}
          onChange={(step) => change({ step })}
        />
        <TextField
          label="Least notice"
          hint="h:mm before the visit"
          readOnly={readOnly}
          value={draft.notice}
          onChange={(notice) => change({ notice })}
        />
        <TextField
          label="Last bookable day"
          hint="Days ahead, 1 to 730"
          inputMode="numeric"
          readOnly={readOnly}
          value={draft.daysAhead}
          onChange={(daysAhead) => change({ daysAhead })}
        />
        <TextField
          label="Appointments a patient may hold"
          hint="At most, from today on; blank: no limit"
          inputMode="numeric"
          readOnly={readOnly}
          value={draft.mostHeld}
          onChange={(mostHeld) => change({ mostHeld })}
        />
      </Fields>
      <SwitchField
        label="Pack the day, so online bookings leave no gap too short to use"
        why={why(readOnly)}
        checked={draft.isPacked}
        onChange={(isPacked) => change({ isPacked })}
      />
      {draft.isPacked && (
        <>
          <Fields>
            <TextField
              label="Gaps not allowed: from"
              hint="h:mm"
              readOnly={readOnly}
              value={draft.gapFrom}
              onChange={(gapFrom) => change({ gapFrom })}
            />
            <TextField
              label="To shorter than"
              hint="h:mm"
              readOnly={readOnly}
              value={draft.gapTo}
              onChange={(gapTo) => change({ gapTo })}
            />
          </Fields>
          <SwitchField
            label="On a day with no appointments, offer only times next to the day's start, a break or its end"
            why={why(readOnly)}
            checked={draft.onlyAtWalls}
            onChange={(onlyAtWalls) => change({ onlyAtWalls })}
          />
        </>
      )}
    </div>
  );
}

export const Statuses = ({ draft, choices, readOnly, change }: PartProps) => (
  <div className={styles.stack}>
    <p className={styles.quiet}>
      The confirmation status an online booking gets, by who booked it, and the one a patient's own confirmation sets.
    </p>
    <Fields>
      {statusKinds.map(([name, text]) => (
        <One
          key={name}
          label={text}
          choices={choices.statuses}
          value={draft.statuses[name]}
          readOnly={readOnly}
          onChange={(value) => change({ statuses: { ...draft.statuses, [name]: value } })}
        />
      ))}
    </Fields>
  </div>
);

export function Cancellation({ draft, choices, readOnly, change }: PartProps) {
  return (
    <div className={styles.stack}>
      <SwitchField
        label="Patients may cancel online"
        why={why(readOnly)}
        checked={draft.mayCancel}
        onChange={(mayCancel) => change({ mayCancel })}
      />
      <h3>Late</h3>
      <ChoiceField
        label="A cancellation is late"
        readOnly={readOnly}
        value={draft.window === null ? 0 : 1}
        choices={[
          { value: 0, text: "Less than the practice's broken appointment interval before the visit" },
          { value: 1, text: "Less than this before the visit" },
        ]}
        onChange={(next) => change({ window: next === 0 ? null : "24:00" })}
      />
      {draft.window !== null && (
        <TextField
          label="Less than"
          hint="h:mm before the visit"
          letters={8}
          readOnly={readOnly}
          value={draft.window}
          onChange={(window) => change({ window })}
        />
      )}
      <SwitchField
        label="An appointment booked inside that time is never late"
        why={why(readOnly)}
        checked={draft.isExempt}
        onChange={(isExempt) => change({ isExempt })}
      />
      <SwitchField
        label="Moving an appointment inside that time counts as late"
        why={why(readOnly)}
        checked={draft.movingIsLate}
        onChange={(movingIsLate) => change({ movingIsLate })}
      />
      <h3>Late fee</h3>
      <CodesField
        label="Procedure code"
        hint="A late cancellation has the code planned on the patient's account; blank: no late fee"
        codes={choices.codes}
        value={draft.feeCode ? [draft.feeCode] : []}
        isOne
        readOnly={readOnly}
        onChange={([feeCode = ""]) => change({ feeCode })}
      />
      <ChoiceField
        label="Charged as"
        readOnly={readOnly}
        value={draft.feeMode}
        choices={[
          { value: "PerHourOfVisit", text: "The code's fee per hour of the visit" },
          { value: "Flat", text: "The code's fee, once" },
        ]}
        onChange={(feeMode) => change({ feeMode })}
      />
      <SwitchField
        label="Record an on-time cancellation with the code, at no charge"
        why={why(readOnly)}
        checked={draft.recordsOnTime}
        onChange={(recordsOnTime) => change({ recordsOnTime })}
      />
    </div>
  );
}

export function Requests({ draft, choices, readOnly, change }: PartProps) {
  const put = (row: Reason, more: Partial<Reason>) =>
    change({ reasons: draft.reasons.map((one) => (one.key === row.key ? { ...one, ...more } : one)) });
  return (
    <div className={styles.stack}>
      <p className={styles.quiet}>
        A request always files a task in this list, since a person chooses the time. Preferred times are checked as
        visits of this length.
      </p>
      <Fields>
        <One
          label="Task list"
          choices={choices.taskLists}
          value={draft.requestList}
          readOnly={readOnly}
          onChange={(requestList) => change({ requestList })}
        />
        <One
          label="Priority"
          choices={choices.priorities}
          value={draft.requestPriority}
          readOnly={readOnly}
          onChange={(requestPriority) => change({ requestPriority })}
        />
        <TextField
          label="Length checked"
          hint="h:mm"
          readOnly={readOnly}
          value={draft.requestLength}
          onChange={(requestLength) => change({ requestLength })}
        />
        <TextField
          label="Recall hold"
          hint="Days, 0 to 365"
          inputMode="numeric"
          readOnly={readOnly}
          value={draft.recallHold}
          onChange={(recallHold) => change({ recallHold })}
        />
      </Fields>
      <h3>Reasons a patient may give</h3>
      <Several
        rows={draft.reasons}
        one="reason"
        textOf={({ reason }) => reason || "New reason"}
        readOnly={readOnly}
        onAdd={(key) => change({ reasons: [...draft.reasons, { key, reason: "", type: 0, needsProcedures: false }] })}
        onRemove={(row) => change({ reasons: draft.reasons.filter((one) => one !== row) })}
      >
        {(row) => (
          <>
            <TextField
              label="Reason"
              maxLength={100}
              readOnly={readOnly}
              value={row.reason}
              onChange={(reason) => put(row, { reason })}
            />
            <PickField
              label="Visit type"
              none="Choose one"
              showHidden="Show hidden"
              readOnly={readOnly}
              value={row.type || null}
              choices={choices.types}
              onChange={(type) => put(row, { type: type ?? 0 })}
            />
            <CheckField
              label="The patient picks planned procedures"
              readOnly={readOnly}
              checked={row.needsProcedures}
              onChange={(needsProcedures) => put(row, { needsProcedures })}
            />
          </>
        )}
      </Several>
      <h3>Waitlist</h3>
      <SwitchField
        label="Patients may ask for an earlier time"
        why={why(readOnly)}
        checked={draft.hasWaitlist}
        onChange={(hasWaitlist) => change({ hasWaitlist })}
      />
      <TextField
        label="Flag as ASAP only appointments more than so many days out"
        inputMode="numeric"
        letters={6}
        readOnly={readOnly}
        value={draft.daysOut}
        onChange={(daysOut) => change({ daysOut })}
      />
    </div>
  );
}

export const StaffTasks = ({ draft, choices, readOnly, change }: PartProps) => (
  <div className={styles.stack}>
    <p className={styles.quiet}>
      A task for staff when a patient books, cancels or asks for an earlier time online. Only what patients do files a
      task: a booking or cancellation by staff files none.
    </p>
    <One
      label="Task list"
      hint="None: a task is filed only in a list of its own"
      choices={choices.taskLists}
      value={draft.taskList}
      readOnly={readOnly}
      onChange={(taskList) => change({ taskList })}
    />
    <fieldset className={styles.marks}>
      <legend>A task when a patient</legend>
      {taskKinds.map(([name, text]) => (
        <CheckField
          key={name}
          label={text}
          readOnly={readOnly}
          checked={draft.tasks[name]}
          onChange={(isOn) => change({ tasks: { ...draft.tasks, [name]: isOn } })}
        />
      ))}
    </fieldset>
    <h3>A list of its own</h3>
    <Fields>
      {listKinds.map(([name, text]) => (
        <One
          key={name}
          label={text}
          choices={choices.taskLists}
          value={draft.taskLists[name]}
          readOnly={readOnly}
          onChange={(value) => change({ taskLists: { ...draft.taskLists, [name]: value } })}
        />
      ))}
    </Fields>
  </div>
);

const partsOfDay = [
  ["Morning", "Mornings"],
  ["Afternoon", "Afternoons"],
  ["Evening", "Evenings"],
] as const;

export function Releases({ draft, choices, readOnly, change }: PartProps) {
  const put = (row: AutoRule, more: Partial<AutoRule>) =>
    change({ autoRules: draft.autoRules.map((one) => (one.key === row.key ? { ...one, ...more } : one)) });
  const onOff = (name: "reopens" | "tellsStaffSchedule" | "tellsSignature" | "tasksExpired", label: string) => (
    <SwitchField
      label={label}
      why={why(readOnly)}
      checked={draft[name]}
      onChange={(isOn) => change({ [name]: isOn })}
    />
  );
  return (
    <div className={styles.stack}>
      <SwitchField
        label="Providers' releases are on"
        hint="Off: releases can be made, but offer no times and send nothing"
        why={why(readOnly)}
        checked={draft.releases}
        onChange={(releases) => change({ releases })}
      />
      <Fields>
        <TextField
          label="A release stays open for"
          hint="Days, 1 to 365"
          inputMode="numeric"
          readOnly={readOnly}
          value={draft.releaseDays}
          onChange={(releaseDays) => change({ releaseDays })}
        />
        <TextField
          label="Soon means within"
          hint="Days, 1 to 90"
          inputMode="numeric"
          readOnly={readOnly}
          value={draft.soonDays}
          onChange={(soonDays) => change({ soonDays })}
        />
        <One
          label="Options all taken: task in"
          hint="For a provider with no user; None: the list of Staff tasks"
          choices={choices.taskLists}
          value={draft.exhaustedList}
          readOnly={readOnly}
          onChange={(exhaustedList) => change({ exhaustedList })}
        />
      </Fields>
      {onOff("tellsStaffSchedule", "Tell the patient of a staff release, inviting their times")}
      {onOff("tellsSignature", "Tell the patient once when a release waits for their signature")}
      {onOff("tasksExpired", "A task to call the patient when a release expires unbooked")}
      {onOff("reopens", "Open a booked release again when its visit is cancelled")}
      <h3>Automatic rules</h3>
      <p className={styles.quiet}>
        A rule releases routine work with no one deciding: a planned appointment, or signed treatment no appointment
        holds, whose procedures the rule's codes all cover, is released with the rule's values.
      </p>
      <Several
        rows={draft.autoRules}
        one="rule"
        textOf={({ name, isOn }) => `${name || "New rule"}${isOn ? "" : ", off"}`}
        readOnly={readOnly}
        onAdd={(key) => change({ autoRules: [...draft.autoRules, newAutoRule(key)] })}
        onRemove={(row) => change({ autoRules: draft.autoRules.filter((one) => one !== row) })}
      >
        {(row) => (
          <>
            <TextField
              label="Name"
              maxLength={60}
              readOnly={readOnly}
              value={row.name}
              onChange={(name) => put(row, { name })}
            />
            <CheckField label="On" readOnly={readOnly} checked={row.isOn} onChange={(isOn) => put(row, { isOn })} />
            <TextField
              label="Codes"
              hint="Codes or ranges: EX110, EX140-EX394"
              readOnly={readOnly}
              value={row.codes}
              onChange={(codes) => put(row, { codes })}
            />
            <ChoiceField
              label="Scheduling"
              readOnly={readOnly}
              value={row.mode}
              choices={[
                { value: "SelfSchedule", text: "Patient books online" },
                { value: "StaffSchedule", text: "Staff schedule it" },
              ]}
              onChange={(mode) => put(row, { mode })}
            />
            <Fields>
              <TextField
                label="Latest date"
                hint="Days; blank: the provider's, else the rule set's"
                inputMode="numeric"
                readOnly={readOnly}
                value={row.latestDays}
                onChange={(latestDays) => put(row, { latestDays })}
              />
              <TextField
                label="Longest visit"
                hint="Minutes, 10 to 600"
                inputMode="numeric"
                readOnly={readOnly}
                value={row.minutes}
                onChange={(minutes) => put(row, { minutes })}
              />
            </Fields>
            <CheckField
              label="Times and operatories from the provider's defaults"
              readOnly={readOnly}
              checked={row.hasPreset}
              onChange={(hasPreset) => put(row, { hasPreset })}
            />
            {!row.hasPreset && (
              <TextField
                label="Times"
                hint="Mo-Fr 08:00-12:00; Sa 09:00-12:00. Blank: any time in the provider's schedule"
                readOnly={readOnly}
                value={row.times}
                onChange={(times) => put(row, { times })}
              />
            )}
            <ChoiceField
              label="Urgency"
              readOnly={readOnly}
              value={row.urgency}
              choices={[
                { value: "Routine", text: "Routine" },
                { value: "Soon", text: "Soon" },
                { value: "Asap", text: "ASAP" },
                ...(row.urgency === "ByDate" ? [{ value: "ByDate" as const, text: "By a date" }] : []),
              ]}
              onChange={(urgency) => put(row, { urgency })}
            />
            <fieldset className={styles.marks}>
              <legend>Only</legend>
              {partsOfDay.map(([value, text]) => (
                <CheckField
                  key={value}
                  label={text}
                  readOnly={readOnly}
                  checked={row.parts.includes(value)}
                  onChange={(isOn) =>
                    put(row, {
                      parts: partsOfDay
                        .map(([one]) => one)
                        .filter((one) => (one === value ? isOn : row.parts.includes(one))),
                    })
                  }
                />
              ))}
            </fieldset>
            <CheckField
              label="Needs an assistant"
              readOnly={readOnly}
              checked={row.needsAssistant}
              onChange={(needsAssistant) => put(row, { needsAssistant })}
            />
            <CheckField
              label="With the next hygiene visit where possible"
              readOnly={readOnly}
              checked={row.withRecall}
              onChange={(withRecall) => put(row, { withRecall })}
            />
          </>
        )}
      </Several>
    </div>
  );
}
