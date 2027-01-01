// SPDX-License-Identifier: AGPL-3.0-or-later
// One appointment as a whole (Edit Appointment of the Windows app): a page for one that is stored, and a panel beside the book for a new one.
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useClinics } from "../../../app/clinics";
import { useNow } from "../../../app/clock";
import { defsOf, isPrefOn } from "../../../app/lists";
import { worksIn } from "../../../app/providers";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button, blockedText } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { ColorField } from "../../../ui/ColorField";
import { fromArgb, toArgb } from "../../../ui/colors";
import { useAsk } from "../../../ui/Dialog";
import { type Day, dayWords, shortDate, timeText, useToday } from "../../../ui/dates";
import { CheckField, Fields, NoteField, TextField } from "../../../ui/Field";
import { type Choice, PickField } from "../../../ui/PickField";
import { TimeField } from "../../../ui/TimeField";
import { colorOfProvider } from "../book/answers";
import { Communication, Lab, Money, Observations, OwnFields, PatientFacts, Requirements, Scheduling } from "./cards";
import { type EditLists, isNote, ofType, timeFor, times, type Window } from "./draft";
import styles from "./Edit.module.css";
import { Procedures, useAddProcedures } from "./Procedures";
import { TimeBar } from "./TimeBar";
import type { Edit } from "./useEdit";

export interface Parts {
  main: ReactNode;
  side: ReactNode;
}

/** When and where: "Today, 9:00 – 9:50 AM, Op 2". */
export function whenText(edit: Edit, operatory: string | undefined, today: Day): string {
  const { day, start } = edit;
  if (day === null || start === null) return "Without a time yet";
  const length = edit.form.mine.Pattern.length * 5;
  const words = dayWords(day, today);
  const date = words === "Today" ? words : shortDate(day);
  return [`${date}, ${timeText(start, { isShort: true })} – ${timeText(start + length)}`, operatory]
    .filter(Boolean)
    .join(", ");
}

