// SPDX-License-Identifier: AGPL-3.0-or-later
// What to say when a request about labs was refused.
import { ApiError } from "../../api/client";
import { troubleOf } from "../../app/problems";

const known: Record<string, string> = {
  order_number_taken:
    "Another lab order already has this order number. Nothing was saved. Please enter a different number.",
  file_missing: "The selected file could not be read.",
};

/** In one text, with everything that is missing where the API names it. */
export function wordsFor(error: unknown): string {
  const own = error instanceof ApiError ? known[error.code] : undefined;
  if (own) return own;
  const { title, text } = troubleOf(error);
  const missing = error instanceof ApiError ? (error.problem.errors ?? []).map(({ message }) => message) : [];
  const sentences = [title, text, ...missing].flatMap((one) => (one ? [one.replace(/\.$/, "")] : []));
  return `${sentences.join(". ")}.`;
}
