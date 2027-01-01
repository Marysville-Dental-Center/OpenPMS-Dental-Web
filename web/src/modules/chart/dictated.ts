// SPDX-License-Identifier: AGPL-3.0-or-later
// What the Chart has of dictation beside its notes, where the practice uses it: Record Visit for the appointment of today that is nearest, as under
// the button Print of the Windows app, the Visit Summary that the patient takes home, and the next steps. Without dictation there is none of it.

import { listPlace } from "../../app/dictation/jobs";
import {
  comesLater,
  useDictationCan,
  useDictationSettings,
  type VisitAppointment,
  whyNotVisit,
} from "../../app/dictation/settings";
import { useDictation } from "../../app/dictation/useDictation";
import { useOpenPanel } from "../../app/panels";
import { useRights } from "../../app/rights";
import type { Day } from "../../ui/dates";
import type { MenuEntry } from "../../ui/Menu";
import { type Chart, dayOf } from "./rows";
import { reviewOf } from "./steps/NextSteps";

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
  const { settings } = useDictationSettings({ isOn: can.record || can.aftercare });
  const openPanel = useOpenPanel();
  const { missing } = useRights();
  const person = chart.Family.Members.find((one) => one.PatNum === chart.PatNum);
  const patient = [person?.LName, person?.FName].filter(Boolean).join(", ");
  const steps = useDictation({
    PatNum: chart.PatNum,
    place: listPlace("NextSteps"),
    where: "the next steps",
    patient,
    // Its words go into no text: each line opens what it is about.
    text: "",
    onInsert: () => {},
    list: { kind: "NextSteps", review: reviewOf(chart.PatNum, patient) },
  });
  if (!settings?.isOn) return [];
  const visit = can.record
    ? visitsToday(chart, today, Date.now()).find(
        (one) => whyNotVisit(settings.visits, settings.hasDrafts, one) === null,
      )
    : undefined;
  const { onPress, ...blocked } = steps.button;
  return [
    ...(visit ? [{ text: "Record Visit...", onSelect: () => void openPanel("dictation", { visit, patient }) }] : []),
    // Written from the chart, so it needs no recording.
    ...(settings.hasDrafts
      ? [
          {
            text: "Visit Summary...",
            ...(can.aftercare ? missing("SpeechDictate") : { why: comesLater }),
            onSelect: () => void openPanel("visit-summary", { PatNum: chart.PatNum }),
          },
        ]
      : []),
    ...(steps.isOffered ? [{ text: "Dictate Next Steps...", ...blocked, onSelect: onPress }] : []),
    // What waits, also of what was dictated in the Windows app.
    {
      text: "Dictations...",
      ...missing("SpeechDictate"),
      onSelect: () => void openPanel("dictation", {}, { keepsPage: true }),
    },
    { text: "Exam and treatment by voice", ...inWindows },
  ];
}
