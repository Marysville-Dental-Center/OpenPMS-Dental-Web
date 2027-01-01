// SPDX-License-Identifier: AGPL-3.0-or-later
// The question when one leaves the Chart (PlannedApptPromptHelper in the Windows app): something was planned today, and the patient has no next
// visit for it yet. Diagnostics, X-rays and prevention don't count, as these come with the recall.
import { useBlocker } from "@tanstack/react-router";
import { type ListRows, useLists } from "../../../app/lists";
import { useRights } from "../../../app/rights";
import { useAsk } from "../../../ui/Dialog";
import type { Day } from "../../../ui/dates";
import type { Lists } from "../lists";
import { type Chart, dayOf, groupCode, type Row } from "../rows";
import type { Planned } from "./planned";
import { usePlanned } from "./usePlanned";

type Category = Pick<ListRows["CovCats"], "CovCatNum" | "EbenefitCat" | "IsHidden">;
type Span = Pick<ListRows["CovSpans"], "CovCatNum" | "FromCode" | "ToCode">;

const notCounted: ReadonlySet<string> = new Set(["Diagnostic", "DiagnosticXRay", "RoutinePreventive"]);

/** Whether a code is of diagnostics, X-rays or prevention, by the practice's insurance categories. */
export function isCheckup(code: string, categories: readonly Category[], spans: readonly Span[]): boolean {
  const own = new Set(
    categories.filter((one) => !one.IsHidden && notCounted.has(one.EbenefitCat)).map((one) => one.CovCatNum),
  );
  return spans.some((span) => own.has(span.CovCatNum ?? 0) && span.FromCode <= code && code <= span.ToCode);
}

/** The procedures of the highest priority that a planned appointment would be for. None: there is nothing to ask. */
export function toPlanBeforeLeaving(
  { rows, appointments, today }: { rows: readonly Row[]; appointments: Chart["Appointments"]; today: Day },
  lists: Pick<Lists, "def" | "code">,
  isLeftOut: (code: string) => boolean,
): readonly number[] {
  const counts = ({ Procedure: procedure }: Row) => {
    const code = lists.code(procedure?.CodeNum)?.ProcCode;
    return code !== undefined && code !== groupCode && !isLeftOut(code);
  };
  const planned = rows.filter(({ Procedure: procedure }) => procedure?.ProcStatus === "TP");
  if (!planned.some(({ Procedure: procedure }) => dayOf(procedure?.DateTP) === today)) return [];
  const open = planned.filter((row) => !row.Procedure?.AptNum && counts(row));
  if (open.length === 0 || open.some(({ Procedure: procedure }) => procedure?.PlannedAptNum)) return [];
  const coming = new Set(
    (appointments ?? []).flatMap(({ AptNum, AptStatus, AptDateTime }) =>
      AptStatus === "Scheduled" && (dayOf(AptDateTime) ?? "") > today ? [AptNum] : [],
    ),
  );
  if (rows.some((row) => row.Procedure?.AptNum && coming.has(row.Procedure.AptNum) && counts(row))) return [];
  const place = (row: Row) => lists.def(row.Procedure?.Priority)?.ItemOrder ?? Number.MAX_SAFE_INTEGER;
  const highest = Math.min(...open.map(place));
  return open.filter((row) => place(row) === highest).map((row) => row.ObjectNum);
}

export function useLeaving({
  chart,
  rows,
  lists,
  today,
}: {
  chart: Chart;
  rows: readonly Row[];
  lists: Lists;
  today: Day;
}): void {
  const isWanted = lists.isOn("ShowPlannedAppointmentPrompt");
  const { lists: more } = useLists("CovCats", "CovSpans");
  const { may } = useRights();
  const ask = useAsk();
  const all: readonly Planned[] = chart.PlannedAppts ?? [];
  const { create } = usePlanned(chart.PatNum, all);
  const own = `/patients/${chart.PatNum}/chart`;
  useBlocker({
    disabled: !isWanted,
    enableBeforeUnload: false,
    shouldBlockFn: async ({ next }) => {
      if (next.pathname.startsWith(own) || !more || !may("AppointmentCreate")) return false;
      const ProcNums = toPlanBeforeLeaving({ rows, appointments: chart.Appointments, today }, lists, (code) =>
        isCheckup(code, more.CovCats, more.CovSpans),
      );
      if (ProcNums.length === 0) return false;
      const isYes = await ask({
        title: "Planned appointment",
        text: "Create Planned Appointment with highest priority planned treatment selected?",
        yes: "Yes",
        no: "No",
      });
      // When it is refused one stays, and reads why.
      return isYes && !(await create(ProcNums, ""));
    },
  });
}
