// SPDX-License-Identifier: AGPL-3.0-or-later
// Who may read a patient's alerts, for every place that shows them: the patient's header, the appointment's page and panel, the tile of the book, its
// card and the list of the day. Who may not is told so, and nothing is asked for: silence would be taken for a patient without any.
import { type Blocked, blockedText } from "../ui/Button";
import { useRights } from "./rights";

/** As `getChartHealthHistory` has it; any one of them is enough. */
const readers = ["ChartModule", "MedicalInfoViewed"] as const;
export const alertsNotShown = "Alerts aren't shown to you";
/** Where the practice's own fields say some of them to everybody: an allergy can be on file beside these. */
export const othersNotShown = "Other alerts aren't shown to you";

/** `null` while it isn't known yet: then neither the alerts nor the words above are shown. */
export type MaySeeAlerts = boolean | null;

export function useMaySeeAlerts(): { maySee: MaySeeAlerts; why: string | undefined } {
  const { missingAny, isKnown } = useRights();
  const blocked: Blocked = isKnown ? missingAny(readers) : {};
  return { maySee: isKnown ? !blocked.needs : null, why: blockedText(blocked) };
}
