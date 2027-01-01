// SPDX-License-Identifier: AGPL-3.0-or-later
// The appointment book: one day, as the practice's views show it. What is built and what isn't: docs/ui.md.
import { useEffect, useMemo, useState } from "react";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useOpenPanel } from "../../../app/panels";
import { usePatient } from "../../../app/patient";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { narrow, useMedia } from "../../../app/useMedia";
import { Button, blockedText } from "../../../ui/Button";
import { longDate, useToday } from "../../../ui/dates";
import { Menu, type MenuEntries } from "../../../ui/Menu";
import { PanelPlace } from "../../../ui/Panel";
import type { Point } from "../../../ui/popover";
import { Empty, Failed, Loading } from "../../../ui/States";
import { type Appointment, type Block, bookLists, type Patient, type Period } from "../book/answers";
import { Book, stepOf, useInView } from "../book/Book";
import { DateBar } from "../book/DateBar";
import { DayList } from "../book/DayList";
import { nameIn } from "../book/facts";
import { useMoves, useShownAppointment } from "../book/selected";
import { type Kind, useHold } from "../book/useHold";
import { viewFor, viewsOf } from "../book/view";
import { useMover } from "../move/useMover";
import { DaySide } from "../side/DaySide";
import { useSetStatus, useStatuses } from "../status";
import { hasNone, none, useView } from "../useView";
import styles from "./schedule.module.css";

const isDay = (text: string | undefined): text is string => /^\d{4}-\d\d-\d\d$/.test(text ?? "");
const nothing: readonly never[] = [];
/** One read for all that the page shows. */
const parts = [
  "Appointments",
  "Schedules",
  "VerifyInsurance",
  "WaitingRoom",
  "LabCases",
  "Providers",
  "Employees",
  "ProductionGoal",
] as const;

export default function Schedule() {
  const today = useToday();
  const [{ date, view: wanted, list }, setAddress] = useAddress();
  const day = isDay(date) ? date : today;
  const { missing } = useRights();
  const needed = missing("AppointmentsModule");
  const isAllowed = !needed.needs;

  const { lists, error, refetch } = useLists(...bookLists);
  const views = useMemo(() => (lists ? viewsOf(lists) : nothing), [lists]);
  const { number, keep } = useView(wanted, lists, isAllowed);
  const answer = useApi(
    "getAppointmentPeriod",
    {
      Query: {
        DateFrom: day,
        DateTo: day,
        // Always named, also the view "none": without operatories the API has no appointments.
        ApptViewNum: number ?? none,
        Parts: [...parts],
      },
    },
    { shown: { Days: [day, day] }, isOn: number !== undefined && isAllowed, keepsLast: true },
  );
  const period = answer.data?.data;
  // While the next day is on its way, the old one stays, paler. It is never shown as if it were the new one.
  const isOld = answer.isPlaceholderData;
  const wrong = error ?? (period && !isOld ? null : answer.error);

  const isNarrow = useMedia(narrow);
  const [isSide, setSide] = useState(false);

  const bar = (
    <DateBar
      day={day}
      onDay={(next) => setAddress({ date: next === today ? undefined : next })}
      views={views}
      view={number}
      hasNone={!lists || hasNone(lists)}
      onView={(next) => {
        setAddress({ view: String(next) });
        keep(next);
      }}
      shape={list === "1" ? "list" : "day"}
      onShape={(next) => setAddress({ list: next === "list" ? "1" : undefined }, { replace: true })}
    >
      {isNarrow && period && isAllowed && (
        <Button icon="clock" pressed={isSide} onPress={() => setSide(!isSide)}>
          {`Waiting: ${period.WaitingRoom?.length ?? 0}`}
        </Button>
      )}
    </DateBar>
  );
  return (
    <div className={styles.page}>
      {bar}
      {!isAllowed ? (
        <Empty title="Nothing to show">
          <p>{blockedText(needed)}</p>
        </Empty>
      ) : wrong ? (
        <Trouble
          error={wrong}
          onRetry={() => {
            refetch();
            if (answer.error) void answer.refetch();
          }}
        />
      ) : lists && period && number !== undefined ? (
        <div className={styles.day} aria-busy={isOld} {...(isOld && { inert: true })}>
          <OneDay
            day={isOld ? period.DateFrom : day}
            number={number}
            lists={lists}
            period={period}
            isList={list === "1"}
            hasSide={!isNarrow || isSide}
            isNarrow={isNarrow}
          />
        </div>
      ) : (
        <Loading>Loading the day</Loading>
      )}
    </div>
  );
}

