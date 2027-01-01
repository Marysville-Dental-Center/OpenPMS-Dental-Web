// SPDX-License-Identifier: AGPL-3.0-or-later
// Hours, notes and holidays: what the calendar writes of them, and one day as it is edited and saved (FormScheduleDayEdit, FormScheduleEdit).
import type { Schemas } from "../../api/types";
import { timeText } from "../../ui/dates";
import type { Names } from "./people";

export type Row = Schemas["ScheduleMonthRow"];

/** "08:30:00" as minutes after midnight. */
export const minutesOf = (time: string | undefined): number => {
  const [hours = "0", minutes = "0"] = (time ?? "").split(":");
  return Number(hours) * 60 + Number(minutes);
};
const two = (number: number) => String(number).padStart(2, "0");
export const timeOf = (minutes: number): string => `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}:00`;

/** As short as it can be read: 8 – 5, 8:30 – 12. */
export function spanText(start: number, stop: number): string {
  const short = (minutes: number) => timeText(minutes, { isShort: true }).replace(":00", "");
  return `${short(start)} – ${short(stop)}`;
}
export const fullSpan = (start: number, stop: number): string => `${timeText(start)} to ${timeText(stop)}`;

/** Without times it is a note, or a holiday. */
export const isTimed = ({ StartTime, StopTime }: { StartTime?: string; StopTime?: string }): boolean =>
  minutesOf(StartTime) !== 0 || minutesOf(StopTime) !== 0;
export const isHoliday = ({ SchedType, Status }: { SchedType?: string; Status?: string }): boolean =>
  SchedType === "Practice" && Status === "Holiday";

/** Whose it is, so that the same person's blocks are counted together. */
export const whoseOf = ({
  ProvNum,
  EmployeeNum,
}: {
  ProvNum?: number | null;
  EmployeeNum?: number | null;
}): string | null => (ProvNum ? `p${ProvNum}` : EmployeeNum ? `e${EmployeeNum}` : null);

// ---- One day, as it is edited ---------------------------------------------------------------------------------------------------------------

export interface Block {
  /** Nothing for a new one. */
  ScheduleNum: number | null;
  SchedType: "Practice" | "Provider" | "Employee";
  ProvNum: number | null;
  EmployeeNum: number | null;
  /** Nothing for a note and a holiday. */
  times: { start: number | null; stop: number | null } | null;
  isHoliday: boolean;
  Note: string;
  ClinicNum: number | null;
  ops: readonly number[];
}
/** By a key of its own each, so that what a colleague adds to the day meanwhile stays beside what is typed here. `null`: deleted. */
export type DayBlocks = Readonly<Record<string, Block | null>>;

export function blockOf(one: Schemas["ScheduleBlock"]): Block {
  return {
    ScheduleNum: one.ScheduleNum ?? null,
    SchedType: one.SchedType === "Provider" || one.SchedType === "Employee" ? one.SchedType : "Practice",
    ProvNum: one.ProvNum || null,
    EmployeeNum: one.EmployeeNum || null,
    times: isTimed(one) ? { start: minutesOf(one.StartTime), stop: minutesOf(one.StopTime) } : null,
    isHoliday: isHoliday(one),
    Note: one.Note ?? "",
    ClinicNum: one.ClinicNum || null,
    ops: one.OperatoryNums,
  };
}
export const blocksOf = (items: readonly Schemas["ScheduleBlock"][]): DayBlocks =>
  Object.fromEntries(items.map((one) => [`s${one.ScheduleNum}`, blockOf(one)]));

const openTime = { start: 8 * 60, stop: 17 * 60 };
export const noBlock: Block = {
  ScheduleNum: null,
  SchedType: "Practice",
  ProvNum: null,
  EmployeeNum: null,
  times: null,
  isHoliday: false,
  Note: "",
  ClinicNum: null,
  ops: [],
};
/** What is proposed for a new time: 8 to 5. */
export const newTimes = openTime;

/** One for each person, alike but for whose it is. */
export function forPeople(block: Block, ProvNums: Iterable<number>, EmployeeNums: Iterable<number>): readonly Block[] {
  return [
    ...[...ProvNums].map((ProvNum): Block => ({ ...block, SchedType: "Provider", ProvNum, EmployeeNum: null })),
    ...[...EmployeeNums].map((EmployeeNum): Block => ({ ...block, SchedType: "Employee", EmployeeNum, ProvNum: null })),
  ];
}

/** What is wrong with one, in the words of the window; the server looks at all of it again. */
export function faultOf({ times, isHoliday: isOff, Note }: Block): string | null {
  if (times) {
    if (times.start === null || times.stop === null) return "Enter both times.";
    return times.stop > times.start ? null : "Stop time must be later than start time.";
  }
  return isOff || Note.trim() ? null : "Please enter a note first.";
}

/** One holiday a day, for the practice or for a clinic, never both. */
export function holidayFault(blocks: DayBlocks, ClinicNum: number | null, own?: string): string | null {
  const others = Object.entries(blocks).filter(([key, one]) => key !== own && one?.isHoliday);
  const clashes = others.some(([, one]) => !one?.ClinicNum || !ClinicNum || one.ClinicNum === ClinicNum);
  return clashes ? "There is already a Holiday for the practice or clinic on this date." : null;
}

export const itemOf = (one: Block): Schemas["ScheduleDayItem"] => ({
  ...(one.ScheduleNum !== null && { ScheduleNum: one.ScheduleNum }),
  SchedType: one.SchedType,
  ProvNum: one.ProvNum,
  EmployeeNum: one.EmployeeNum,
  StartTime: timeOf(one.times?.start ?? 0),
  StopTime: timeOf(one.times?.stop ?? 0),
  Status: one.isHoliday ? "Holiday" : "Open",
  Note: one.Note,
  ClinicNum: one.ClinicNum,
  OperatoryNums: [...one.ops],
});

/** The order of the window: what is the practice's, the providers in their places, the employees by name, each by time. */
export function inOrder(blocks: DayBlocks, names: Names): readonly (readonly [key: string, block: Block])[] {
  const kinds = { Practice: 0, Provider: 1, Employee: 2 };
  const placeOf = (one: Block) => names.place(one.ProvNum, one.EmployeeNum);
  return Object.entries(blocks)
    .filter((entry): entry is [string, Block] => entry[1] !== null)
    .sort(
      ([a, one], [b, other]) =>
        kinds[one.SchedType] - kinds[other.SchedType] ||
        Number(other.isHoliday) - Number(one.isHoliday) ||
        placeOf(one) - placeOf(other) ||
        (one.times?.start ?? 0) - (other.times?.start ?? 0) ||
        (one.ScheduleNum ?? Number.MAX_SAFE_INTEGER) - (other.ScheduleNum ?? Number.MAX_SAFE_INTEGER) ||
        a.localeCompare(b, "en", { numeric: true }),
    );
}
