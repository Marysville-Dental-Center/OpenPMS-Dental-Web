// SPDX-License-Identifier: AGPL-3.0-or-later
// In the head of a group: when it is done, or the button Schedule as long as part of it has no day yet.
import type { Operations } from "../../api/types";
import { useApi } from "../../app/data";
import type { PanelInputs } from "../../app/panels";
import { type Day, shortDate, timeText } from "../../ui/dates";
import type { Plan, PlannedRow, SavedRow } from "./answers";

type Shown = Operations["getPatientAppointments"]["Answer"]["Items"][number];

/** 10:00 AM, of a moment with the practice's offset. */
export function timeOf(moment: string): string {
  const [hour = 0, minute = 0] = moment.slice(11, 16).split(":").map(Number);
  return timeText(hour * 60 + minute);
}

export interface Visit {
  AptNum: number;
  /**
   * "01/14/2027, 10:00 AM", or "Today, 9:00 AM". Without its time as long as the appointments aren't read, or can't be. Where others of the group
   * aren't on it: "3 of 27 on 01/14/2027, 10:00 AM".
   */
  text: string;
}
export interface GroupSchedule {
  /** The appointments of the group that have a day, the earliest first. */
  visits: readonly Visit[];
  /** What Schedule opens: for the procedures that have no day. null: each has one, or is done. */
  toSchedule: PanelInputs["appointment"] | null;
}

type Row = Pick<PlannedRow | SavedRow, "AptNum" | "AptStatus" | "PlannedAptNum"> & { ProcNum: number };

/** The rows of a plan as they are stored, by the number of their procedure. */
export const appointmentsOf = (plan: Pick<Plan, "Rows" | "SavedRows">): ReadonlyMap<number, Row> => {
  const saved = (plan.SavedRows ?? []).flatMap((row) =>
    row.ProcNumOrig ? [{ ...row, ProcNum: row.ProcNumOrig }] : [],
  );
  return new Map([...(plan.Rows ?? []), ...saved].map((row: Row) => [row.ProcNum, row]));
};

/** The one number that all of them have. */
function shared(rows: readonly Row[], field: "AptNum" | "PlannedAptNum"): number | null {
  const number = rows[0]?.[field] ?? null;
  return rows.every((row) => row[field] === number) ? number : null;
}

export function scheduleOf(
  PatNum: number,
  rows: readonly { ProcNum: number | null; isDone: boolean }[],
  stored: ReadonlyMap<number, Row>,
  appointments: readonly Pick<Shown, "AptNum" | "AptDateTime">[] | undefined,
  today: Day,
): GroupSchedule {
  const open = rows.flatMap(({ ProcNum, isDone }) => {
    const row = ProcNum === null || isDone ? undefined : stored.get(ProcNum);
    return row ? [row] : [];
  });
  const hasDay = (row: Row) => row.AptNum !== null && row.AptStatus === "Scheduled";
  const numbers = [...new Set(open.filter(hasDay).map((row) => row.AptNum as number))];
  const visits = numbers
    .map((AptNum) => ({ AptNum, moment: appointments?.find((one) => one.AptNum === AptNum)?.AptDateTime ?? "" }))
    .sort((one, other) => one.moment.localeCompare(other.moment))
    .map(({ AptNum, moment }): Visit => {
      const count = open.filter((row) => hasDay(row) && row.AptNum === AptNum).length;
      const some = count < rows.length ? `${count} of ${rows.length} ` : "";
      if (!moment) return { AptNum, text: some ? `${some}scheduled` : "Scheduled" };
      const day = moment.slice(0, 10);
      const on = day === today ? (some ? "today" : "Today") : `${some && "on "}${shortDate(day)}`;
      return { AptNum, text: `${some}${on}, ${timeOf(moment)}` };
    });
  const rest = open.filter((row) => !hasDay(row));
  if (rest.length === 0) return { visits, toSchedule: null };
  // An appointment that they are on already, on the unscheduled list or planned, gets its day. No second one is made beside it. A broken one
  // stays what it was, a visit that didn't take place.
  const waiting = rest.every((row) => row.AptStatus === "UnschedList") ? shared(rest, "AptNum") : null;
  const AptNum = waiting ?? shared(rest, "PlannedAptNum");
  return { visits, toSchedule: AptNum ? { AptNum } : { PatNum, ProcNums: rest.map((row) => row.ProcNum) } };
}

/** The patient's appointments with their times, when a row of the plan is on one. */
export function useAppointments(PatNum: number, plan: Plan | undefined): readonly Shown[] | undefined {
  const isOn = plan !== undefined && [...appointmentsOf(plan).values()].some((row) => row.AptStatus === "Scheduled");
  const { data } = useApi("getPatientAppointments", { Path: { PatNum } }, { isOn, isReread: true });
  return isOn && data?.data.Patient.PatNum === PatNum ? data.data.Items : undefined;
}
