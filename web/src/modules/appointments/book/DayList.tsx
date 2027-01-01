// SPDX-License-Identifier: AGPL-3.0-or-later
// The day in words, for those who can't see or don't want the drawing. The same can be done with each appointment.

import { fromArgb } from "../../../ui/colors";
import { timeText } from "../../../ui/dates";
import { Grid } from "../../../ui/grid/Grid";
import type { MenuEntries } from "../../../ui/Menu";
import { type Appointment, type BookLists, hasTime, lengthOf, minutesOf, type Patient } from "./answers";
import { nameIn, providersOf } from "./facts";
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
  const operatories = new Map(view.operatories.map((one, at) => [one.OperatoryNum, { at, name: one.OpName }]));
  const placeOf = ({ Op }: Appointment) => operatories.get(Op ?? 0)?.at ?? 0;
  const rows = appointments
    .filter((one) => operatories.has(one.Op ?? 0))
    .toSorted(
      (one, other) => minutesOf(one.AptDateTime) - minutesOf(other.AptDateTime) || placeOf(one) - placeOf(other),
    );
  const statusOf = ({ Confirmed }: Appointment) => lists.Defs.find((one) => one.DefNum === Confirmed);
  const timeOf = (time: string | null) => (hasTime(time) ? timeText(minutesOf(time)) : "");
  return (
    <Grid
      label={label}
      rows={rows}
      rowKey={(one) => one.AptNum}
      selected={new Set(selected === null ? [] : [selected])}
      onOpen={onOpen}
      onSelect={(keys) => {
        const one = rows.find(({ AptNum }) => keys.has(AptNum));
        if (one) onOpen(one);
      }}
      menu={([one]) => (one ? menu(one) : [])}
      empty="No appointments."
      columns={[
        {
          id: "time",
          head: "Time",
          width: 75,
          align: "right",
          text: (one) => timeOf(one.AptDateTime),
          sortBy: (one) => minutesOf(one.AptDateTime),
        },
        {
          id: "minutes",
          head: "Min",
          width: 40,
          align: "right",
          text: (one) => String(lengthOf(one)),
          sortBy: lengthOf,
        },
        {
          id: "operatory",
          head: "Operatory",
          width: 90,
          text: (one) => operatories.get(one.Op ?? 0)?.name ?? "",
          sortBy: placeOf,
        },
        { id: "patient", head: "Patient", width: 150, grow: 2, text: (one) => nameIn(patients.get(one.PatNum ?? 0)) },
        {
          id: "status",
          head: "Status",
          width: 110,
          text: (one) => statusOf(one)?.ItemName ?? "",
          look: (one) => {
            const ground = fromArgb(statusOf(one)?.ItemColor ?? 0);
            return ground ? { ground } : undefined;
          },
        },
        { id: "kind", head: "Kind", width: 80, text: ({ AptStatus }) => kinds[AptStatus] ?? AptStatus },
        { id: "arrived", head: "Arrived", width: 75, align: "right", text: (one) => timeOf(one.DateTimeArrived) },
        { id: "provider", head: "Provider", width: 100, text: (one) => providersOf(one, lists) },
        { id: "procedures", head: "Procedures", width: 150, grow: 3, text: (one) => one.ProcDescript },
        { id: "note", head: "Note", width: 100, grow: 2, text: (one) => one.Note.replaceAll("\n", " ") },
      ]}
    />
  );
}

const kinds: Partial<Record<Appointment["AptStatus"], string>> = {
  PtNote: "Patient note",
  PtNoteCompleted: "Patient note",
};
