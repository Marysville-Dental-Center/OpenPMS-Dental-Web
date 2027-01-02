// SPDX-License-Identifier: AGPL-3.0-or-later
// One appointment, in few words: who, how far the visit is, and one button for what comes next. All else is on the appointment's own page.

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { Answer } from "../../../api/client";
import { useUrgentAlerts } from "../../../app/alertsShown";
import { CallButton } from "../../../app/call";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { isPrefOn, prefOf, useLists } from "../../../app/lists";
import { NotRead } from "../../../app/NotRead";
import { noKnownAllergies } from "../../../app/noAllergies";
import { type Alert, AlertsNotShown, useAlerts } from "../../../app/PatientAlerts";
import { useSidePanel } from "../../../app/panel";
import { type PanelProps, useOpenPanel } from "../../../app/panels";
import { nameOf, usePatient } from "../../../app/patient";
import { openingOf } from "../../../app/places";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button, blockedText } from "../../../ui/Button";
import { shortDate, timeText } from "../../../ui/dates";
import { Icon } from "../../../ui/Icon";
import { Mark } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { dollars } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import { menuOf } from "../act/menu";
import { subjectOf } from "../act/rules";
import { TasksPanel } from "../act/TasksPanel";
import { useActs } from "../act/useActs";
import { useCalls } from "../act/useCalls";
import { hasTime, minutesOf, type Period } from "../book/answers";
import { alertOf } from "../book/facts";
import { useReadyCount } from "../book/ready";
import { useMove, useShows } from "../book/selected";
import { ConfirmText } from "../confirm/ConfirmText";
import { NewAppointment } from "../edit/NewAppointment";
import { PayerLines } from "../payer/PayerLines";
import { plannedIn } from "../payer/words";
import { ReleasePanel } from "../release/ReleasePanel";
import { useSetStatus, useStatuses } from "../status";
import { gapOf } from "../worklist/gap";
import styles from "./appointment.module.css";

export default function AppointmentPanel({ inputs, onClose }: PanelProps<"appointment">) {
  // From the chart and the treatment plan: how a planned one gets its date.
  if ("AptNum" in inputs && inputs.opensAt === "Scheduling") return <ReleasePanel AptNum={inputs.AptNum} />;
  if ("AptNum" in inputs) return <One key={inputs.AptNum} AptNum={inputs.AptNum} onClose={onClose} />;
  return <NewAppointment key={inputs.PatNum} inputs={inputs} onClose={onClose} />;
}

const steps = [
  { name: "Arrived", next: "Mark as arrived", time: "DateTimeArrived", pref: "AppointmentTimeArrivedTrigger" },
  { name: "Seated", next: "Seat", time: "DateTimeSeated", pref: "AppointmentTimeSeatedTrigger" },
  { name: "Dismissed", next: "Dismiss", time: "DateTimeDismissed", pref: "AppointmentTimeDismissedTrigger" },
] as const;

/** What the book's own read has of the patient: whether there is an alert at all. */
function useDaysPatient(PatNum: number | null | undefined) {
  const memory = useQueryClient();
  const days = memory.getQueriesData<Answer<Period>>({ queryKey: ["getAppointmentPeriod"] });
  return days.map(([, day]) => day?.data.Patients?.find((one) => one.PatNum === PatNum)).find(Boolean);
}

