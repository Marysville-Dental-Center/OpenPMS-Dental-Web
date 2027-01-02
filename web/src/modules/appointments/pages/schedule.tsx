// SPDX-License-Identifier: AGPL-3.0-or-later
// The appointment book: one day, as the practice's views show it. What is built and what isn't: docs/ui.md.
import { useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useAddress } from "../../../app/address";
import { useMaySeeAlerts } from "../../../app/alertsShown";
import { useClinicHere } from "../../../app/clinicHere";
import { useTimeAt } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { isPrefOn, prefOf, useLists } from "../../../app/lists";
import { NotRead } from "../../../app/NotRead";
import { useSidePanel } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { nameOf, usePatient, usePatients } from "../../../app/patient";
import { pin, usePins } from "../../../app/pins";
import { useRights } from "../../../app/rights";
import { SelectPatient } from "../../../app/SelectPatient";
import { narrow, useMedia } from "../../../app/useMedia";
import { Button, blockedText } from "../../../ui/Button";
import { type Day, longDate, timeText, useToday } from "../../../ui/dates";
import { Menu, MenuButton, type MenuEntries } from "../../../ui/Menu";
import { PanelPlace } from "../../../ui/Panel";
import type { Point } from "../../../ui/popover";
import { Empty, Loading } from "../../../ui/States";
import { want } from "../act/asked";
import { menuOf as actsMenu } from "../act/menu";
import { subjectOf } from "../act/rules";
import { TasksPanel } from "../act/TasksPanel";
import { useActs } from "../act/useActs";
import { useCalls } from "../act/useCalls";
import { useOffer } from "../act/useOffer";
import type { Spot } from "../blockouts/rules";
import { type Blockouts, useBlockouts } from "../blockouts/useBlockouts";
import {
  type Appointment,
  type Block,
  type BookLists,
  bookLists,
  lengthOf,
  minutesOf,
  type Patient,
  type Period,
  patientsOf,
} from "../book/answers";
import { Book, stepOf, useInView } from "../book/Book";
import { DateBar, type Shape } from "../book/DateBar";
import { DayList } from "../book/DayList";
import { nameIn } from "../book/facts";
import { blockoutsIn, hoursIn } from "../book/hours";
import { ReadyPeriod, useReadyPart } from "../book/ready";
import { useMoves, useShownAppointment } from "../book/selected";
import { dayOf, type Kind, useHold } from "../book/useHold";
import { useProgramEntries } from "../book/useProgramEntries";
import { type View, viewFor, viewsOf } from "../book/view";
import { daysShown, weekOf } from "../book/week";
import { ConfirmText } from "../confirm/ConfirmText";
import { type Opening, useTakes } from "../find/finding";
import { roomFor } from "../find/room";
import { useMover } from "../move/useMover";
import { PrintPanel } from "../paper/PrintPanel";
import { useMaking } from "../patient/useMaking";
import { useMarked } from "../payer/useMarked";
import { useScheduling } from "../recall/useScheduling";
import { DaySide } from "../side/DaySide";
import { Pinboard, usePinned } from "../side/Pinboard";
import { useSetStatus, useStatuses } from "../status";
import { hasNone, none, useView } from "../useView";
import { gapOf, whoCould } from "../worklist/gap";
import styles from "./schedule.module.css";

const isDay = (text: string | undefined): text is string => /^\d{4}-\d\d-\d\d$/.test(text ?? "");
const nothing: readonly never[] = [];
/** The working lists, in the order of the old buttons. */
const listPages = [
  ["Recall", "/appointments/recall"],
  ["Confirmations", "/appointments/confirmations"],
  ["Unscheduled, Planned, ASAP", "/appointments/worklist"],
  ["Radiology orders to approve", "/chart/radiology-orders"],
  ["Insurance verification", "/appointments/insurance-verification"],
  ["Lab cases", "/lab-cases"],
  ["Schedules", "/appointments/schedules"],
] as const;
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
/** The staff of a day stand beside the day only. */
const inWeek = parts.filter((one) => one !== "Providers" && one !== "Employees");
const isShape = (text: string | undefined): text is Shape => text === "day" || text === "week" || text === "list";

