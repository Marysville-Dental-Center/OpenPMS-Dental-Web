// SPDX-License-Identifier: AGPL-3.0-or-later
// What the tooth chart is given: the marks on the teeth and the procedures, as they were on one day (ToothChartPainter in the Windows app).
import { chartColors, hardwareOn, lastExam, statesOf } from "../../app/picking/marks";
import { drawingsOf, isDone, labelsOf, showsExtractions, treatmentsOf } from "../../app/picking/painting";
import type { Day } from "../../ui/dates";
import type { ChartContent } from "../../ui/tooth-chart/content";
import { type Filter, showsProcedure } from "./filters";
import type { Kept } from "./kept";
import type { Lists } from "./lists";
import type { Chart, Procedure, Row } from "./rows";
import { numberingOf } from "./teeth";

type ProcedureRow = Row & { Procedure: Procedure };
const isProcedure = (row: Row): row is ProcedureRow => row.Procedure !== undefined;

/** The procedures that the chart shows: those the boxes let through, or those of the chosen plans and all that is no plan. */
export function rowsOnTeeth(
  rows: readonly Row[],
  filter: Filter,
  lists: Lists,
  planned: ReadonlySet<number> | null,
): readonly ProcedureRow[] {
  return rows
    .filter(isProcedure)
    .filter((row) =>
      planned
        ? planned.has(row.ObjectNum) || ["C", "Cn", "EC", "EO", "R"].includes(row.Procedure.ProcStatus)
        : showsProcedure(row.Procedure, filter, lists),
    );
}

/**
 * The steps of the slider: each day on which one of these was planned, entered or done, and today. The day of a visit that is still to come is none:
 * nothing on the teeth changes on it. Something that is planned as of a later day is one.
 */
export function daysOf(rows: readonly ProcedureRow[], today: Day): readonly Day[] {
  const days = rows.flatMap((row) => [
    row.Procedure.DateTP,
    row.Procedure.DateEntryC,
    row.Date && row.Date <= today ? row.Date : null,
  ]);
  const known = days.filter((day) => day !== undefined && day !== null);
  return [...new Set([...known, today])].toSorted() as Day[];
}

/**
 * The procedures as they stood on a day. Planned later: not there. Done later but planned by then: planned. `notYet` are those left out,
 * and `turned` those that are drawn as planned.
 */
function onDay(rows: readonly ProcedureRow[], day: Day) {
  const drawn: ProcedureRow[] = [];
  const notYet: ProcedureRow[] = [];
  const turned: ProcedureRow[] = [];
  for (const row of rows) {
    const { ProcStatus, DateTP = "", DateEntryC = "" } = row.Procedure;
    const isLater = day < DateEntryC;
    if (day < DateTP || (isLater && ProcStatus !== "C" && ProcStatus !== "TP")) notYet.push(row);
    else if (isLater && ProcStatus === "C") {
      const before: ProcedureRow = { ...row, Procedure: { ...row.Procedure, ProcStatus: "TP" } };
      turned.push(before);
      drawn.push(before);
    } else drawn.push(row);
  }
  return { drawn, notYet, turned };
}

/** Whose completed work keeps its color, for a user who wants to tell their own from that of others. Null: nobody asks. */
export function ownProviders(chart: Chart, lists: Lists, UserNum: number, today: Day): ReadonlySet<number> | null {
  if (lists.own(UserNum, "ToothChartUsesDiffColorByProv") === undefined) return null;
  const mine = lists.user(UserNum)?.ProvNum;
  if (mine) return new Set([mine]);
  const seeing = (chart.Appointments ?? [])
    .filter((one) => one.PatNum === chart.PatNum && one.AptDateTime?.startsWith(today))
    .flatMap(({ ProvNum }) => (ProvNum ? [ProvNum] : []));
  if (seeing.length > 0) return new Set(seeing);
  const primary = chart.Family.Members.find((one) => one.PatNum === chart.PatNum)?.PriProv;
  return new Set(primary ? [primary] : []);
}

// ---- All together ----------------------------------------------------------------------------------------------------------------------

export interface OnTeeth {
  content: ChartContent;
  /** The line under the slider: texts of codes that paint nothing on a tooth. */
  below: string;
}

const lastOnly: Kept["ortho"] = { of: null, day: null, showsGraphics: true, showsHidden: false };

export function onTeeth(
  chart: Chart,
  rows: readonly ProcedureRow[],
  day: Day,
  lists: Lists,
  own: ReadonlySet<number> | null,
  /** What was chosen in the tab Ortho. By itself the last exam shows. */
  ortho: Kept["ortho"] = lastOnly,
): OnTeeth {
  const { drawn, notYet, turned } = onDay(rows, day);
  const codeOf = (row: ProcedureRow) => lists.code(row.Procedure.CodeNum);

  // A tooth that was taken out later was still there.
  const stillThere = new Set(
    [...notYet.filter((row) => isDone(row.Procedure.ProcStatus)), ...turned]
      .filter((row) => codeOf(row)?.PaintType === "Extraction")
      .map((row) => row.Procedure.ToothNum),
  );
  const marks = (chart.ToothInitials ?? []).filter(
    (mark) => !(mark.InitialType === "Missing" && stillThere.has(mark.ToothNum)),
  );

  const painting = {
    colors: lists.defsOf("ChartGraphicColors"),
    showsExtractions: showsExtractions(lists.setting("ToothChartShowCompletedExtractions")),
  };
  const treatments = drawn.flatMap((row) =>
    treatmentsOf(row.Procedure, codeOf(row), painting, own !== null && !own.has(row.ProvNum ?? 0)),
  );
  const hardware = ortho.showsGraphics ? (chart.OrthoHardwares ?? []) : [];
  const exam = (ortho.of === chart.PatNum && ortho.day) || lastExam(hardware);
  const { brackets, wires } = hardwareOn(
    hardware.filter(({ DateExam, IsHidden }) => DateExam === exam && (ortho.showsHidden || !IsHidden)),
    (spec) => lists.hardware(spec)?.ItemColor,
  );

  const below = drawn
    .filter((row) => !row.Procedure.HideGraphics && codeOf(row)?.PaintType === "TextBelow" && codeOf(row)?.PaintText)
    .toSorted((one, other) => (one.Date ?? "").localeCompare(other.Date ?? ""))
    .map((row) => codeOf(row)?.PaintText)
    .join("; ");

  return {
    content: {
      teeth: statesOf(marks),
      treatments: [...treatments, ...brackets],
      wires,
      drawings: drawingsOf(marks),
      labels: labelsOf(marks),
      numbering: numberingOf(lists.pref("UseInternationalToothNumbers")),
      colors: chartColors(painting.colors),
    },
    below,
  };
}
