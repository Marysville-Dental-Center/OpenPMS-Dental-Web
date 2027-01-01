// SPDX-License-Identifier: AGPL-3.0-or-later
// The form of app, for a record out of the patient's history: that is read as a whole, and each record is picked from it.
import { ApiError } from "../../api/client";
import { type AnySaved, type Faults, type Form, type Stored, useForm as useAny, wordsFor } from "../../app/form";
import { shortDate } from "../../ui/dates";
import type { History } from "./history";

export { changesOf, type Faults, type Form, merged, type Stored } from "../../app/form";

export const codeOfRefusal = (error: unknown): string => (error instanceof ApiError ? error.code : "");

/** What the API says, where it knows more than the words that hold everywhere. */
export function refusalWords(error: unknown): string {
  const exams = error instanceof ApiError ? error.problem.PregnancyExams : undefined;
  if (exams)
    return `This problem is attached to ${exams.Count} vital sign exams as a pregnancy diagnosis, with dates including ${exams.Dates.map((day) => shortDate(day)).join(", ")}. It has to cover them, and it can't be deleted.`;
  return wordsFor(error);
}

export const useForm = <F extends object>({
  pick,
  readAgain,
  ...others
}: {
  stored: Stored<F>;
  isNew: boolean;
  check: (mine: F, before: F) => Faults<F>;
  send: (mine: F, changes: Partial<F>, etag: string | undefined) => Promise<AnySaved | null>;
  readAgain: () => Promise<History | undefined>;
  /** The same record as it is now; nothing when it is gone. */
  pick: (history: History) => Stored<F> | undefined;
}): Form<F> =>
  useAny({
    ...others,
    words: refusalWords,
    readAgain: async () => {
      const history = await readAgain();
      return history && (pick(history) ?? null);
    },
  });
