// SPDX-License-Identifier: AGPL-3.0-or-later
// What the chart has for the summary of a visit: what was completed that day with its notes, what is planned next, and the next appointment. After
// DocumentSourceReader.cs of the Windows app. Chart texts go in as they are; the server takes the patient's identifiers out of them.
import { type Day, longDate, shortDate, timeText } from "../../../ui/dates";
import { phoneText } from "../../../ui/phone";
import type { Lists } from "../lists";
import { type Chart, dayOf, groupCode, type Procedure, type Row, surfacesOf } from "../rows";
import { numberingOf, showRange, showTooth } from "../teeth";
import type { Names, Source } from "./request";

/** A code that was completed, which the practice's own aftercare goes by. */
export interface Code {
  CodeNum: number;
  ProcCode: string;
  Descript: string;
}
/** An exam or an X-ray: nothing that a patient looks after at home. */
export const isDiagnostic = ({ ProcCode }: Code): boolean => /^D0/i.test(ProcCode);

type Done = Row & { Procedure: Procedure };
const isOf =
  (status: Procedure["ProcStatus"]) =>
  (row: Row): row is Done =>
    row.Procedure?.ProcStatus === status;
const mostVisits = 20;
const mostPlanned = 30;

/** The days on which something was completed, the last first. */
export const visitDays = (rows: readonly Row[]): readonly Day[] =>
  [...new Set(rows.filter(isOf("C")).flatMap((row) => dayOf(row.Date) ?? []))].sort().reverse().slice(0, mostVisits);

/** "December 8, 2026", as it reads in a letter. */
const written = (day: Day | null): string =>
  day
    ? new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
        timeZone: "UTC",
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "";

