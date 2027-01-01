// SPDX-License-Identifier: AGPL-3.0-or-later
// The file of appointments that the program House Calls reads (FormHouseCalls.cs): one line for each, all in quotes, in this order.
import { ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";
import { addDays, type Day } from "../../../ui/dates";

const heads =
  "LastName FirstName PatientNumber HomePhone WorkNumber EmailAddress SendEmail Address Address2 City State Zip ApptDate ApptTime ApptReason DoctorNumber DoctorName IsNewPatient WirelessPhone";

/** What the list of confirmations answers, and what only other operations know. */
export interface Calls {
  rows: readonly Pick<Schemas["ConfirmationListRow"], "AptNum" | "PatNum" | "AptDateTime" | "ProcDescript">[];
  people: ReadonlyMap<number, Omit<Schemas["ConfirmationListPatient"], "AgeYears">>;
  newOnes: ReadonlySet<number>;
  /** Nothing when the patient's own number is wanted. */
  charts: ReadonlyMap<number, string> | null;
}

/** 01:30 PM, of the practice's own time. */
const clock = (time: string): string => {
  const hour = Number(time.slice(11, 13));
  return `${String(hour % 12 || 12).padStart(2, "0")}:${time.slice(14, 16)} ${hour < 12 ? "AM" : "PM"}`;
};
const line = (cells: readonly string[]) => `${cells.map((cell) => `"${cell.replace(/["\r\n]/g, "")}"`).join(",")}\r\n`;

export function callsFile(
  { rows, people, newOnes, charts }: Calls,
  providers: readonly Pick<ListRows["Providers"], "ProvNum" | "LName">[],
): string {
  const yes = (is: boolean) => (is ? "T" : "F");
  const lines = rows.flatMap(({ AptNum, PatNum, AptDateTime, ProcDescript }) => {
    const one = people.get(PatNum);
    if (!one || !AptDateTime) return [];
    const [year, month, day] = AptDateTime.slice(0, 10).split("-");
    return [
      line([
        one.LName,
        one.Preferred || one.FName,
        charts ? (charts.get(PatNum) ?? "") : String(PatNum),
        one.HmPhone,
        one.WkPhone,
        one.Email,
        yes(one.Email !== ""),
        one.Address ?? "",
        one.Address2 ?? "",
        one.City ?? "",
        one.State ?? "",
        one.Zip ?? "",
        `${month}/${day}/${year}`,
        clock(AptDateTime),
        ProcDescript,
        String(one.PriProv ?? 0),
        providers.find(({ ProvNum }) => ProvNum === one.PriProv)?.LName ?? "",
        yes(newOnes.has(AptNum)),
        one.WirelessPhone,
      ]),
    ];
  });
  return line(heads.split(" ")) + lines.join("");
}

const most = 1_000;
const mostPatients = 200;
/** "All Future" has no last day; the list wants one. */
const lastDay = (from: Day): Day => addDays(from, 3_650);

export async function readCalls(from: Day, to: Day | null, hasCharts: boolean, signal: AbortSignal): Promise<Calls> {
  const until = to ?? lastDay(from);
  const rows: Calls["rows"][number][] = [];
  const people = new Map<number, Schemas["ConfirmationListPatient"]>();
  for (;;) {
    const Query = { DateFrom: from, DateTo: until, Parts: ["Addresses" as const], Offset: rows.length, Limit: most };
    const { data } = await ask("listConfirmations", { Query }, { signal });
    rows.push(...data.Items);
    for (const one of data.Patients) people.set(one.PatNum, one);
    if (data.Items.length === 0 || rows.length >= data.Count) break;
  }
  const newOnes = new Set<number>();
  for (let Offset = 0; ; Offset += most) {
    const Query = {
      AptStatus: "Scheduled",
      IsNewPatient: true,
      DateStart: from,
      DateEnd: until,
      Offset,
      Limit: most,
    } as const;
    const { data } = await ask("listAppointments", { Query }, { signal });
    for (const { AptNum } of data.Items) if (AptNum) newOnes.add(AptNum);
    if (data.Items.length < most) break;
  }
  if (!hasCharts) return { rows, people, newOnes, charts: null };
  const charts = new Map<number, string>();
  const numbers = [...new Set(rows.map(({ PatNum }) => PatNum))];
  for (let at = 0; at < numbers.length; at += mostPatients) {
    const PatNums = numbers.slice(at, at + mostPatients);
    const { data } = await ask("searchPatients", { Body: { PatNums, Limit: mostPatients } }, { signal });
    for (const { PatNum, ChartNumber } of data.Items) charts.set(PatNum, ChartNumber ?? "");
  }
  return { rows, people, newOnes, charts };
}

/** What the practice has set for the link. Nothing when it is turned off. */
export function houseCalls(
  programs: readonly ListRows["Programs"][],
  properties: readonly ListRows["ProgramProperties"][],
): { folder: string; hasCharts: boolean } | null {
  const program = programs.find(({ ProgName, Enabled }) => ProgName === "HouseCalls" && Enabled);
  if (!program) return null;
  const settingOf = (name: string) =>
    properties.find((one) => one.ProgramNum === program.ProgramNum && one.PropertyDesc === name)?.PropertyValue ?? "";
  return {
    folder: settingOf("Export Path"),
    hasCharts: settingOf("Enter 0 to use PatientNum, or 1 to use ChartNum") === "1",
  };
}