export default function Schedule() {
  const today = useToday();
  const [{ date, view: wanted, list, show }, setAddress] = useAddress();
  const day = isDay(date) ? date : today;
  const { missing } = useRights();
  const needed = missing("AppointmentsModule");
  const isAllowed = !needed.needs;

  const { lists, error, refetch } = useLists(...bookLists);
  const clinic = useClinicHere();
  const views = useMemo(() => (lists ? viewsOf(lists, clinic) : nothing), [lists, clinic]);
  const { number, keep } = useView(wanted, lists, isAllowed);
  // `list=1` is how it was written before.
  const usual = lists && isPrefOn(lists.Prefs, "ApptModuleDefaultToWeek") ? "week" : "day";
  const shape: Shape = isShape(show) ? show : list === "1" ? "list" : usual;
  const week = useMemo(() => (shape === "week" && lists ? weekOf(day, lists.Prefs) : null), [shape, lists, day]);
  const [from, to] = [week?.[0] ?? day, week?.at(-1) ?? day];
  const readyPart = useReadyPart();
  const { maySee } = useMaySeeAlerts();
  const answer = useApi(
    "getAppointmentPeriod",
    {
      Query: {
        DateFrom: from,
        DateTo: to,
        // Always named, also the view "none": without operatories the API has no appointments.
        ApptViewNum: number ?? none,
        // The names of allergies, for who may read them.
        Parts: [...(week ? inWeek : parts), ...(maySee ? (["MedicalAlerts"] as const) : nothing), ...readyPart],
      },
    },
    { shown: { Days: [from, to] }, isOn: number !== undefined && isAllowed && maySee !== null, keepsLast: true },
  );
  const read = answer.data?.data;
  // While the next day is on its way, the old one stays, paler. It is never shown as if it were the new one.
  const isOld = answer.isPlaceholderData;
  const wrong = error ?? (read && !isOld ? null : answer.error);

  const view = useMemo(
    () =>
      lists && read && number !== undefined
        ? viewFor(number, lists, (read.Schedules ?? nothing) as readonly Block[], week !== null)
        : null,
    [lists, read, number, week],
  );
  const period = useMarked(read, view, lists);
  const shownWeek = useMemo(() => {
    if (!week || !lists || !period || !view || period.DateFrom !== week[0]) return week;
    const { Schedules = nothing, Appointments = nothing } = period;
    return daysShown(week, Schedules as readonly Block[], Appointments as readonly Appointment[], view, lists);
  }, [week, lists, period, view]);

  const isNarrow = useMedia(narrow);
  const pins = usePins();
  const router = useRouter();
  const openPanel = useOpenPanel();
  const panel = useSidePanel();
  const { PatNum } = usePatient();
  const { makeRecall, scheduleFamily } = useScheduling();
  /** What somebody wanted of the cards. Without a wish they are there where there is room for them. */
  const [wantsSide, setSide] = useState<boolean | null>(null);
  const isSide = wantsSide ?? !isNarrow;
  const atBlockouts = useBlockouts({
    blocks: (period?.Schedules ?? nothing) as readonly Block[],
    lists,
    view: number ?? none,
    shown: view?.operatories ?? nothing,
    notShown: (period?.OperatoriesNotShown ?? nothing) as readonly number[],
  });
  const programs = useProgramEntries();
  const blockouts = view && { text: "Blockouts", entries: atBlockouts.menuOf(day, view.operatories) };

  const bar = (
    <DateBar
      day={day}
      week={shownWeek}
      onDay={(next) => setAddress({ date: next === today ? undefined : next })}
      views={views}
      view={number}
      hasNone={!lists || hasNone(lists)}
      onView={(next) => {
        setAddress({ view: String(next) });
        keep(next);
      }}
      shape={shape}
      onShape={(next) => setAddress({ show: next === usual ? undefined : next, list: undefined }, { replace: true })}
    >
      <MenuButton
        entries={listPages.map(([text, address]) => ({ text, onSelect: () => router.history.push(address) }))}
      >
        Lists
      </MenuButton>
      {!isNarrow && (
        <Button
          onPress={() => pins[0] !== undefined && void openPanel("appointment-search", { AptNum: pins[0] })}
          {...(pins.length === 0 && { why: "There is no appointment on the pinboard." })}
        >
          Find a time
        </Button>
      )}
      <MenuButton
        icon="more"
        iconOnly
        entries={[
          ...(["Make Recall", "Make Family Recall"] as const).map((text) => ({
            text,
            ...(PatNum === null ? { why: "Please select a patient first." } : missing("AppointmentCreate")),
            onSelect: () =>
              PatNum !== null && void (text === "Make Recall" ? makeRecall(PatNum) : scheduleFamily(PatNum)),
          })),
          ...(blockouts ? [blockouts] : []),
          {
            text: "Print the schedule",
            icon: "print",
            ...(!lists || !period || !view || isOld
              ? { why: "The day is still being read." }
              : view.operatories.length === 0
                ? { why: "There must be at least one operatory showing in order to Print Appointments." }
                : {}),
            onSelect: () =>
              lists &&
              period &&
              view &&
              void panel.open(
                <PrintPanel
                  days={shownWeek ?? [day]}
                  {...{ view, lists, period }}
                  step={stepOf(lists)}
                  onClose={panel.close}
                />,
                { name: "print the book" },
              ),
          },
          ...programs,
        ]}
      >
        More for the appointment book
      </MenuButton>
      {/* A week is wide: then they can go, and what lies on the pinboard stays in sight here. */}
      {(isNarrow || week) && period && isAllowed && (
        <Button icon="clock" pressed={isSide} onPress={() => setSide(!isSide)}>
          {[`Waiting: ${period.WaitingRoom?.length ?? 0}`, pins.length > 0 && `pinboard: ${pins.length}`]
            .filter(Boolean)
            .join(", ")}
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
        <NotRead
          error={wrong}
          onRetry={() => {
            refetch();
            if (answer.error) void answer.refetch();
          }}
        />
      ) : lists && period && view ? (
        <div className={styles.day} aria-busy={isOld} {...(isOld && { inert: true })}>
          <Days
            days={shownWeek ?? [isOld ? period.DateFrom : day]}
            view={view}
            lists={lists}
            period={period}
            isList={shape === "list"}
            onDay={(next) =>
              setAddress({ date: next === today ? undefined : next, show: usual === "day" ? undefined : "day" })
            }
            isOld={isOld}
            hasSide={isSide || (!isNarrow && !week)}
            isNarrow={isNarrow}
            blockouts={atBlockouts}
          />
        </div>
      ) : (
        <Loading>Loading the day</Loading>
      )}
    </div>
  );
}

