// SPDX-License-Identifier: AGPL-3.0-or-later
// One appointment. The status is saved at once; all else can be read here and is changed in the Windows app until its turn comes.
import { useApi } from "../../../app/data";
import { prefOf, useLists } from "../../../app/lists";
import { Where } from "../../../app/NotBuilt";
import type { PanelProps } from "../../../app/panels";
import { nameOf } from "../../../app/patient";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { longDate } from "../../../ui/dates";
import { ChoiceField } from "../../../ui/Field";
import { showMoney, toCents } from "../../../ui/money";
import { Panel, Section } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import { hasTime, minutesOf, timeText } from "../book/answers";
import { useShows } from "../book/selected";
import { useSetStatus, useStatuses } from "../status";
import styles from "./appointment.module.css";

export default function AppointmentPanel({ inputs, onClose }: PanelProps<"appointment">) {
  if ("AptNum" in inputs) return <One key={inputs.AptNum} AptNum={inputs.AptNum} onClose={onClose} />;
  return (
    <Panel title="New appointment" onClose={onClose}>
      <Where id="appointment" isPart />
    </Panel>
  );
}

const steps = [
  { name: "Arrived", time: "DateTimeArrived", pref: "AppointmentTimeArrivedTrigger" },
  { name: "Seated", time: "DateTimeSeated", pref: "AppointmentTimeSeatedTrigger" },
  { name: "Dismissed", time: "DateTimeDismissed", pref: "AppointmentTimeDismissedTrigger" },
] as const;

const dollars = (amount: number) => showMoney(toCents(amount));

function One({ AptNum, onClose }: { AptNum: number; onClose: () => void }) {
  useShows(AptNum);
  const answer = useApi("getAppointmentEdit", { Path: { AptNum } });
  const { lists } = useLists("Operatories", "Providers", "Prefs", "ProcedureCodes");
  const statuses = useStatuses();
  const setStatus = useSetStatus();
  const { missing } = useRights();
  const window = answer.data?.data;
  const appointment = window?.Appointment;
  if (!window || !appointment || !lists) {
    const trouble = answer.error ? troubleOf(answer.error) : null;
    return (
      <Panel title="Appointment" onClose={onClose}>
        {trouble ? (
          <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
            <p>{trouble.text}</p>
          </Failed>
        ) : window && !appointment ? (
          <Bar kind="info">This appointment isn't there any more.</Bar>
        ) : (
          <Loading />
        )}
      </Panel>
    );
  }
  const { Patient: patient, Balances, PatientPortion } = window;
  const name = nameOf(patient);
  const time = appointment.AptDateTime;
  const start = minutesOf(time);
  const operatory = lists.Operatories.find((one) => one.OperatoryNum === appointment.Op)?.OpName;
  const provider = (number: number | null | undefined) => lists.Providers.find((one) => one.ProvNum === number)?.Abbr;
  const isNote = appointment.AptStatus === "PtNote" || appointment.AptStatus === "PtNoteCompleted";
  const now = statuses.of(appointment.Confirmed);
  const own = window.Procedures.filter((one) => one.AptNum === AptNum);
  const phones = [
    ["Home", patient.HmPhone],
    ["Work", patient.WkPhone],
    ["Cell", patient.WirelessPhone],
  ].filter(([, number]) => number);
  const needed = missing("ApptConfirmStatusEdit");
  const set = (number: number) => {
    const status = statuses.of(number);
    if (status && number !== appointment.Confirmed)
      void setStatus({ ...appointment, AptNum, hasProcedures: window.Procedures.length > 0 }, status, name);
  };
  return (
    <Panel
      title={`${name}${patient.AgeYears === null ? "" : ` · ${patient.AgeYears}`}`}
      about={[
        time && longDate(time.slice(0, 10)),
        time && `${timeText(start)} to ${timeText(start + (appointment.Pattern?.length ?? 0) * 5)}`,
        operatory,
      ]
        .filter(Boolean)
        .join(", ")}
      onClose={onClose}
    >
      {!isNote && (
        <div className={styles.status}>
          <ChoiceField
            label="Status"
            value={appointment.Confirmed ?? null}
            none={now?.name ?? "none"}
            choices={[
              ...statuses.all,
              ...(now && !statuses.all.some((one) => one.number === now.number) ? [now] : []),
            ].map((one) => ({
              value: one.number,
              text: one.name,
            }))}
            readOnly={needed.needs !== undefined}
            {...(needed.needs && { hint: `You need the permission "${needed.needs}".` })}
            onChange={set}
          />
          <div className={styles.steps}>
            {steps.map((step) => {
              // The practice says which status goes with it. Without one the time can't be set by a status.
              const number = Number(prefOf(lists.Prefs, step.pref));
              const at = appointment[step.time] ?? null;
              const isSet = hasTime(at);
              const why = statuses.of(number) ? undefined : `The practice has no status for "${step.name}".`;
              return (
                <Button
                  key={step.name}
                  pressed={isSet}
                  onPress={() => set(number)}
                  {...needed}
                  {...(!needed.needs && why && { why })}
                >
                  {isSet ? `${step.name} ${timeText(minutesOf(at), { isShort: true })}` : step.name}
                </Button>
              );
            })}
          </div>
        </div>
      )}
      <Section title="Money">
        <dl className={styles.facts}>
          {Balances && <Fact name="Balance" text={dollars(Balances.EstBalance)} />}
          {Balances && <Fact name="Family" text={dollars(Balances.FamilyBalance)} />}
          {PatientPortion !== undefined && <Fact name="Estimated patient portion" text={dollars(PatientPortion)} />}
        </dl>
      </Section>
      <Section title="Appointment">
        <dl className={styles.facts}>
          <Fact name="Provider" text={provider(appointment.ProvNum)} />
          <Fact name="Hygienist" text={provider(appointment.ProvHyg)} />
          <Fact name="ASAP" text={appointment.Priority === "ASAP" ? "Yes" : undefined} />
          <Fact name="New patient" text={appointment.IsNewPatient ? "Yes" : undefined} />
          <Fact
            name="Insurance"
            text={[window.PatInsPlan1, window.PatInsPlan2].flatMap((one) => one?.CarrierName ?? []).join(", ")}
          />
          {phones.map(([kind = "", number]) => (
            <Fact key={kind} name={kind} text={number} />
          ))}
        </dl>
      </Section>
      {!isNote && (
        <Section title="Procedures">
          {own.length === 0 ? (
            <p>None.</p>
          ) : (
            <ul className={styles.procedures}>
              {own.map((one) => {
                const code = lists.ProcedureCodes.find(({ CodeNum }) => CodeNum === one.CodeNum);
                return (
                  <li key={one.ProcNum}>
                    <span>
                      {[code?.AbbrDesc || code?.Descript, one.ToothNum && `tooth ${one.ToothNum}`, one.Surf]
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                    <span>{dollars(one.ProcFee ?? 0)}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      )}
      {appointment.Note && (
        <Section title="Note">
          <p className={styles.note}>{appointment.Note}</p>
        </Section>
      )}
      <p className={styles.later}>All else about an appointment is changed in the Windows app for now.</p>
    </Panel>
  );
}

const Fact = ({ name, text }: { name: string; text: string | undefined }) =>
  text ? (
    <div>
      <dt>{name}</dt>
      <dd>{text}</dd>
    </div>
  ) : null;