function One({ AptNum, onClose }: { AptNum: number; onClose: () => void }) {
  useShows(AptNum);
  const router = useRouter();
  const { select } = usePatient();
  const answer = useApi("getAppointmentEdit", {
    Path: { AptNum },
    Query: { Parts: ["Balances", "EstPatientPortion", "LabCases"] },
  });
  const { lists } = useLists("Operatories", "Providers", "Prefs", "ProcedureCodes");
  const statuses = useStatuses();
  const setStatus = useSetStatus();
  const { missing } = useRights();
  const move = useMove();
  const acts = useActs();
  const callsOf = useCalls();
  const openPanel = useOpenPanel();
  const { open: openAny } = useSidePanel();
  const window = answer.data?.data;
  const appointment = window?.Appointment;
  const inDay = useDaysPatient(appointment?.PatNum);
  const known: readonly Alert[] = useUrgentAlerts(appointment?.PatNum ?? null);
  const { alerts, hasNoAllergies, problems, isAllowed, isRefused, isFailed, readAgain } = useAlerts(
    appointment?.PatNum ?? null,
  );
  const ready = useReadyCount(appointment?.PatNum ?? null, AptNum);
  if (!window || !appointment || !lists) {
    return (
      <Panel title="Appointment" isNarrow onClose={onClose}>
        {answer.error ? (
          <NotRead error={answer.error} onRetry={() => void answer.refetch()} />
        ) : window && !appointment ? (
          <Bar kind="info">This appointment isn't there any more.</Bar>
        ) : (
          <Loading />
        )}
      </Panel>
    );
  }
  const { Patient: patient, Balances, PatientPortion, LabCases = [] } = window;
  const name = nameOf(patient);
  const time = appointment.AptDateTime;
  const start = minutesOf(time);
  const operatory = lists.Operatories.find((one) => one.OperatoryNum === appointment.Op)?.OpName;
  const provider = (number: number | null | undefined) => lists.Providers.find((one) => one.ProvNum === number)?.Abbr;
  const isNote = appointment.AptStatus === "PtNote" || appointment.AptStatus === "PtNoteCompleted";
  const own = window.Procedures.filter((one) => one.AptNum === AptNum);
  const subject = subjectOf(
    appointment,
    patient,
    own.map((one) => one.CodeNum ?? 0),
  );
  const phone = patient.WirelessPhone || patient.HmPhone || patient.WkPhone;
  const needed = missing("ApptConfirmStatusEdit");
  const set = (number: number) => {
    const status = statuses.of(number);
    if (status && number !== appointment.Confirmed)
      void setStatus({ ...appointment, AptNum, hasProcedures: window.Procedures.length > 0 }, status, name);
  };
  const way = steps.map((step) => {
    // The practice says which status goes with it. Without one the time can't be set by a status.
    const number = Number(prefOf(lists.Prefs, step.pref));
    const at = appointment[step.time] ?? null;
    const why = statuses.of(number) ? undefined : `The practice has no status for "${step.name}".`;
    return { ...step, number, at: hasTime(at) ? minutesOf(at) : null, why };
  });
  // The first one after the last that is done: who was seated without having been marked as arrived is dismissed next.
  const next = way.slice(way.findLastIndex((step) => step.at !== null) + 1)[0];
  const fees = own.reduce((sum, one) => sum + Math.round((one.ProcFee ?? 0) * 100), 0) / 100;
  const facts: readonly (readonly [name: string, value: ReactNode])[] = [
    [
      "Time",
      time &&
        `${timeText(start, { isShort: true })} – ${timeText(start + (appointment.Pattern?.length ?? 0) * 5)}${operatory ? `, ${operatory}` : ""}`,
    ],
    ["Date", time && shortDate(time.slice(0, 10))],
    ["Provider", provider(appointment.ProvNum)],
    ["Hygienist", provider(appointment.ProvHyg)],
    [
      "Procedures",
      own.length > 0 &&
        own.map((one) => {
          const code = lists.ProcedureCodes.find(({ CodeNum }) => CodeNum === one.CodeNum);
          return (
            <span key={one.ProcNum}>
              {[code?.AbbrDesc || code?.Descript, one.ToothNum && `#${one.ToothNum}`, one.Surf]
                .filter(Boolean)
                .join(" ")}
            </span>
          );
        }),
    ],
    ["Lab", LabCases.map(labText).join("; ")],
    ["Estimate", !isNote && own.length > 0 && dollars(fees)],
    ["Patient part", PatientPortion !== undefined && !isNote && dollars(PatientPortion)],
    ["Balance", Balances && dollars(Balances.EstBalance)],
    ["Family", Balances && Balances.FamilyBalance !== Balances.EstBalance && dollars(Balances.FamilyBalance)],
    ["Insurance", [window.PatInsPlan1, window.PatInsPlan2].flatMap((one) => one?.CarrierName ?? []).join(", ")],
    [
      "Before and after",
      ready > 0 && (
        <Link key="ready" to={`/patients/${patient.PatNum}/images`}>
          {`${ready} ready`}
        </Link>
      ),
    ],
    ["Note", appointment.Note],
  ];
  return (
    <Panel
      title={
        <Link to={openingOf(patient.PatNum)} className={styles.name}>
          {name}
        </Link>
      }
      about={[patient.AgeYears !== null && `${patient.AgeYears} years`, phone, `#${patient.PatNum}`]
        .filter(Boolean)
        .join(" · ")}
      isNarrow
      buttons={
        <>
          <Button onPress={() => router.history.push(`/appointments/${AptNum}`)}>Open</Button>
          <Button
            onPress={() =>
              void select(patient.PatNum).then(() => router.history.push(`/patients/${patient.PatNum}/chart`))
            }
            {...missing("ChartModule")}
          >
            Chart
          </Button>
          <Button
            onPress={() => move?.(AptNum)}
            {...missing("AppointmentMove")}
            {...(!move && { why: "It is moved in the appointment book." })}
          >
            Move
          </Button>
          <CallButton
            iconOnly
            who={name}
            numbers={[
              { name: "Mobile", number: patient.WirelessPhone },
              { name: "Home", number: patient.HmPhone },
              { name: "Work", number: patient.WkPhone },
            ]}
          />
          <MenuButton
            icon="more"
            iconOnly
            entries={menuOf(subject, acts, {
              onAppointments: () =>
                void select(patient.PatNum).then(() => router.history.push(`/patients/${patient.PatNum}/appointments`)),
              onTasks: () => void openAny(<TasksPanel one={subject} />, { name: `tasks ${AptNum}`, comesBack: true }),
              onOrtho: isPrefOn(lists.Prefs, "ApptModuleShowOrthoChartItem")
                ? () => void select(patient.PatNum).then(() => router.history.push(`/patients/${patient.PatNum}/ortho`))
                : undefined,
              onText: () => void openPanel("text-message", { PatNum: patient.PatNum }),
              onConfirmText: () =>
                void openAny(<ConfirmText AptNum={AptNum} />, { name: `confirm ${AptNum}`, comesBack: true }),
              texting: missing("TextMessageSend"),
              calls: callsOf(patient),
              gap: gapOf(appointment, router.history.push),
            })}
          >
            More for this appointment
          </MenuButton>
        </>
      }
      onClose={onClose}
    >
      <div className={styles.marks}>
        {appointment.AptStatus === "Broken" && <Mark kind="danger">Broken</Mark>}
        {appointment.AptStatus === "Complete" && <Mark kind="good">Complete</Mark>}
        {/* The names are for those who may read them; others learn that there is something. */}
        {!isAllowed && alertOf(inDay, false)?.mark === "+" && <Mark kind="danger">Medical alert</Mark>}
        {appointment.Priority === "ASAP" && <Mark kind="accent">ASAP</Mark>}
        {appointment.IsNewPatient && <Mark kind="accent">New patient</Mark>}
      </div>
      {(isAllowed || isRefused || known.length > 0) && (
        <div className={styles.alerts}>
          {(alerts ?? known).map((one) => (
            <p key={one.name} data-alert="">
              {one.name && <span>{one.name}</span>}
              <strong>{one.text}</strong>
            </p>
          ))}
          {hasNoAllergies && <p>{noKnownAllergies}</p>}
          {problems.length > 0 && (
            <p>
              <span>Problems</span>
              {problems.join(", ")}
            </p>
          )}
          {isRefused && <AlertsNotShown isBeside={known.length > 0} />}
          {isFailed && (
            <Button kind="danger" icon="warning" onPress={readAgain}>
              Alerts couldn't be read: try again
            </Button>
          )}
        </div>
      )}
      {!isNote && (
        <>
          <PickField
            label="Status"
            value={appointment.Confirmed ?? null}
            none="none"
            choices={statuses.every.map((one) => ({
              value: one.number,
              text: one.name,
              color: one.color,
              isHidden: one.isHidden,
            }))}
            readOnly={needed.needs !== undefined}
            {...(needed.needs && { hint: blockedText(needed) })}
            onChange={(number) => number !== null && set(number)}
          />
          <ol className={styles.steps}>
            {way.map(({ name: step, at }) => (
              <li key={step} className={at === null ? undefined : styles.done}>
                <i>{at !== null && <Icon name="check" />}</i>
                {step}
                {at !== null && <span>{timeText(at)}</span>}
              </li>
            ))}
          </ol>
          {next && appointment.AptStatus !== "Broken" && (
            <div className={styles.next}>
              <Button
                kind="primary"
                onPress={() => set(next.number)}
                {...needed}
                {...(!needed.needs && next.why && { why: next.why })}
              >
                {next.name === "Seated" && operatory ? `Seat in ${operatory}` : next.next}
              </Button>
            </div>
          )}
        </>
      )}
      <dl className={styles.facts}>
        {facts.map(
          ([name, value]) =>
            value && (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ),
        )}
      </dl>
      {!isNote && (
        <PayerLines
          PatNum={patient.PatNum}
          AptNum={AptNum}
          day={appointment.AptStatus === "UnschedList" ? null : (time?.slice(0, 10) ?? null)}
          isScheduled={appointment.AptStatus === "Scheduled"}
          procedures={plannedIn(window.Procedures, appointment, lists.ProcedureCodes)}
        />
      )}
    </Panel>
  );
}

function labText({
  DateTimeChecked,
  DateTimeRecd,
  DateTimeSent,
  DateTimeDue,
}: {
  DateTimeChecked: string | null;
  DateTimeRecd: string | null;
  DateTimeSent: string | null;
  DateTimeDue: string | null;
}): string {
  const day = (time: string | null) => shortDate(time?.slice(0, 10));
  if (DateTimeChecked) return `Checked ${day(DateTimeChecked)}`;
  if (DateTimeRecd) return `Received ${day(DateTimeRecd)}`;
  return [DateTimeSent ? "Sent" : "Not sent", DateTimeDue && `due ${day(DateTimeDue)}`].filter(Boolean).join(", ");
}
