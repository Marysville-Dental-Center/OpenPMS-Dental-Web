// SPDX-License-Identifier: AGPL-3.0-or-later
import { troubleOf } from "../../app/problems";
import { isInDoubt } from "../../app/saving";

export const counted = (count: number, one: string, many = `${one}s`): string =>
  count === 1 ? `1 ${one}` : `${count.toLocaleString("en-US")} ${many}`;

/** What to say about a save for many at once. The list is read again and shows what is there. */
export function troubleText(error: unknown): string {
  if (isInDoubt(error))
    return "The answer was lost, so it may have been saved. The list is read again and shows what is there.";
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ");
}