function Days({
  days,
  view,
  lists,
  period,
  isList,
  onDay,
  hasSide,
  isNarrow,
  isOld,
  blockouts,
}: {
  days: readonly Day[];
  view: View;
  lists: BookLists;
  period: Period;
  isList: boolean;
  onDay: (day: Day) => void;
  /** Without room for it, it lies over the book as soon as somebody asks for it. */
  hasSide: boolean;
  isNarrow: boolean;
  /** Another day is on its way. */
  isOld: boolean;
  blockouts: Blockouts;
}) {
  const blocks = (period.Schedules ?? nothing) as readonly Block[];
  const appointments = (period.Appointments ?? nothing) as readonly Appointment[];
  const [day = ""] = days;
  const pinned = usePinned();
  const patients = useMemo(
    () => new Map([...pinned.patients, ...patientsOf(period)].map((one): [number, Patient] => [one.PatNum, one])),
    [period, pinned.patients],
  );
  const { PatNum, select } = usePatient();
  const selected = useShownAppointment();
  const statusesOf = useStatusMenu(patients);
  const step = stepOf(lists);
  const { question, ...mover } = useMover({
    appointments,
    patients,
    blocks,
    lists,
    step,
    pinned: pinned.appointments,
  });
  // One that is taken from Find a time is put there as soon as its day is here: what the place brings with it depends on who works then.
  const [taken, setTaken] = useState<{ AptNum: number; opening: Opening } | null>(null);
  useTakes((AptNum, opening) => {
    setTaken({ AptNum, opening });
    const to = opening.DateTimeAvail.slice(0, 10);
    if (!days.includes(to)) onDay(to);
  });
  useEffect(() => {
    const to = taken?.opening.DateTimeAvail.slice(0, 10) ?? "";
    if (!taken || isOld || !days.includes(to)) return;
    const one = pinned.appointments.find((each) => each.AptNum === taken.AptNum);
    // It was put there a moment ago, and is still being read.
    if (!one && pins.includes(taken.AptNum) && !pinned.isRead) return;
    setTaken(null);
    const { operatories } = view;
    const room = one && roomFor(taken.opening, lengthOf(one), { operatories, appointments, blocks, lists });
    if (!one) mover.onRefused("This appointment isn't on the pinboard any more.");
    else if (!room)
      mover.onRefused("That operatory isn't in this view. Choose another view, or drag the appointment there.");
    else void mover.place(one, room, to, minutesOf(taken.opening.DateTimeAvail));
  });
  const notShown = (period.OperatoriesNotShown ?? nothing) as readonly number[];
  const acts = useActs();
  const { open: openAny } = useSidePanel();
  const hold = useHold({
    step,
    columns: days.flatMap((day) =>
      view.operatories
        .filter((one) => !notShown.includes(one.OperatoryNum))
        .map((one) => ({ day, operatory: one.OperatoryNum })),
    ),
    onPin: (appointment) => {
      const one = subjectOf(appointment, patients.get(appointment.PatNum ?? 0), appointment.CodeNums);
      const why = blockedText(acts.blocked("pin", one));
      if (why) mover.onRefused(why);
      else want({ act: "pin", one });
    },
    onRefused: mover.onRefused,
    whyNot: (what, kind, isPinned) =>
      "blockout" in what ? blockouts.whyNotMove(what.blockout) : mover.whyNot(what, kind, isPinned),
    onDrop: ({ what, ...held }) =>
      "blockout" in what ? blockouts.move(what.blockout, what.operatory, held) : mover.onDrop({ ...held, what }),
  });
  const router = useRouter();
  const openPanel = useOpenPanel();
  const { missing } = useRights();
  const callsOf = useCalls();
  const offersOf = useOffer();
  const menuOf = (appointment: Appointment, isMirror = false): MenuEntries => {
    const PatNum = appointment.PatNum ?? 0;
    const entry = (text: string, keys: string, kind: Kind) => {
      const why = mover.whyNot(appointment, kind);
      return { text, keys, onSelect: () => hold.begin(appointment, kind), ...(why && { why }) };
    };
    const one = subjectOf(appointment, patients.get(PatNum), appointment.CodeNums);
    return [
      ...actsMenu(one, acts, {
        isMirror,
        onAppointments: () => void select(PatNum).then(() => router.history.push(`/patients/${PatNum}/appointments`)),
        onTasks: () => void openAny(<TasksPanel one={one} />, { name: `tasks ${one.AptNum}` }),
        onOrtho: isPrefOn(lists.Prefs, "ApptModuleShowOrthoChartItem")
          ? () => void select(PatNum).then(() => router.history.push(`/patients/${PatNum}/ortho`))
          : undefined,
        onText: () => void openPanel("text-message", { PatNum }),
        onConfirmText: () => void openAny(<ConfirmText AptNum={one.AptNum} />, { name: `confirm ${one.AptNum}` }),
        texting: missing("TextMessageSend"),
        calls: callsOf(patients.get(PatNum)),
        offers: offersOf({
          PatNum,
          ClinicNum: appointment.ClinicNum,
          ProvNum: appointment.ProvNum,
          portion: appointment.PatientPortion,
          fields: patients.get(PatNum)?.PatFields ?? nothing,
        }),
        gap: gapOf(appointment, router.history.push),
      }),
      "line",
      { text: "Status", note: statusesOf.nameOf(appointment), entries: statusesOf.entries(appointment) },
      ...(isList || isMirror ? [] : [entry("Move", "M", "move"), entry("Change length", "+", "length")]),
    ];
  };
  const [menu, setMenu] = useState<{ appointment: Appointment; at: Point; isMirror?: boolean } | null>(null);
  const [spot, setSpot] = useState<{ spot: Spot; at: Point } | null>(null);
  const beforeMaking = useMaking();
  const timeAt = useTimeAt();
  const pins = usePins();
  const creating = missing("AppointmentCreate");
  const opNameOf = (one: Spot) => view.operatories.find((each) => each.OperatoryNum === one.operatory)?.OpName ?? "";
  /** An appointment begins on a line of the book. */
  const atStep = (one: Spot): Spot => ({ ...one, minutes: Math.floor(one.minutes / step) * step });
  /** So many minutes until something else begins in this operatory, or nobody works there any more. */
  const freeAt = (one: Spot): number => {
    const { minutes } = atStep(one);
    const starts = appointments
      .filter((each) => each.Op === one.operatory && dayOf(each) === one.day && minutesOf(each.AptDateTime) > minutes)
      .map((each) => minutesOf(each.AptDateTime));
    const unassigned = Number(prefOf(lists.Prefs, "ScheduleProvUnassigned"));
    const operatory = view.operatories.find((each) => each.OperatoryNum === one.operatory);
    const here = blocks.filter((each) => each.SchedDate === one.day);
    // As long as somebody works there, and not into a blockout.
    const ends = (operatory ? hoursIn(operatory, here, unassigned) : [])
      .filter((each) => minutesOf(each.StartTime) <= minutes && minutesOf(each.StopTime) > minutes)
      .map((each) => minutesOf(each.StopTime));
    const blocked = (operatory ? blockoutsIn(operatory, here) : [])
      .map((each) => minutesOf(each.StartTime))
      .filter((each) => each > minutes);
    return Math.min(...starts, ...blocked, Math.max(...ends, 0) || 24 * 60) - minutes;
  };
  const named = usePatients(PatNum === null ? nothing : [PatNum]).rows?.[0];
  const patientName = named ? nameOf(named) : "";
  const makeNew = (one: Spot, isNote = false) => {
    const start = async (number: number) => {
      const made = await beforeMaking(number, { isNote });
      if (!made) return;
      const at = atStep(one);
      if (made.AptNum === null)
        void openPanel("appointment", { PatNum: made.PatNum, at, ...(isNote && { isNote: true }) });
      else {
        // One that waits comes here, as if it were dropped from the pinboard.
        pin(made.AptNum);
        const DateTimeAvail = timeAt(at.day, at.minutes);
        const opening = { DateTimeAvail, OperatoryNum: at.operatory, ProvNum: null, BlockoutType: null };
        setTaken({ AptNum: made.AptNum, opening });
      }
    };
    // Nobody is selected yet: then that comes first.
    if (PatNum === null)
      void openAny(<SelectPatient onSelect={(number) => void select(number).then(() => start(number))} />);
    else void start(PatNum);
  };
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

  const label =
    days.length > 1
      ? `Appointments from ${longDate(day)} to ${longDate(days.at(-1) ?? day)}`
      : `Appointments on ${longDate(day)}`;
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
        <ReadyPeriod value={period}>
          <Book
            label={label}
            days={days}
            onDay={onDay}
            view={view}
            lists={lists}
            appointments={appointments}
            patients={patients}
            blocks={blocks}
            notShown={notShown}
            hold={hold}
            selected={selected}
            onOpen={(one) => void open(one)}
            onMenu={(appointment, at, isMirror) => setMenu({ appointment, at, isMirror })}
            onSpot={(spot, at) => setSpot({ spot, at })}
            onBlockout={(ScheduleNum) => blockouts.edit({ ScheduleNum })}
            onNew={(spot) => !creating.needs && !creating.why && makeNew(spot)}
          />
        </ReadyPeriod>
      )}
      {menu && inMenu && (
        <Menu
          label={nameIn(patients.get(inMenu.PatNum ?? 0))}
          entries={menuOf(inMenu, menu.isMirror)}
          at={menu.at}
          onClose={() => setMenu(null)}
        />
      )}
      {spot && days.includes(spot.spot.day) && (
        <Menu
          label={`${timeText(spot.spot.minutes)}, ${opNameOf(spot.spot)}`}
          entries={[
            {
              text: "New Appointment",
              note: [patientName, `${timeText(atStep(spot.spot).minutes)}, ${opNameOf(spot.spot)}`]
                .filter(Boolean)
                .join(", "),
              ...creating,
              onSelect: () => makeNew(spot.spot),
            },
            { text: "New Patient Note", ...creating, onSelect: () => makeNew(spot.spot, true) },
            {
              text: "Who could come?",
              note: `From the ASAP list, up to ${freeAt(spot.spot)} minutes`,
              onSelect: () => router.history.push(whoCould(freeAt(spot.spot), spot.spot.day)),
            },
            "line",
            ...blockouts.menuAt(spot.spot),
          ]}
          at={spot.at}
          onClose={() => setSpot(null)}
        />
      )}
      {hasSide && (
        <div className={`${styles.side} ${isNarrow ? styles.over : ""}`}>
          {!isNarrow && <PanelPlace />}
          <div className={styles.cards}>
            <DaySide day={day} isWeek={days.length > 1} period={period} view={view} lists={lists}>
              <Pinboard
                pinned={pinned}
                lists={lists}
                onPlace={isList ? undefined : hold.beginPinned}
                onDrag={(event, one) => !isList && hold.dragPinned(event, one)}
              />
            </DaySide>
          </div>
        </div>
      )}
    </div>
  );
}

/** The statuses, as the list at the right of the old window has them. */
function useStatusMenu(patients: ReadonlyMap<number, Patient>) {
  const statuses = useStatuses();
  const setStatus = useSetStatus();
  const { missing } = useRights();
  const nameOf = (appointment: Appointment): string => statuses.of(appointment.Confirmed)?.name ?? "";
  const entries = (appointment: Appointment): MenuEntries =>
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
  return { nameOf, entries };
}