export function sourcesOf(
  rows: readonly Row[],
  { Appointments = [] }: Pick<Chart, "Appointments">,
  day: Day,
  lists: Lists,
  /** Now, as the API writes the practice's time: "2026-12-08T09:30". */
  now: string,
): { sources: Source[]; codes: Code[]; ProvNum: number } {
  const numbering = numberingOf(lists.pref("UseInternationalToothNumbers"));
  const what = ({ Procedure: one }: Done): string => {
    const code = lists.code(one.CodeNum);
    const { ToothNum = "", ToothRange = "", Surf = "" } = one;
    const surfaces = surfacesOf(code?.TreatArea, one, numbering);
    const places: Partial<Record<string, string>> = {
      Surf: `surfaces ${surfaces}`,
      Quad: `quadrant ${Surf}`,
      Sextant: `sextant ${surfaces}`,
      Arch: Surf === "U" ? "upper arch" : "lower arch",
    };
    return [
      `${code?.ProcCode ?? ""} ${code?.Descript ?? ""}`.trim(),
      ToothNum
        ? `tooth ${showTooth(ToothNum, numbering)}`
        : ToothRange && `teeth ${showRange(ToothRange, numbering).replaceAll(",", ", ")}`,
      Surf && places[code?.TreatArea ?? ""],
    ]
      .filter(Boolean)
      .join(", ");
  };
  /** The newest version: an older one was changed. */
  const noteOf = ({ Procedure: { Notes = [] } }: Done): string => Notes[0]?.Note?.trim() ?? "";
  const byTooth = (one: Done) => Number(one.Procedure.ToothNum) || 0;
  const completed = rows
    .filter(isOf("C"))
    .filter((row) => dayOf(row.Date) === day)
    .toSorted((one, other) => byTooth(one) - byTooth(other) || one.ObjectNum - other.ObjectNum);
  const date = written(day);
  const numbers = new Set(completed.map((one) => one.ObjectNum));
  const groups = rows.filter(
    (row): row is Done =>
      lists.code(row.Procedure?.CodeNum)?.ProcCode === groupCode &&
      row.Procedure?.ProcStatus !== "D" &&
      (row.Procedure?.GroupProcNums ?? []).some((one) => numbers.has(one)),
  );
  const order = new Map(lists.defsOf("TxPriorities").map((one, at) => [one.DefNum, at]));
  const rankOf = ({ Procedure: { Priority } }: Done) => (Priority ? (order.get(Priority) ?? 9_998) : 9_999);
  const planned = rows
    .filter(isOf("TP"))
    .toSorted((one, other) => rankOf(one) - rankOf(other) || one.ObjectNum - other.ObjectNum)
    .slice(0, mostPlanned);
  const next = Appointments.filter((one) => one.AptStatus === "Scheduled" && (one.AptDateTime ?? "").slice(0, 16) > now)
    .toSorted((one, other) => (one.AptDateTime ?? "").localeCompare(other.AptDateTime ?? ""))
    .at(0);

  const sources: Source[] = [
    ...completed.map((one): Source => {
      const diagnosis = lists.def(one.Procedure.Dx)?.ItemName;
      return {
        heading: "Completed at the visit",
        what: what(one),
        from: `Completed, ${shortDate(day)}`,
        text: `${date}: ${what(one)}, completed${diagnosis ? `; diagnosis: ${diagnosis}` : ""}`,
      };
    }),
    ...completed
      .filter((one) => noteOf(one))
      .map(
        (one): Source => ({
          heading: "Notes",
          what: `Note of ${what(one)}`,
          from: `Procedure note, ${shortDate(day)}`,
          text: `${date}, note of ${what(one)}:\n${noteOf(one)}`,
        }),
      ),
    ...groups
      .filter((one) => noteOf(one))
      .map(
        (one): Source => ({
          heading: "Notes",
          what: "The visit's note",
          from: `Group note, ${shortDate(dayOf(one.Date) ?? day)}`,
          text: `${written(dayOf(one.Date) ?? day)}, the visit's note:\n${noteOf(one)}`,
        }),
      ),
    ...planned.map((one): Source => {
      const priority = lists.def(one.Procedure.Priority)?.ItemName;
      const words = priority ? `, priority ${priority}` : "";
      return {
        heading: "Planned treatment",
        what: what(one),
        from: `Treatment plan${words}`,
        text: `${what(one)}${words}`,
      };
    }),
  ];
  const at = dayOf(next?.AptDateTime);
  if (next?.AptDateTime && at) {
    const minutes = Number(next.AptDateTime.slice(11, 13)) * 60 + Number(next.AptDateTime.slice(14, 16));
    const work = rows
      .filter((row): row is Done => row.Procedure?.AptNum === next.AptNum && row.Procedure?.ProcStatus !== "D")
      .map(what)
      .join("; ");
    sources.push({
      heading: "Next appointment",
      what: "The next appointment",
      from: `Appointment, ${shortDate(at)}`,
      text: `${longDate(at)}, ${timeText(minutes)}${work ? `, for: ${work}` : ""}`,
    });
  }
  const codes = [...new Set(completed.map((one) => one.Procedure.CodeNum))].map((CodeNum) => {
    const code = lists.code(CodeNum);
    return { CodeNum, ProcCode: code?.ProcCode ?? "", Descript: code?.Descript ?? "" };
  });
  // The dentist's name goes on the summary where one worked at the visit, else the hygienist's.
  const providers = completed.map((one) => one.ProvNum ?? 0);
  const ProvNum = providers.find((one) => lists.provider(one)?.IsSecondary === false) ?? providers[0] ?? 0;
  return { sources, codes, ProvNum };
}

export function namesOf(chart: Chart, ProvNum: number, lists: Lists): Names {
  const person = chart.Family.Members.find((one) => one.PatNum === chart.PatNum);
  const { FName = "", LName = "", Preferred = "", ClinicNum, PriProv } = person ?? {};
  const clinic = lists.hasClinics ? lists.clinic(ClinicNum) : undefined;
  const provider = lists.provider(ProvNum || PriProv);
  const middle = provider?.MI ? `${provider.MI}${provider.MI.length === 1 ? "." : ""}` : "";
  const name = [provider?.FName, middle, provider?.LName].filter(Boolean).join(" ");
  return {
    patient: Preferred.trim() || FName,
    all: [`${FName} ${LName}`.trim(), `${LName}, ${FName}`, FName, LName, Preferred].filter((one) => one.trim()),
    doctor: [name, provider?.Suffix].filter(Boolean).join(", "),
    practice: clinic?.Description.trim() || lists.pref("PracticeTitle"),
    phone: phoneText(clinic?.Phone?.trim() || lists.pref("PracticePhone")),
  };
}
