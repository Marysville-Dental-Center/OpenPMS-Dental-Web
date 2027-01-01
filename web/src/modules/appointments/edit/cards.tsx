// SPDX-License-Identifier: AGPL-3.0-or-later
// What stands beside the fields of an appointment: money and insurance, the laboratory, the practice's own fields, and what was written and said.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { changedElsewhere, otherText } from "../../../app/begun";
import { useApi } from "../../../app/data";
import { type From, InPlace, InPlaceList, ReadOnly, type Sent } from "../../../app/fields/InPlace";
import { wordsFor } from "../../../app/form";
import { defsOf, prefOf, useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { nameOf } from "../../../app/patient";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { type Blocked, Button, blockedText } from "../../../ui/Button";
import { Card, Facts } from "../../../ui/Card";
import { dayWords, shortDate, timeText, useToday } from "../../../ui/dates";
import { CheckField, ChoiceField } from "../../../ui/Field";
import { dollars } from "../../../ui/money";
import { ActivityRow, LinkRow, Rows } from "../../../ui/Rows";
import { minutesOf } from "../book/answers";
import { PayerLines } from "../payer/PayerLines";
import { plannedIn } from "../payer/words";
import { ReleasePanel, useRelease } from "../release/ReleasePanel";
import { stateText } from "../release/rules";
import { screensOf } from "../saved";
import { type EditLists, isNote, numbersIn, sumsOf, type Window } from "./draft";
import styles from "./Edit.module.css";
import type { Edit } from "./useEdit";

const ofThen = new Set<Schemas["ApptStatus"]>(["Complete", "Broken", "PtNote", "PtNoteCompleted"]);

export function Money({
  edit,
  window,
  lists,
  readOnly,
}: {
  edit: Edit;
  window: Window;
  lists: EditLists;
  readOnly: boolean;
}) {
  const one = window.Appointment;
  const { mine } = edit.form;
  const { Balances, Procedures } = window;
  const { fee, portion } = sumsOf(Procedures, numbersIn(mine.procedures));
  // Of one that is done the plans that it had then, otherwise those that the patient has today.
  const isThen = window.Appointment !== undefined && ofThen.has(window.Appointment.AptStatus ?? "None");
  const [first, second] = isThen
    ? [window.ApptInsPlan1, window.ApptInsPlan2]
    : [window.PatInsPlan1, window.PatInsPlan2];
  const isOnlyNote = isNote(mine.AptStatus);
  const mayPick = isThen && !readOnly;
  return (
    <Card title="Money and insurance" icon="account">
      <Facts
        facts={[
          { name: "Balance", value: Balances && dollars(Balances.EstBalance) },
          {
            name: "Family Balance",
            value: Balances && Balances.FamilyBalance !== Balances.EstBalance && dollars(Balances.FamilyBalance),
          },
          { name: "Fee This Appt", value: !isOnlyNote && dollars(fee) },
          { name: "Est. Patient Portion", value: !isOnlyNote && dollars(portion) },
          ...(mayPick
            ? []
            : [
                { name: "Ins Plan 1", value: first?.CarrierName || "None" },
                { name: "Ins Plan 2", value: second?.CarrierName || "None" },
              ]),
        ]}
      />
      {mayPick && <PlanFields edit={edit} names={[first, second]} />}
      {window.HasInvalidPatPlans && (
        <p className={styles.quiet}>A coverage of the patient isn't shown, because its plan or subscription is gone.</p>
      )}
      {one?.AptNum !== undefined && !isOnlyNote && (
        <PayerLines
          PatNum={edit.PatNum}
          AptNum={one.AptNum}
          day={
            ["Planned", "UnschedList"].includes(one.AptStatus ?? "") ? null : (one.AptDateTime?.slice(0, 10) ?? null)
          }
          isScheduled={one.AptStatus === "Scheduled"}
          procedures={plannedIn(Procedures, one, lists.ProcedureCodes)}
          canAsk
        />
      )}
    </Card>
  );
}

/** Of a planned one: who gives it its date. */
export function Scheduling({ AptNum, others }: { AptNum: number; others: Window["OtherAppointments"] }) {
  const { open } = useSidePanel();
  const release = useRelease(AptNum, true);
  const booked = others.find((one) => one.AptNum === release?.BookedAptNum)?.AptDateTime?.slice(0, 10);
  return (
    <Card
      title="Scheduling"
      icon="appointments"
      actions={
        <Button
          kind="link"
          onPress={() => void open(<ReleasePanel AptNum={AptNum} />, { name: `release ${AptNum}`, keepsPage: true })}
        >
          Change
        </Button>
      }
    >
      <p>{stateText(release, booked) || "Not released"}</p>
    </Card>
  );
}

/** What one may want to know of the patient while one is at the appointment (Appointments.GetPatTable of the Windows app). */
export function PatientFacts({ window: { Patient: one }, lists }: { window: Window; lists: EditLists }) {
  const hasSites = prefOf(lists.Prefs, "EasyHidePublicHealth") !== "1";
  const sites = useLists("Sites").lists?.Sites;
  const site = hasSites && one.SiteNum && sites?.find(({ SiteNum }) => SiteNum === one.SiteNum)?.Description;
  const billing = defsOf(lists.Defs, "BillingTypes", { withHidden: true }).find(
    ({ DefNum }) => DefNum === one.BillingType,
  )?.ItemName;
  return (
    <Card title="Patient" icon="person">
      <Facts
        facts={[
          { name: "Birthdate", value: one.Birthdate && shortDate(one.Birthdate) },
          { name: "Home Phone", value: one.HmPhone },
          { name: "Work Phone", value: one.WkPhone },
          { name: "Wireless Phone", value: one.WirelessPhone },
          { name: "Credit Type", value: one.CreditType },
          { name: "Billing Type", value: billing },
          { name: "Address and Phone Notes", value: one.AddrNote },
          { name: "Site", value: site },
        ]}
      />
    </Card>
  );
}

/** Which plans one of the past had: of those that the patient or somebody of the family is covered by (FormInsPlanSelectFam). */
function PlanFields({
  edit,
  names,
}: {
  edit: Edit;
  /** As they are stored. Such a plan can be gone from the family by now. */
  names: readonly (Schemas["AppointmentEditPlan"] | null | undefined)[];
}) {
  const { mine, set } = edit.form;
  const answer = useApi("getInsPlansToChoose", { Path: { PatNum: edit.PatNum } });
  const found = new Map<number, string>();
  for (const one of names) if (one) found.set(one.PlanNum, one.CarrierName || `Plan ${one.PlanNum}`);
  for (const one of answer.data?.data?.InsSubs ?? [])
    if (!one.IsPlanGone)
      found.set(
        one.PlanNum,
        [
          one.CarrierName,
          !one.IsOfPatient && one.SubscriberName && nameOf(one.SubscriberName),
          one.DateTerm && `until ${shortDate(one.DateTerm)}`,
        ]
          .filter(Boolean)
          .join(", "),
      );
  return (["plan1", "plan2"] as const).map((field, at) => (
    <ChoiceField
      key={field}
      label={`Ins Plan ${at + 1}`}
      value={mine[field] ?? 0}
      choices={[{ value: 0, text: "None" }, ...[...found].map(([value, text]) => ({ value, text }))]}
      onChange={(value) => set({ [field]: value || null })}
    />
  ));
}

type Case = NonNullable<Window["LabCases"]>[number];
export function caseText({ DateTimeChecked, DateTimeRecd, DateTimeSent, DateTimeDue }: Case): string {
  if (DateTimeChecked) return "Quality Checked";
  if (DateTimeRecd) return "Received";
  const due = DateTimeDue && `Due: ${shortDate(DateTimeDue.slice(0, 10))} ${timeText(minutesOf(DateTimeDue))}`;
  return [DateTimeSent ? "Sent" : "Not Sent", due].filter(Boolean).join(", ");
}
export function Lab({ edit, window, blocked }: { edit: Edit; window: Window; blocked: Blocked }) {
  const openPanel = useOpenPanel();
  const { AptNum, PatNum } = edit;
  return (
    <Card
      title="Lab"
      icon="chain"
      actions={
        <Button
          onPress={() => void openPanel("lab-case", { PatNum, AptNum }, { keepsPage: true })}
          {...blocked}
          {...(AptNum === 0 && { why: "Save the appointment first." })}
        >
          Add
        </Button>
      }
    >
      {(window.LabCases ?? []).length === 0 ? (
        <p className={styles.quiet}>No lab case.</p>
      ) : (
        <Rows label="Lab cases">
          {(window.LabCases ?? []).map((one) => (
            <LinkRow
              key={one.LabCaseNum}
              icon="chain"
              title={one.Laboratory || "Laboratory not known"}
              about={caseText(one)}
              onOpen={() => void openPanel("lab-case", { LabCaseNum: one.LabCaseNum }, { keepsPage: true })}
            />
          ))}
        </Rows>
      )}
    </Card>
  );
}

/** Only in a dental school: what its students do in this appointment (FormApptEdit, Requirement). */
export function Requirements({
  edit,
  window,
  lists,
  blocked,
}: {
  edit: Edit;
  window: Window;
  lists: EditLists;
  blocked: Blocked;
}) {
  const openPanel = useOpenPanel();
  const { AptNum, PatNum } = edit;
  const all = window.Requirements ?? [];
  if (prefOf(lists.Prefs, "EasyHideDentalSchools") !== "0") return null;
  return (
    <Card
      title="Student requirements"
      icon="check"
      actions={
        <Button
          onPress={() => void openPanel("appointment-requirements", { PatNum, AptNum }, { keepsPage: true })}
          {...blocked}
          {...(AptNum === 0 && { why: "Save the appointment first." })}
        >
          Edit
        </Button>
      }
    >
      {all.length === 0 ? (
        <p className={styles.quiet}>None.</p>
      ) : (
        <ul>
          {all.map((one) => (
            <li key={one.ReqStudentNum}>{`${one.Descript}${one.DateCompleted ? ", completed" : ""}`}</li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Only with the EHR: what a public health agency is told of this visit (FormApptEdit, Obs). */
export function Observations({
  edit,
  window,
  lists,
  blocked,
}: {
  edit: Edit;
  window: Window;
  lists: EditLists;
  blocked: Blocked;
}) {
  const openPanel = useOpenPanel();
  const { AptNum, PatNum } = edit;
  if (prefOf(lists.Prefs, "ShowFeatureEhr") !== "1") return null;
  const ClinicNum = window.Appointment?.ClinicNum ?? null;
  return (
    <Card
      title="Syndromic observations"
      icon="chart"
      actions={
        <Button
          onPress={() => void openPanel("appointment-observations", { PatNum, AptNum, ClinicNum }, { keepsPage: true })}
          {...blocked}
          {...(AptNum === 0 && { why: "Save the appointment first." })}
        >
          Open
        </Button>
      }
    >
      <p className={styles.quiet}>What was seen in this visit, for a public health agency.</p>
    </Card>
  );
}

/** The practice's own fields. Each is saved by itself, at once, as in the Windows app. */
export function OwnFields({ edit, window, lists }: { edit: Edit; window: Window; lists: EditLists }) {
  const { missing } = useRights();
  if (window.ApptFields.length === 0) return null;
  const isStored = edit.AptNum > 0;
  const right = missing("AppointmentEdit");
  const why = isStored ? blockedText(right) : "Save the appointment first.";
  return (
    <Card title="Fields" icon="forms">
      {why && <p className={styles.quiet}>{why}</p>}
      <InPlaceList hasHint={!why}>
        {window.ApptFields.map(({ FieldName, FieldValue }) =>
          why ? (
            <ReadOnly key={FieldName} name={FieldName}>
              {FieldValue}
            </ReadOnly>
          ) : (
            <OwnField
              key={FieldName}
              AptNum={edit.AptNum}
              name={FieldName}
              value={FieldValue}
              list={lists.ApptFieldDefs.find((each) => each.FieldName === FieldName)}
            />
          ),
        )}
      </InPlaceList>
    </Card>
  );
}
function OwnField({
  AptNum,
  name,
  value,
  list,
}: {
  AptNum: number;
  name: string;
  value: string;
  list: EditLists["ApptFieldDefs"][number] | undefined;
}) {
  const memory = useQueryClient();
  const { save, isSaving } = useSave("setAppointmentField");
  const items = list?.FieldType === "PickList" ? list.PickList.split(/\r?\n/).filter(Boolean) : [];
  const onSend = async (FieldValue: string, { before }: From<null>): Promise<Sent> => {
    if (FieldValue === before) return { done: true };
    // The API takes no version for it, so it is looked at here: a colleague's value is seen before it is replaced.
    if (value !== before) return { done: false, fault: otherText(), error: changedElsewhere };
    const saved = await save(
      { Path: { AptNum }, Body: { FieldName: name, FieldValue } },
      { screens: screensOf(memory) },
    );
    return saved.ok ? { done: true } : { done: false, fault: wordsFor(saved.error) };
  };
  return (
    <InPlace
      name={name}
      version={null}
      type={list?.FieldType ?? "Text"}
      before={value}
      // One that the practice has taken off the list stays what it is.
      choices={value && !items.includes(value) ? [value, ...items] : items}
      isSaving={isSaving}
      onSend={onSend}
    />
  );
}

const first = (text: string) => text.split("\n", 1)[0]?.trim() ?? "";
export function Communication({ edit, window, lists }: { edit: Edit; window: Window; lists: EditLists }) {
  const today = useToday();
  const openPanel = useOpenPanel();
  const { missing } = useRights();
  const [hasAutomatic, setAutomatic] = useState(true);
  const [isAll, setAll] = useState(false);
  const isAutomatic = ({ CommType, CommSource }: NonNullable<Window["Comms"]>[number]) => {
    const kind = lists.Defs.find((one) => one.DefNum === CommType)?.ItemValue.toUpperCase();
    return Boolean(kind) && (CommSource !== "User" || kind === "FHIR");
  };
  const all = (window.Comms ?? []).filter((one) => hasAutomatic || !isAutomatic(one)).toReversed();
  const shown = isAll ? all : all.slice(0, 8);
  return (
    <Card
      title="Communication"
      icon="chat"
      actions={
        <>
          <CheckField label="Automated ones too" checked={hasAutomatic} onChange={setAutomatic} />
          <Button
            onPress={() => void openPanel("commlog", { PatNum: edit.PatNum }, { keepsPage: true })}
            {...missing("CommlogCreate")}
          >
            Commlog
          </Button>
        </>
      }
    >
      {all.length === 0 ? (
        <p className={styles.quiet}>Nothing was written or said yet.</p>
      ) : (
        <Rows label="Communication">
          {shown.map((one) => {
            const day = one.DateTime?.slice(0, 10) ?? "";
            const { CommlogNum, EmailMessageNum } = one;
            const text = isAutomatic(one) ? first(one.Text) : one.Text;
            return (
              <ActivityRow
                key={`${CommlogNum} ${EmailMessageNum}`}
                day={day && dayWords(day, today)}
                icon={EmailMessageNum ? "mail" : "chat"}
                title={
                  EmailMessageNum
                    ? "Email"
                    : lists.Defs.find((def) => def.DefNum === one.CommType)?.ItemName || "Commlog"
                }
                about={text}
                aside={one.DateTime ? timeText(minutesOf(one.DateTime)) : undefined}
                onOpen={() =>
                  void (CommlogNum
                    ? openPanel("commlog", { CommlogNum }, { keepsPage: true })
                    : EmailMessageNum && openPanel("email-compose", { EmailMessageNum }, { keepsPage: true }))
                }
              />
            );
          })}
        </Rows>
      )}
      {all.length > shown.length && (
        <Button kind="link" onPress={() => setAll(true)}>
          {`All ${all.length}`}
        </Button>
      )}
      {window.HasMoreComms && isAll && (
        <p className={styles.quiet}>Older ones are on the patient's page Communication.</p>
      )}
    </Card>
  );
}
