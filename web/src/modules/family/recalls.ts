// SPDX-License-Identifier: AGPL-3.0-or-later
// What the lists of family members and recalls say about recalls.
import type { Schemas } from "../../api/types";
import { type Day, shortDate } from "../../ui/dates";
import type { Lists } from "./lists";
import * as words from "./words";

type Recall = Schemas["Recall"];

/** When a member's cleaning is due: of a prophy and a perio recall, the earlier day. */
export function recallDue(recalls: readonly Recall[], PatNum: number | undefined, lists: Lists): Day | null {
  const types = ["RecallTypeSpecialProphy", "RecallTypeSpecialPerio"].map((pref) => Number(lists.text(pref)));
  const days = recalls
    .filter((one) => one.PatNum === PatNum && one.RecallTypeNum && types.includes(one.RecallTypeNum))
    .map((one) => one.DateDue)
    .filter((day) => day !== null && day !== undefined && day >= "1880");
  return days.toSorted()[0] ?? null;
}

/** "Disabled. Previous: 9/10/2026. (Due): 3/11/2027" */
function disabled({ DatePrevious: previous, RecallInterval: interval = {} }: Recall): string {
  // Here a day counts from 1801 on.
  if (!previous || previous < "1801") return "Disabled";
  const due = words.interval(interval) && `(Due): ${shortDate(words.later(previous, interval))}`;
  return ["Disabled", `Previous: ${shortDate(previous)}`, due].filter(Boolean).join(". ");
}

export function recallNotes(recall: Recall, lists: Lists): string {
  const until = words.date(recall.DisableUntilDate);
  const balance = recall.DisableUntilBalance ?? 0;
  return [
    recall.TimePatternOverride && `Time Pattern Override: ${recall.TimePatternOverride}`,
    recall.IsDisabled && disabled(recall),
    until && `Disabled until ${until}`,
    balance > 0 && `Disabled until balance ${words.amount(balance)}`,
    lists.definition(recall.RecallStatus)?.ItemName,
    recall.Note,
  ]
    .filter(Boolean)
    .join(", ");
}
