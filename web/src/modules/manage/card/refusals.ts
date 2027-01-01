// SPDX-License-Identifier: AGPL-3.0-or-later
// What the API says against a change of a time card, in the words of the Windows app.
import { ApiError } from "../../../api/client";
import { wordsFor } from "../../../app/form";

const known: Record<string, string> = {
  timecard_own_closed: "You do not have permission to modify your time card.",
  timecard_past_period:
    "You only have permission to edit your time card for the current pay period. A date you have entered does not fall within the current pay period.",
  timecard_not_own: "This is somebody else's time card.",
  pay_period_note: "This is the note of the pay period. It is changed above the time card.",
};

export function cardWords(error: unknown): string {
  if (!(error instanceof ApiError)) return wordsFor(error);
  const faults = (error.problem.errors ?? []).flatMap(({ message }) => (message ? [message] : []));
  return known[error.code] ?? (faults.length > 0 ? faults.join(" ") : wordsFor(error));
}
