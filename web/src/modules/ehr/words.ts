// SPDX-License-Identifier: AGPL-3.0-or-later
// What to say when a request of this page was refused, with everything that is missing where the API names it.
import { ApiError } from "../../api/client";
import { troubleOf } from "../../app/problems";

export function wordsFor(error: unknown): string {
  const { title, text } = troubleOf(error);
  const missing = error instanceof ApiError ? (error.problem.errors ?? []).map(({ message }) => message) : [];
  const sentences = [title, text, ...missing].flatMap((one) => (one ? [one.replace(/\.$/, "")] : []));
  return `${sentences.join(". ")}.`;
}
