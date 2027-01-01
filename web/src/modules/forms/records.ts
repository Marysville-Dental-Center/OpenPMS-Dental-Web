// SPDX-License-Identifier: AGPL-3.0-or-later
// A patient's procedures and appointments, as one chooses from them before a sheet is filled. After SheetRecords.cs of the Windows app.
import type { Schemas } from "../../api/types";
import { type ListRows, type Lists, prefOf } from "../../app/lists";
import { shortDate, timeText } from "../../ui/dates";
import { isFront, isToothId, type Numbering, toothLabel } from "../../ui/tooth-chart/teeth";

type Records = Schemas["RecordsForSheet"];
export type Procedure = NonNullable<Records["Procedures"]>[number];
export type Appointment = NonNullable<Records["Appointments"]>[number];

const numberings: readonly Numbering[] = ["universal", "fdi", "haderup", "palmer"];
export const numberingOf = (Prefs: Lists<"Prefs">["Prefs"]): Numbering =>
  numberings[Number(prefOf(Prefs, "UseInternationalToothNumbers"))] ?? "universal";

export const toothOf = ({ ToothNum }: Procedure, numbering: Numbering): string =>
  isToothId(ToothNum) ? toothLabel(ToothNum, numbering) : ToothNum;

/** The fifth class of a surface is stored as V, or marked beside an L. */
export function surfaceOf(
  { Surf, ToothNum, CodeNum, IsLingualClassV }: Procedure,
  codes: ReadonlyMap<number, ListRows["ProcedureCodes"]>,
): string {
  if (codes.get(CodeNum)?.TreatArea !== "Surf") return Surf;
  const marked = IsLingualClassV ? Surf.replace(/L(?!5)/, "L5") : Surf;
  return marked.replaceAll("V", isToothId(ToothNum) && isFront(ToothNum) ? "F5" : "B5");
}

export const procedureStatus = ({ IsInProcess, ProcStatus }: Procedure): string =>
  IsInProcess ? "In Process" : ProcStatus === "None" ? "" : ProcStatus;

const statuses: Partial<Record<Appointment["AptStatus"], string>> = {
  UnschedList: "Unscheduled",
  PtNote: "Patient note",
  PtNoteCompleted: "Patient note",
};

/** "1/12/2027 9:00 AM, Scheduled": a moment of the API is in the practice's own time already. */
export function appointmentText({ AptDateTime, AptStatus, ProcDescript }: Appointment): string {
  const when = momentText(AptDateTime);
  return [when, statuses[AptStatus] ?? AptStatus, ProcDescript].filter(Boolean).join(", ");
}

/** A moment as the API writes it, in the practice's own time: "12/31/2026 9:00 AM". */
export function momentText(moment: string | null | undefined): string {
  const found = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)/.exec(moment ?? "");
  if (!found?.[1]) return "";
  return `${shortDate(found[1])} ${timeText(Number(found[2]) * 60 + Number(found[3]))}`;
}