export function EditAppointment({
  edit,
  window,
  lists,
  blocked,
  status,
  layout,
}: {
  edit: Edit;
  window: Window;
  lists: EditLists;
  /** Why nothing may be changed. */
  blocked: Blocked;
  /** Of one that is stored: how far it is, and what can be done with it. */
  status?: ReactNode;
  layout: (parts: Parts) => ReactNode;
}) {
  const { form, day, start, AptNum } = edit;
  const { mine, faults } = form;
  const today = useToday();
  const now = useNow();
  const ask = useAsk();
  const add = useAddProcedures(edit, window.Procedures, lists);
  const [hasMore, setMore] = useState(false);
  const isOnlyNote = isNote(mine.AptStatus);
  const isPlanned = mine.AptStatus === "Planned";
  const locked = blockedText(blocked);
  const readOnly = locked !== undefined;
  const clinics = useClinics(lists);
  /** As it is stored: an appointment of another clinic keeps it. */
  const stands = window.Appointment?.ClinicNum;
  const operatory = lists.Operatories.find(
    (one) => one.OperatoryNum === (window.Appointment?.Op ?? edit.operatory),
  )?.OpName;

  const providers = (own: number | null): Choice<number>[] =>
    lists.Providers.filter(
      (one) => one.ProvNum === own || (!one.IsHidden && worksIn(mine.ClinicNum ?? 0, one.ProvNum, lists)),
    ).map((one) => ({
      value: one.ProvNum,
      text: [one.LName, one.FName].filter(Boolean).join(", "),
      short: one.Abbr,
      color: fromArgb(one.ProvColor) ?? undefined,
    }));
  const colorOf = (number: number | null) => fromArgb(colorOfProvider(lists.Providers, number)) ?? "#8492aa";
  const [main, second] = mine.IsHygiene ? [mine.ProvHyg, mine.ProvNum] : [mine.ProvNum, mine.ProvHyg];

  const setType = async (number: number | null) => {
    const type = lists.AppointmentTypes.find((one) => one.AppointmentTypeNum === number);
    if (!type || isOnlyNote) {
      form.set({ AppointmentTypeNum: number });
      return;
    }
    const taken = ofType(type, mine, window.Procedures, AptNum, lists.ProcedureCodes);
    if (
      taken?.isDetaching &&
      isPrefOn(lists.Prefs, "AppointmentTypeShowWarning") &&
      !(await ask({
        title: "Change the procedures too?",
        text: "Selecting this appointment type will dissociate the current procedures from this appointment and attach the procedures defined for this appointment type. Do you want to continue?",
        yes: "Continue",
      }))
    )
      return;
    const change = {
      AppointmentTypeNum: type.AppointmentTypeNum,
      ColorOverride: type.AppointmentTypeColor,
      ...(taken && { procedures: taken.on }),
      // The type's own time stays, whatever is ticked afterwards.
      ...(type.Pattern && { Pattern: type.Pattern, TimeLocked: true }),
    };
    if (taken && taken.missing.length > 0) {
      const why = blockedText(add.blocked);
      // What the patient lacks is planned now. Can't it be, nothing is changed by half.
      if (why) form.say(`This type needs procedures that aren't planned yet. ${why}`);
      else
        await add.run(
          taken.missing.map((CodeNum) => ({ CodeNum })),
          change,
        );
      return;
    }
    if (type.Pattern || !taken) form.set(change);
    else edit.setWith(change, window.Procedures, true);
  };

  // With the setting for it a new one begins with the question of which type it is.
  const typeField = useRef<HTMLDivElement>(null);
  const isNew = window.Appointment === undefined;
  const asksType = isNew && !isOnlyNote && isPrefOn(lists.Prefs, "AppointmentTypeShowPrompt");
  useEffect(() => {
    if (asksType) typeField.current?.querySelector<HTMLElement>("button, input")?.focus();
  }, [asksType]);

  const defined = (category: "RecallUnschedStatus" | "ApptConfirmed"): Choice<number>[] =>
    defsOf(lists.Defs, category, { withHidden: true }).map((one) => ({
      value: one.DefNum,
      text: one.ItemName,
      isHidden: one.IsHidden,
      ...(category === "ApptConfirmed" && { color: fromArgb(one.ItemColor) ?? undefined }),
    }));
  const type = (
    <div ref={typeField}>
      <PickField
        label="Appointment Type"
        none="None"
        canBeNone
        value={mine.AppointmentTypeNum}
        choices={lists.AppointmentTypes.map((one) => ({
          value: one.AppointmentTypeNum,
          text: one.AppointmentTypeName,
          color: fromArgb(one.AppointmentTypeColor) ?? undefined,
          isHidden: one.IsHidden,
        }))}
        readOnly={readOnly}
        onChange={(number) => void setType(number)}
      />
    </div>
  );

  const first = (
    <Card title={whenText(edit, operatory, today)} actions={status}>
      {locked && <Bar kind="info">{locked}</Bar>}
      {!isOnlyNote && (
        <>
          <Fields>
            <PickField
              label="Confirmed"
              value={mine.Confirmed}
              none="None"
              choices={defined("ApptConfirmed")}
              readOnly={readOnly || edit.confirming !== undefined}
              {...(edit.confirming && { hint: edit.confirming })}
              onChange={(Confirmed) => form.set({ Confirmed, ...timeFor(Confirmed, mine, lists.Prefs, now.minutes) })}
            />
            <CheckField
              label="ASAP"
              checked={mine.isAsap}
              readOnly={readOnly}
              onChange={(isAsap) => form.set({ isAsap })}
            />
          </Fields>
          {!isPlanned && start !== null && (
            <Fields columns={4}>
              {times.map(([name, , label]) => (
                <TimeField
                  key={name}
                  label={label}
                  value={mine[name]}
                  step={5}
                  {...(day === today && { now: now.minutes })}
                  readOnly={readOnly}
                  fault={faults[name]}
                  onChange={form.take(name)}
                />
              ))}
            </Fields>
          )}
        </>
      )}
    </Card>
  );
  const noteName = isOnlyNote ? "Patient note" : "Appointment note";
  const note = (
    <Card title={noteName} icon="edit">
      <NoteField
        kind="Appointment"
        label={noteName}
        labelHidden
        rows={4}
        value={mine.Note}
        readOnly={readOnly}
        onChange={form.take("Note")}
      />
    </Card>
  );
  const resizing = locked ?? (edit.mayResize ? undefined : 'You need the permission "Resize Appointment".');
  const who = (
    <Card title="Who and how long" icon="clock">
      <Fields>
        <PickField
          label="Provider"
          value={mine.ProvNum}
          choices={providers(mine.ProvNum)}
          readOnly={readOnly}
          fault={faults.ProvNum}
          onChange={(ProvNum) => edit.setWith({ ProvNum })}
        />
        <PickField
          label="Hygienist"
          none="None"
          canBeNone
          value={mine.ProvHyg}
          choices={providers(mine.ProvHyg)}
          readOnly={readOnly}
          onChange={(ProvHyg) => edit.setWith({ ProvHyg })}
        />
        <PickField
          label="Assistant"
          none="None"
          canBeNone
          value={mine.Assistant}
          choices={lists.Employees.map((one) => ({
            value: one.EmployeeNum,
            text: [one.FName, one.LName].filter(Boolean).join(" "),
            isHidden: one.IsHidden,
          }))}
          readOnly={readOnly}
          onChange={form.take("Assistant")}
        />
        {!isOnlyNote && type}
      </Fields>
      <TimeBar
        label="Time"
        pattern={mine.Pattern}
        step={edit.step}
        color={colorOf(main)}
        fault={faults.Pattern}
        why={resizing}
        readOnly={readOnly}
        onChange={(Pattern) =>
          form.set({ Pattern, TimeLocked: true, PatternSecondary: fitted(mine.PatternSecondary, Pattern) })
        }
      />
      <div className={styles.checks}>
        <CheckField
          label="Time Locked"
          checked={mine.TimeLocked}
          readOnly={readOnly}
          onChange={(TimeLocked) => edit.setWith({ TimeLocked })}
        />
        <CheckField
          label="New Patient"
          checked={mine.IsNewPatient}
          readOnly={readOnly}
          onChange={form.take("IsNewPatient")}
        />
        <CheckField label="Is Hygiene" checked={mine.IsHygiene} readOnly={readOnly} onChange={form.take("IsHygiene")} />
      </div>
      <div>
        <Button kind="link" onPress={() => setMore(!hasMore)} aria={{ "aria-expanded": hasMore }}>
          {hasMore ? "Fewer fields" : "More fields"}
        </Button>
      </div>
      {hasMore && (
        <>
          <Fields>
            {clinics?.isOn && (
              <PickField
                label="Clinic"
                none="Unassigned"
                canBeNone={clinics.may(0) || !stands}
                value={mine.ClinicNum}
                choices={clinics.rows(stands).map((one) => ({
                  value: one.ClinicNum,
                  text: one.Description,
                  short: one.Abbr,
                  isHidden: one.IsHidden,
                }))}
                readOnly={readOnly}
                onChange={form.take("ClinicNum")}
              />
            )}
            <PickField
              label="Unscheduled Status"
              none="None"
              canBeNone
              value={mine.UnschedStatus}
              choices={defined("RecallUnschedStatus")}
              readOnly={readOnly}
              onChange={form.take("UnschedStatus")}
            />
            <div>
              <ColorField
                label="Color"
                value={fromArgb(mine.ColorOverride) ?? colorOf(main)}
                readOnly={readOnly}
                hint={mine.ColorOverride === 0 ? "The provider's" : undefined}
                onChange={(color) => form.set({ ColorOverride: toArgb(color) })}
              />
              {mine.ColorOverride !== 0 && !readOnly && (
                <Button kind="link" onPress={() => form.set({ ColorOverride: 0 })}>
                  Clear the color
                </Button>
              )}
            </div>
            <TextField
              label="Text in the time bar"
              value={mine.ProvBarText}
              readOnly={readOnly}
              maxLength={60}
              onChange={form.take("ProvBarText")}
            />
          </Fields>
          <CheckField
            label="Mirror: show it to the second provider too"
            checked={mine.IsMirrored}
            readOnly={readOnly}
            onChange={form.take("IsMirrored")}
          />
          <TimeBar
            label="Second provider"
            pattern={fitted(mine.PatternSecondary, mine.Pattern)}
            step={edit.step}
            color={colorOf(second)}
            hasLength={false}
            readOnly={readOnly}
            onChange={(PatternSecondary) => form.set({ PatternSecondary })}
          />
        </>
      )}
    </Card>
  );
  return layout({
    main: (
      <>
        {first}
        {!isOnlyNote && <Procedures edit={edit} procedures={sorted(window, lists)} lists={lists} blocked={blocked} />}
        {note}
        {!isNew && <Communication edit={edit} window={window} lists={lists} />}
      </>
    ),
    side: (
      <>
        {who}
        {!isOnlyNote && <Money edit={edit} window={window} lists={lists} readOnly={readOnly} />}
        {isPlanned && !isNew && <Scheduling AptNum={AptNum} others={window.OtherAppointments} />}
        {!isOnlyNote && !isNew && <Lab edit={edit} window={window} blocked={blocked} />}
        {!isOnlyNote && !isNew && <Requirements edit={edit} window={window} lists={lists} blocked={blocked} />}
        {!isOnlyNote && !isNew && <Observations edit={edit} window={window} lists={lists} blocked={blocked} />}
        <OwnFields edit={edit} window={window} lists={lists} />
        <PatientFacts window={window} lists={lists} />
      </>
    ),
  });
}

