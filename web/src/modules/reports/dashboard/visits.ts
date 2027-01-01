// SPDX-License-Identifier: AGPL-3.0-or-later
// The appointments in a dashboard (DashApptGrid): what the first column says, which colors the row has, and which planned ones show.
import type { Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";

export type Visit = Schemas["PatientAppointmentShown"];
export interface VisitLine {
  one: Visit;
  status: string;
  /** Place of the text's color in ProgNoteColors; the ground is the next one. */
  ink: number;
  /** Notes, planned and unscheduled ones have a day that means nothing here. */
  hasDay: boolean;
}

const fixed: Partial<Record<Visit["AptStatus"], { status: string; ink: number; hasDay: boolean }>> = {
  PtNote: { status: "Patient note", ink: 18, hasDay: false },
  PtNoteCompleted: { status: "Patient note, completed", ink: 20, hasDay: false },
  Broken: { status: "Broken", ink: 14, hasDay: true },
  UnschedList: { status: "Unscheduled", ink: 14, hasDay: false },
};

/** The planned ones come behind the others, and only those of which nothing completed was made. */
export function visitsOf(all: readonly Visit[], today: Day): readonly VisitLine[] {
  const isDone = (one: Visit) => all.some((each) => each.NextAptNum === one.AptNum && each.AptStatus === "Complete");
  const isScheduled = (one: Visit) =>
    all.some((each) => each.NextAptNum === one.AptNum && each.AptStatus === "Scheduled");
  const planned = all
    .filter((one) => one.AptStatus === "Planned" && !isDone(one))
    .toSorted((one, other) => one.ItemOrderPlanned - other.ItemOrderPlanned);
  return [
    ...all
      .filter((one) => one.AptStatus !== "Planned")
      .map((one): VisitLine => {
        const known = fixed[one.AptStatus];
        if (known) return { one, ...known };
        const day = one.AptDateTime?.slice(0, 10) ?? "";
        const isToday = day === today;
        return {
          one,
          status: isToday ? "Today" : one.AptStatus,
          ink: day < today ? 10 : isToday ? 8 : 12,
          hasDay: day !== "",
        };
      }),
    ...planned.map(
      (one, at): VisitLine => ({
        one,
        status: `Planned #${at + 1}${isScheduled(one) ? " (Scheduled)" : ""}`,
        ink: 16,
        hasDay: false,
      }),
    ),
  ];
}
