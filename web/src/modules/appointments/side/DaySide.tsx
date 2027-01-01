// SPDX-License-Identifier: AGPL-3.0-or-later
// The column beside the book: the waiting room, the day or the week in figures, who works. An opened appointment takes its place.
import type { ReactNode } from "react";
import { useNow } from "../../../app/clock";
import { Inside } from "../../../app/Inside";
import { defsOf } from "../../../app/lists";
import { useOpenPanel } from "../../../app/panels";
import { lettersOf, usePatient } from "../../../app/patient";
import { Button } from "../../../ui/Button";
import { type Day, timeText } from "../../../ui/dates";
import { Face, Mark } from "../../../ui/Mark";
import { dollars } from "../../../ui/money";
import type { Appointment, BookLists, Period } from "../book/answers";
import type { View } from "../book/view";
import styles from "./DaySide.module.css";
import { countsOf, hoursOf, isLong, labOut, productionOf, type Waiting, waitingOf } from "./figures";

const nobody: readonly never[] = [];
const whole = (amount: number) => dollars(Math.round(amount)).replace(/\.00$/, "");

export function DaySide({
  day,
  isWeek = false,
  period,
  view,
  lists,
  children,
}: {
  day: Day;
  /** The figures are those of all its days; who works stands beside a day alone. */
  isWeek?: boolean;
  period: Period;
  view: View;
  lists: BookLists;
  /** The pinboard, below the waiting room. */
  children: ReactNode;
}) {
  const appointments = (period.Appointments ?? nobody) as readonly Appointment[];
  const first = defsOf(lists.Defs, "ApptConfirmed")[0]?.DefNum;
  const { booked, unconfirmed } = countsOf(appointments, view, first);
  const production = productionOf(appointments, view, lists);
  const goal = period.ProductionGoal ?? 0;
  const lab = labOut(period.LabCases, view);
  const providers = hoursOf(
    period.Providers ?? nobody,
    (row) => lists.Providers.find((one) => one.ProvNum === row.ProvNum)?.Abbr ?? "",
  );
  const employees = hoursOf(
    period.Employees ?? nobody,
    (row) => lists.Employees.find((one) => one.EmployeeNum === row.EmployeeNum)?.FName ?? "",
  );
  const openPanel = useOpenPanel();
  const [clinic, ...others] = new Set(view.operatories.map((one) => one.ClinicNum));
  const ClinicNum = others.length === 0 ? clinic : undefined;
  return (
    <>
      <WaitingRoom day={day} rows={waitingOf(period.WaitingRoom ?? nobody, view, lists)} view={view} lists={lists} />
      {children}
      <Part title="Reminders">
        <Inside id="reminders" />
      </Part>
      <Part title={isWeek ? "The week" : "The day"}>
        <dl>
          <Pair name="Booked">{booked}</Pair>
          <Pair name="Unconfirmed">{unconfirmed}</Pair>
          <Pair name="Lab">
            {lab === null ? (
              "None"
            ) : lab === 0 ? (
              "All received"
            ) : (
              <span className={styles.danger}>{`${lab} not received`}</span>
            )}
          </Pair>
          {production && (
            <Pair name="Production">
              {goal > 0 ? `${whole(production.gross)} of ${whole(goal)}` : whole(production.gross)}
            </Pair>
          )}
          {production && production.net !== production.gross && <Pair name="Net">{whole(production.net)}</Pair>}
        </dl>
        {production && goal > 0 && (
          <span
            className={styles.share}
            aria-hidden="true"
            style={{ "--share": Math.min(1, production.gross / goal) } as React.CSSProperties}
          />
        )}
      </Part>
      {!isWeek && (
        <Part
          title="Working this day"
          aside={
            <Button
              kind="link"
              onPress={() => void openPanel("provider-hours", { day, ...(ClinicNum && { ClinicNum }) })}
            >
              Hours
            </Button>
          }
        >
          {providers.length === 0 && employees.length === 0 ? (
            <p className={styles.quiet}>Nobody works this day.</p>
          ) : (
            <dl>
              {[...providers, ...employees].map((one) => (
                <Pair key={`${one.names.join()} ${one.key}`} name={one.names.join(", ")} note={one.note}>
                  {one.time}
                </Pair>
              ))}
            </dl>
          )}
        </Part>
      )}
    </>
  );
}

function WaitingRoom({ day, rows, view, lists }: { day: Day; rows: readonly Waiting[]; view: View; lists: BookLists }) {
  const now = useNow();
  const { select } = usePatient();
  const openPanel = useOpenPanel();
  const open = async ({ PatNum, AptNum }: Waiting) => {
    await select(PatNum);
    await openPanel("appointment", { AptNum });
  };
  return (
    <Part title="Waiting room" aside={rows.length > 0 ? `${rows.length} waiting` : undefined}>
      {rows.length === 0 ? (
        <p className={styles.quiet}>Nobody is waiting.</p>
      ) : (
        <ul>
          {rows.map((one) => {
            // The list is of today, whatever day the book shows.
            const waited = Math.max(0, now.minutes - one.since);
            const operatory = view.operatories.find(({ OperatoryNum }) => OperatoryNum === one.operatory)?.OpName;
            return (
              <li key={one.AptNum} data-day={day}>
                <Face letters={lettersOf(one.name.split(", ").toReversed().join(" "))} size="small" />
                <button type="button" onClick={() => void open(one)}>
                  <strong>{one.name}</strong>
                  <small>{[timeText(one.at, { isShort: true }), operatory].filter(Boolean).join(" · ")}</small>
                </button>
                <Mark kind={isLong(waited, lists) ? "danger" : "plain"}>{`${waited} min`}</Mark>
              </li>
            );
          })}
        </ul>
      )}
    </Part>
  );
}

function Part({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className={styles.part} aria-label={title}>
      <header>
        <h2>{title}</h2>
        {typeof aside === "string" ? <span>{aside}</span> : aside}
      </header>
      {children}
    </section>
  );
}

const Pair = ({ name, note, children }: { name: string; note?: string; children: ReactNode }) => (
  <div>
    <dt>
      {name}
      {note && <small>{note}</small>}
    </dt>
    <dd>{children}</dd>
  </div>
);
