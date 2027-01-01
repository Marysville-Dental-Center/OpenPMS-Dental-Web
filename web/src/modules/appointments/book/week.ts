// SPDX-License-Identifier: AGPL-3.0-or-later

import { prefOf } from "../../../app/lists";
import { addDays, type Day, weekday } from "../../../ui/dates";
import { type Appointment, type Block, type BookLists, isOfDay } from "./answers";
import { dayOf } from "./useHold";
import type { View } from "./view";

/** The seven days around this one, from Sunday or from Monday on, as the practice has set it (`ApptWeekViewStartDay`). */
export function weekOf(day: Day, prefs: BookLists["Prefs"]): readonly Day[] {
  const first = Number(prefOf(prefs, "ApptWeekViewStartDay")) === 1 ? 1 : 0;
  const start = addDays(day, -((weekday(day) - first + 7) % 7));
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

/**
 * Which of them show. With "only days with scheduled providers" those on which a provider works or an appointment stands in the view; without
 * it all. Free days at the two ends fall away as well, as long as nothing is on them.
 */
export function daysShown(
  days: readonly Day[],
  blocks: readonly Block[],
  appointments: readonly Appointment[],
  view: View,
  { ApptViews }: Pick<BookLists, "ApptViews">,
): readonly Day[] {
  const isUsed = (day: Day) =>
    blocks.some((one) => one.SchedType === "Provider" && one.SchedDate === day && isOfDay(one)) ||
    appointments.some(
      (one) => dayOf(one) === day && view.operatories.some(({ OperatoryNum }) => OperatoryNum === one.Op),
    );
  const used = days.filter(isUsed);
  if (used.length === 0) return days;
  if (ApptViews.find((one) => one.ApptViewNum === view.number)?.OnlyScheduledProvDays) return used;
  return days.slice(days.findIndex(isUsed), days.findLastIndex(isUsed) + 1);
}
