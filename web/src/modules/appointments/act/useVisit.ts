// SPDX-License-Identifier: AGPL-3.0-or-later
// Dictation at an appointment: Record Visit for one of today, of a type that the practice records (FormApptEdit.RecordVisit.cs). Without dictation
// there is none of it.
import {
  useDictationCan,
  useDictationSettings,
  type VisitAppointment,
  whyNotVisit,
} from "../../../app/dictation/settings";
import { useOpenPanel } from "../../../app/panels";
import type { MenuEntry } from "../../../ui/Menu";

/** `name`: the patient's, as "Demo, Ines". */
export function useVisitEntries(visit: VisitAppointment, name: string): readonly MenuEntry[] {
  const can = useDictationCan();
  const { settings } = useDictationSettings({ isOn: can.record });
  const openPanel = useOpenPanel();
  if (!can.record || !settings?.isOn) return [];
  const isOffered = whyNotVisit(settings.visits, settings.hasDrafts, visit) === null;
  return [
    ...(isOffered
      ? [
          {
            text: "Record Visit",
            onSelect: () => void openPanel("dictation", { visit, patient: name }, { keepsPage: true }),
          },
        ]
      : []),
    { text: "Visit Summary", why: "In the Windows app.", onSelect: () => {} },
  ];
}
