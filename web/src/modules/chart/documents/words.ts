// SPDX-License-Identifier: AGPL-3.0-or-later
import { troubleOf } from "../../../app/problems";
import { NotPrinted } from "../../../app/sheets/usePrintSheets";

/** What can't be done here, in words for a person. */
export class NotDone extends Error {}

export const wordsOf = (error: unknown): string => {
  if (error instanceof NotPrinted || error instanceof NotDone) return error.message;
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ").replaceAll("..", ".");
};
