// SPDX-License-Identifier: AGPL-3.0-or-later
// What the Chart has of dictation beside its notes, where the practice uses it: Record Visit for the appointment of today that is nearest, as under
// the button Print of the Windows app, and what waits there. Without dictation there is none of it.
import {
  useDictationCan,
  useDictationSettings,
  type VisitAppointment,
  whyNotVisit,
} from "../../app/dictation/settings";
import { useOpenPanel } from "../../app/panels";
import type { Day } from "../../ui/dates";
import type { MenuEntry } from "../../ui/Menu";
import { type Chart, dayOf } from "./rows";

const inWindows = { why: "In the Windows app.", onSelect: () => {} };

/** Those of today, the nearest to this moment first. */
export function visitsToday(
  { PatNum, Appointments = [] }: Pick<Chart, "PatNum" | "Appointments">,
  today: Day,
  now: number,
): readonly VisitAppointment[] {
  const away = ({ AptDateTime }: { AptDateTime?: string | null }) => Math.abs(Date.parse(AptDateTime ?? "") - now);
  return Appointments.filter((one) => dayOf(one.AptDateTime) === today)
    .toSorted((one, other) => away(one) - away(other))
    .map(({ AptNum = 0, AppointmentTypeNum = null, AptStatus }) => ({
      AptNum,
      PatNum,
      AppointmentTypeNum,
      AptStatus: AptStatus ?? "None",
      isToday: true,
    }));
}

export function useDictationEntries(chart: Chart, today: Day): readonly MenuEntry[] {
  const can = useDictationCan();
  const { settings } = useDictationSettings({ isOn: can.record });
  const openPanel = useOpenPanel();
  if (!can.record || !settings?.isOn) return [];
  const visit = visitsToday(chart, today, Date.now()).find(
    (one) => whyNotVisit(settings.visits, settings.hasDrafts, one) === null,
  );
  const person = chart.Family.Members.find((one) => one.PatNum === chart.PatNum);
  const patient = [person?.LName, person?.FName].filter(Boolean).join(", ");
  return [
    ...(visit ? [{ text: "Record Visit...", onSelect: () => void openPanel("dictation", { visit, patient }) }] : []),
    { text: "Visit Summary...", ...inWindows },
    { text: "Exam and treatment by voice", ...inWindows },
  ];
}
