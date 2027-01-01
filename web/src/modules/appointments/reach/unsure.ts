// SPDX-License-Identifier: AGPL-3.0-or-later
// Who was written to without anybody knowing whether it arrived. That outlives the panel: nobody gets another message without a question.
// It is kept as long as this window is open, and the API knows the texts of today from every computer.
import { ask as read } from "../../../api/client";
import { OpenSend } from "../../../app/open";

/** An address, or the ten digits of a number, however it is written. */
export const addressKey = (to: string): string =>
  to.includes("@") ? to.trim().toLowerCase() : to.replace(/\D/g, "").slice(-10);

/** To whom: several of a family may have one number, and each gets a message of their own. */
export interface Addressee {
  PatNum: number;
  to: string;
}
const keyOf = ({ PatNum, to }: Addressee) => `${PatNum} ${addressKey(to)}`;

const here = new Set<string>();
export const isUnsure = (one: Addressee): boolean => here.has(keyOf(one));
export function noteUnsure(one: Addressee, is: boolean): void {
  if (is) here.add(keyOf(one));
  else here.delete(keyOf(one));
}
/** For a test that begins anew. */
export const forgetUnsure = (): void => here.clear();

const perRead = 1000;
/** The numbers to which a text of today went out of which nobody knows what became. `from`: when the day began. */
export async function textsInDoubt(from: string): Promise<ReadonlySet<string>> {
  const found = new Set<string>();
  for (const State of ["Unknown", "Sending"] as const)
    for (let Offset = 0; ; Offset += perRead) {
      const Query = { Direction: "Outbound" as const, State, From: from, Offset, Limit: perRead };
      const { data } = await read("listCommTexts", { Query });
      for (const one of data.Items) found.add(addressKey(one.Phone));
      if (!data.Next || data.Items.length === 0) break;
    }
  return found;
}

/** For each of them one's own messages without an answer: as long as the page is there, the same once more has the same key. */
export class OpenSends {
  readonly #all = new Map<string, OpenSend>();

  #of(to: Addressee): OpenSend {
    const key = keyOf(to);
    const one = this.#all.get(key) ?? new OpenSend();
    this.#all.set(key, one);
    return one;
  }
  isAnother = (to: Addressee, all: string): boolean => this.#of(to).isAnother(all);
  went(to: Addressee, all: string, isLost: boolean): void {
    this.#of(to).went(all, isLost);
  }
}
