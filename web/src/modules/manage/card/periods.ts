// SPDX-License-Identifier: AGPL-3.0-or-later
// Pay periods, and who may change what in them (PayPeriods.GetForDate, TimeCardAccess.GetRefusal). The API checks both again.
import { isPrefOn, type ListRows } from "../../../app/lists";
import type { Rights } from "../../../app/rights";
import type { Blocked } from "../../../ui/Button";
import { type Day, shortDate } from "../../../ui/dates";

export type Period = ListRows["PayPeriods"];
type Prefs = readonly ListRows["Prefs"][];

/** By their days; one without them is none. */
export const inOrder = (periods: readonly Period[]): readonly Period[] =>
  periods
    .filter((one) => one.DateStart && one.DateStop)
    .sort((one, other) => ((one.DateStart ?? "") < (other.DateStart ?? "") ? -1 : 1));

/** The one that a day is in, else the last before it, else the first after it. */
export function periodFor(periods: readonly Period[], day: Day): Period | undefined {
  const all = inOrder(periods);
  return (
    all.find((one) => (one.DateStart ?? "") <= day && day <= (one.DateStop ?? "")) ??
    all.findLast((one) => (one.DateStop ?? "") < day) ??
    all[0]
  );
}

/** Why this person may not change the rows of a card, or nothing. */
export function closedFor({
  isOwn,
  isCurrent,
  Prefs,
  missing,
}: {
  isOwn: boolean;
  isCurrent: boolean;
  Prefs: Prefs;
  missing: Rights["missing"];
}): Blocked {
  if (!isOwn) return missing("TimecardsEditAll");
  if (!isPrefOn(Prefs, "TimecardSecurityEnabled")) return {};
  if (isPrefOn(Prefs, "TimecardUsersDontEditOwnCard"))
    return { why: "You do not have permission to modify your time card." };
  if (isPrefOn(Prefs, "TimecardUsersCantEditPastPayPeriods") && !isCurrent)
    return { why: "You do not have permission to modify your past pay periods." };
  return {};
}

/** What stands below the title about it, as the Windows app has it in its title. */
export function closedText(closed: Blocked, current: Period | undefined, today: Day): string | null {
  if (!closed.why) return null;
  return closed.why.includes("past")
    ? `You can only modify your time card for the pay period starting on ${shortDate(current?.DateStart ?? today)}.`
    : "You cannot modify your time card.";
}