function Trouble({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { title, text, request } = troubleOf(error);
  return (
    <Failed title={title} request={request} onRetry={onRetry}>
      <p>{text}</p>
    </Failed>
  );
}

function OneDay({
  day,
  number,
  lists,
  period,
  isList,
  hasSide,
  isNarrow,
}: {
  day: string;
  number: number;
  lists: Parameters<typeof viewFor>[1];
  period: Period;
  isList: boolean;
  /** Without room for it, it lies over the book as soon as somebody asks for it. */
  hasSide: boolean;
  isNarrow: boolean;
}) {
  const blocks = (period.Schedules ?? nothing) as readonly Block[];
  const appointments = (period.Appointments ?? nothing) as readonly Appointment[];
  const view = useMemo(() => viewFor(number, lists, blocks), [number, lists, blocks]);
  const patients = useMemo(
    () => new Map((period.Patients ?? nothing).map((one): [number, Patient] => [one.PatNum, one])),
    [period.Patients],
  );
  const { select } = usePatient();
  const openPanel = useOpenPanel();
  const selected = useShownAppointment();
  const statusesOf = useMenu(patients);
  const step = stepOf(lists);
  const { question, ...mover } = useMover({ appointments, patients, blocks, lists, step });
  const notShown = (period.OperatoriesNotShown ?? nothing) as readonly number[];
  const hold = useHold({
    step,
    operatories: view.operatories.map((one) => one.OperatoryNum).filter((number) => !notShown.includes(number)),
    ...mover,
  });
  const menuOf = (appointment: Appointment): MenuEntries => {
    const entry = (text: string, keys: string, kind: Kind) => {
      const why = mover.whyNot(appointment, kind);
      return { text, keys, onSelect: () => hold.begin(appointment, kind), ...(why && { why }) };
    };
    return [
      ...statusesOf(appointment),
      ...(isList ? [] : ["line" as const, entry("Move", "M", "move"), entry("Change length", "+", "length")]),
    ];
  };
  const [menu, setMenu] = useState<{ appointment: Appointment; at: Point } | null>(null);
  useInView(selected);
  useMoves((AptNum) => {
    const one = appointments.find((other) => other.AptNum === AptNum);
    if (one) hold.begin(one, "move");
  });

  const open = async (appointment: Appointment) => {
    // First the patient: from there on everything on the screen is about them.
    if (appointment.PatNum) await select(appointment.PatNum);
    await openPanel("appointment", { AptNum: appointment.AptNum });
  };
  // The one the menu is for may be gone by now.
  const inMenu = menu && appointments.find((one) => one.AptNum === menu.appointment.AptNum);
  useEffect(() => {
    if (menu && !inMenu) setMenu(null);
  }, [menu, inMenu]);

  const label = `Appointments on ${longDate(day)}`;
  if (view.operatories.length === 0)
    return (
      <Empty title="No operatories in this view">
        <p>Nobody works on this day in the operatories of this view, or it has none. Choose another view.</p>
      </Empty>
    );
  return (
    <div className={styles.main}>
      {question}
      {isList ? (
        <DayList
          label={label}
          appointments={appointments}
          patients={patients}
          lists={lists}
          view={view}
          selected={selected}
          onOpen={(one) => void open(one)}
          menu={menuOf}
        />
      ) : (
        <Book
          label={label}
          day={day}
          view={view}
          lists={lists}
          appointments={appointments}
          patients={patients}
          blocks={blocks}
          notShown={notShown}
          hold={hold}
          selected={selected}
          onOpen={(one) => void open(one)}
          onMenu={(appointment, at) => setMenu({ appointment, at })}
        />
      )}
      {menu && inMenu && (
        <Menu
          label={nameIn(patients.get(inMenu.PatNum ?? 0))}
          entries={menuOf(inMenu)}
          at={menu.at}
          onClose={() => setMenu(null)}
        />
      )}
      {hasSide && (
        <div className={`${styles.side} ${isNarrow ? styles.over : ""}`}>
          {!isNarrow && <PanelPlace />}
          <div className={styles.cards}>
            <DaySide day={day} period={period} view={view} lists={lists} />
          </div>
        </div>
      )}
    </div>
  );
}

/** A right click: the statuses, as the list at the right of the old window has them. */
function useMenu(patients: ReadonlyMap<number, Patient>): (appointment: Appointment) => MenuEntries {
  const statuses = useStatuses();
  const setStatus = useSetStatus();
  const { missing } = useRights();
  return (appointment) =>
    statuses.all.map((status) => ({
      text: status.name,
      isChecked: status.number === appointment.Confirmed,
      onSelect: () =>
        void setStatus(
          { ...appointment, hasProcedures: appointment.CodeNums.length > 0 },
          status,
          nameIn(patients.get(appointment.PatNum ?? 0)),
        ),
      ...missing("ApptConfirmStatusEdit"),
    }));
}
