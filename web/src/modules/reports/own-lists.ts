// SPDX-License-Identifier: AGPL-3.0-or-later
// Lists whose columns and conditions somebody chooses: their columns say more than those of other reports.
import { useEffect, useMemo, useRef } from "react";
import { useTell } from "../../app/notice";
import { useSave } from "../../app/saving";
import { shortDate, timeText } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { namedBy } from "./choices";
import type { Condition } from "./conditions";
import { columnsOf, type Line, linesOf } from "./table";
import type { Work } from "./work";

const cellAt = (line: Line, at: number) => line.cells[at];

/** A patient's number in a column is their name, where the answer has it. */
export const patientsRaw: Work = {
  useSheets: ({ run }, { Report }, names) =>
    useMemo(
      () =>
        (run?.Tables ?? []).map((table) => {
          const at = new Map(table.Columns.map(({ Key }, index) => [Key, index]));
          const isAsked = new Set((run?.Used.Options.Fields as readonly string[] | undefined) ?? []);
          const columns = columnsOf(Report, table, names)
            // Asked for with the number of somebody; by itself only where it was chosen by itself.
            .filter(({ id }) => id !== "ReferralPatientFullName" || !at.has("ReferralPatNum"))
            .map((column): Column<Line> => {
              const by = at.get(namedBy(column.id) ?? "");
              if (by === undefined) return column;
              const text = (line: Line) => String(cellAt(line, by) ?? "") || column.text(line);
              return { ...column, width: 130, grow: 1, align: "left", text, sortBy: text };
            });
          const full = at.get("PatientFullName");
          const wanted: readonly Column<Line>[] =
            full !== undefined && isAsked.has("PatientFullName") && !columns.some(({ id }) => id === "PatientFullName")
              ? [
                  {
                    id: "PatientFullName",
                    head: "Patient",
                    width: 160,
                    grow: 1,
                    text: (line) => String(cellAt(line, full) ?? ""),
                  },
                ]
              : [];
          return { title: "Patients", columns: [...wanted, ...columns], lines: linesOf(table, names) };
        }),
      [run, names, Report],
    ),
};

const headsOf: Readonly<Record<string, string>> = {
  ProblemDate: "Date Diagnosed",
  MedicationDate: "Prescription Date",
  AllergyDate: "Date of Allergic Reaction",
  LabValue: "Lab Value",
  LabDate: "Lab Date",
  CommPref: "Communication Preference",
};
/** "20261231093000-0800" as "12/31/2026 9:30 AM"; midnight is a day without a time. */
export function storedTime(text: string): string {
  const [, year, month = "01", day = "01", hour, minute = "00"] =
    /^(\d{4})(\d\d)?(\d\d)?(\d\d)?(\d\d)?/.exec(text) ?? [];
  if (!year) return text;
  const minutes = Number(hour ?? 0) * 60 + Number(minute);
  return [shortDate(`${year}-${month}-${day}`), minutes > 0 && timeText(minutes)].filter(Boolean).join(" ");
}

/** Each condition has its own columns, and their heads say which it was. */
export const ehrPatients: Work = {
  useSheets: ({ run }, { Report }, names) => {
    const { save } = useSave("createEhrMeasureEvent", { hasOwnRule: true });
    const tell = useTell();
    const counted = useRef<string>(undefined);
    // The measures count how often the practice makes such a list.
    useEffect(() => {
      if (!run || counted.current === run.RunId) return;
      counted.current = run.RunId;
      void save({ Body: { DateTEvent: new Date().toISOString(), EventType: "PatientList" } }).then((saved) => {
        if (!saved.ok) tell({ kind: "warning", text: "This list wasn't counted for the EHR measures." });
      });
    }, [run, save, tell]);
    return useMemo(
      () =>
        (run?.Tables ?? []).map((table) => {
          const conditions = (run?.Used.Options.Where as readonly Condition[] | undefined) ?? [];
          const columns = columnsOf(Report, table, names).map((column): Column<Line> => {
            const [, key = column.id, place] = /^(\w+?)_(\d+)$/.exec(column.id) ?? [];
            const of = place === undefined ? undefined : conditions[Number(place)];
            const words = of && /^(Problem|Medication|Allergy|Lab)/.test(key) ? `: ${of.Values.join("")}` : "";
            const head = `${headsOf[key] ?? key}${place === undefined ? "" : words}`;
            if (place === undefined && !headsOf[key]) return column;
            return {
              ...column,
              head,
              width: Math.max(column.width, head.length * 7 + 24),
              ...(key === "LabDate" && { text: (line: Line) => storedTime(column.text(line)) }),
            };
          });
          return { title: "Patients", columns, lines: linesOf(table, names) };
        }),
      [run, names, Report],
    );
  },
};
