// SPDX-License-Identifier: AGPL-3.0-or-later
// The day in words: who is waiting, who is seated, who comes later and who is done. For the front desk, for a small screen, and for those who
// can't see or don't want the drawing. The same can be done with each appointment.
import { useMemo } from "react";
import { type MaySeeAlerts, useMaySeeAlerts } from "../../../app/alertsShown";
import { fromArgb } from "../../../ui/colors";
import { timeText } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { Status } from "../../../ui/Mark";
import type { MenuEntries } from "../../../ui/Menu";
import { type Appointment, type BookLists, hasTime, isNote, lengthOf, minutesOf, type Patient } from "./answers";
import { alertOf, labOf, nameIn, providersOf, wordsOf } from "./facts";
import type { View } from "./view";

export function DayList({
  label,
  appointments,
  patients,
  lists,
  view,
  selected,
  onOpen,
  menu,
}: {
  label: string;
  appointments: readonly Appointment[];
  patients: ReadonlyMap<number, Patient>;
  lists: BookLists;
  view: View;
  selected: number | null;
  onOpen: (appointment: Appointment) => void;
  menu: (appointment: Appointment) => MenuEntries;
}) {
  const rows = useMemo(() => grouped(appointments, view), [appointments, view]);
  const { maySee: maySeeAlerts } = useMaySeeAlerts();
  const columns = useMemo(() => columnsOf(patients, lists, view, maySeeAlerts), [patients, lists, view, maySeeAlerts]);
  return (
    <Grid
      label={label}
      rows={rows}
      rowKey={keyOf}
      heading={headingOf}
      startsCompact
      selected={new Set(selected === null ? [] : [selected])}
      onOpen={(row) => "AptNum" in row && onOpen(row)}
      onSelect={(keys) => {
        const one = appointments.find(({ AptNum }) => keys.has(AptNum));
        if (one) onOpen(one);
      }}
      menu={([row]) => (row && "AptNum" in row ? menu(row) : [])}
      empty="No appointments."
      columns={columns}
    />
  );
}

interface Heading {
  heading: string;
}
type Row = Appointment | Heading;
const keyOf = (row: Row) => ("AptNum" in row ? row.AptNum : row.heading);
const headingOf = (row: Row) => ("AptNum" in row ? undefined : row.heading);

const isDone = ({ AptStatus, DateTimeDismissed }: Appointment) =>
  hasTime(DateTimeDismissed) || AptStatus === "Complete" || AptStatus === "Broken" || AptStatus === "PtNoteCompleted";
const groups: readonly (readonly [name: string, isIn: (one: Appointment) => boolean])[] = [
  ["Waiting", (one) => hasTime(one.DateTimeArrived) && !hasTime(one.DateTimeSeated)],
  ["Seated", (one) => hasTime(one.DateTimeSeated)],
  ["To come", () => true],
];

/** In each group by time, and then by operatory from left to right. */
export function grouped(appointments: readonly Appointment[], { operatories }: View): readonly Row[] {
  const places = new Map(operatories.map((one, at) => [one.OperatoryNum, at]));
  const all = appointments
    .filter((one) => places.has(one.Op ?? 0))
    .toSorted(
      (one, other) =>
        minutesOf(one.AptDateTime) - minutesOf(other.AptDateTime) ||
        (places.get(one.Op ?? 0) ?? 0) - (places.get(other.Op ?? 0) ?? 0),
    );
  const groupOf = (one: Appointment) => (isDone(one) ? "Done" : groups.find(([, isIn]) => isIn(one))?.[0]);
  return ["Waiting", "Seated", "To come", "Done"].flatMap((name): readonly Row[] => {
    const here = all.filter((one) => groupOf(one) === name);
    return here.length === 0 ? [] : [{ heading: `${name} · ${here.length}` }, ...here];
  });
}

const statusIn = ({ Confirmed }: Appointment, lists: BookLists) =>
  lists.Defs.find((one) => one.DefNum === Confirmed && one.Category === "ApptConfirmed");
/** "Arrived 8:52": the status with the time that goes with it. */
function statusText(one: Appointment, lists: BookLists): string {
  const time = [one.DateTimeDismissed, one.DateTimeSeated, one.DateTimeArrived].find(hasTime);
  const name = statusIn(one, lists)?.ItemName ?? "";
  return time ? `${name} ${timeText(minutesOf(time), { isShort: true })}` : name;
}

function columnsOf(
  patients: ReadonlyMap<number, Patient>,
  lists: BookLists,
  view: View,
  maySeeAlerts: MaySeeAlerts,
): readonly Column<Row>[] {
  const of = (say: (one: Appointment) => string) => (row: Row) => ("AptNum" in row ? say(row) : "");
  const by = (say: (one: Appointment) => number) => (row: Row) => ("AptNum" in row ? say(row) : 0);
  const patientOf = (one: Appointment) => patients.get(one.PatNum ?? 0);
  const placeOf = ({ Op }: Appointment) => view.operatories.findIndex((one) => one.OperatoryNum === Op);
  return [
    {
      id: "time",
      head: "Time",
      width: 62,
      text: of((one) => timeText(minutesOf(one.AptDateTime))),
      sortBy: by((one) => minutesOf(one.AptDateTime)),
    },
    {
      id: "patient",
      head: "Patient",
      width: 130,
      grow: 2,
      text: of((one) => nameIn(patientOf(one))),
      look: () => ({ isBold: true }),
    },
    {
      id: "operatory",
      head: "Operatory",
      width: 72,
      text: of((one) => view.operatories[placeOf(one)]?.OpName ?? ""),
      sortBy: by(placeOf),
    },
    { id: "provider", head: "Provider", width: 90, text: of((one) => providersOf(one, lists)) },
    { id: "procedures", head: "Procedures", width: 110, grow: 3, text: of((one) => one.ProcDescript) },
    {
      id: "status",
      head: "Status",
      width: 120,
      text: of((one) => statusText(one, lists)),
      show: (row) =>
        "AptNum" in row && !isNote(row) ? (
          <Status color={fromArgb(statusIn(row, lists)?.ItemColor ?? 0)}>{statusText(row, lists)}</Status>
        ) : null,
    },
    { id: "kind", head: "Kind", width: 80, isExtra: true, text: of(({ AptStatus }) => kinds[AptStatus] ?? AptStatus) },
    {
      id: "minutes",
      head: "Min",
      width: 40,
      align: "right",
      isExtra: true,
      text: of((one) => String(lengthOf(one))),
      sortBy: by(lengthOf),
    },
    {
      id: "phone",
      head: "Phone",
      width: 92,
      text: of((one) => {
        const patient = patientOf(one);
        return patient?.WirelessPhone || patient?.HmPhone || patient?.WkPhone || "";
      }),
    },
    {
      id: "note",
      head: "Note",
      width: 100,
      grow: 2,
      // An alert is never cut.
      isWrapped: true,
      text: of((one) =>
        [
          ...wordsOf(alertOf(patientOf(one), maySeeAlerts)),
          one.Priority === "ASAP" && "ASAP",
          one.IsNewPatient && "New patient",
          labOf(one),
          one.Note,
        ]
          .filter(Boolean)
          .join(", ")
          .replaceAll("\n", " "),
      ),
    },
  ];
}

const kinds: Partial<Record<Appointment["AptStatus"], string>> = {
  PtNote: "Patient note",
  PtNoteCompleted: "Patient note",
};
