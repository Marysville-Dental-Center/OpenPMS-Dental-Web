// SPDX-License-Identifier: AGPL-3.0-or-later
// The columns of a list of reports: of one patient, and of all of them.
import { useMemo } from "react";
import { useInPractice } from "../../app/clock";
import type { ListRows } from "../../app/lists";
import { shortDate, timeText } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { Status } from "../../ui/Mark";
import { type ReportRow, reportState } from "./results";

export const keyOfReport = (row: ReportRow) => row.MedLabNum;
/** "Demo, Ines A", and nothing for a report that is nobody's yet. */
const nameOf = ({ LName, FName, MiddleI }: ReportRow): string =>
  [LName, [FName, MiddleI].filter(Boolean).join(" ")].filter(Boolean).join(", ");

export function useReportColumns(
  providers: readonly ListRows["Providers"][] | undefined,
  hasPatient = false,
): readonly Column<ReportRow>[] {
  const inPractice = useInPractice();
  return useMemo(() => {
    const when = (time: string | null) => {
      if (!time) return "";
      const { day, minutes } = inPractice(time);
      return `${shortDate(day)} ${timeText(minutes)}`;
    };
    const patient: Column<ReportRow> = {
      id: "patient",
      head: "Patient",
      width: 170,
      text: (row) => (row.PatNum ? nameOf(row) : "Not attached"),
      sortBy: nameOf,
    };
    return [
      {
        id: "reported",
        head: "Date & Time Reported",
        width: 168,
        text: (row) => when(row.DateTimeReported),
        sortBy: (row) => row.DateTimeReported ?? "",
      },
      {
        id: "entered",
        head: "Date & Time Entered",
        width: 168,
        text: (row) => when(row.DateTimeEntered),
        sortBy: (row) => row.DateTimeEntered ?? "",
      },
      {
        id: "status",
        head: "Status",
        width: 120,
        text: (row) => reportState(row)?.text ?? "",
        show: (row) => {
          const state = reportState(row);
          return state && <Status kind={state.kind}>{state.text}</Status>;
        },
      },
      ...(hasPatient ? [patient] : []),
      {
        id: "provider",
        head: "Provider",
        width: 90,
        text: (row) => providers?.find((one) => one.ProvNum === row.ProvNum)?.Abbr ?? "",
      },
      { id: "specimen", head: "Specimen ID", width: 110, text: (row) => row.SpecimenID },
      {
        id: "tests",
        head: "Test(s) Description",
        width: 200,
        grow: 1,
        text: (row) => row.ObsTestDescripts.join(", "),
        hint: (row) => row.ObsTestDescripts.join(", "),
      },
    ];
  }, [inPractice, providers, hasPatient]);
}