/** As long as the first provider's. */
const fitted = (second: string, pattern: string): string => second.slice(0, pattern.length).padEnd(pattern.length, "/");

const order = ["TP", "C", "EC", "EO", "R", "D", "Cn"];
/** ProcedureLogic.SortProcedures: by status, priority, tooth and code, and what hangs on another one below it. */
function sorted({ Procedures: all }: Window, lists: EditLists) {
  const priority = new Map(defsOf(lists.Defs, "TxPriorities", { withHidden: true }).map((one, at) => [one.DefNum, at]));
  const keyOf = (one: Window["Procedures"][number]): readonly (number | string)[] => [
    order.indexOf(one.ProcStatus ?? "TP"),
    one.Priority ? (priority.get(one.Priority) ?? 999) : 1000,
    Number(one.ToothNum) || 99,
    lists.ProcedureCodes.find(({ CodeNum }) => CodeNum === one.CodeNum)?.ProcCode ?? "",
    one.ProcNum ?? 0,
  ];
  return all
    .filter((one) => !one.ProcNumLab || !all.some((each) => each.ProcNum === one.ProcNumLab))
    .map((one) => ({ one, key: keyOf(one) }))
    .toSorted((one, other) => {
      const at = one.key.findIndex((value, index) => value !== other.key[index]);
      return at < 0 ? 0 : (one.key[at] ?? 0) < (other.key[at] ?? 0) ? -1 : 1;
    })
    .flatMap(({ one }) => [one, ...all.filter((each) => each.ProcNumLab && each.ProcNumLab === one.ProcNum)]);
}
