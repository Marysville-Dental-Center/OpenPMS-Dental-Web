// SPDX-License-Identifier: AGPL-3.0-or-later
// A message that may have gone, as no answer came. The same once more is found by its key and goes only once (app/saving.ts). Anything else
// could arrive beside it: then one is asked first.
export class OpenSend {
  readonly #open = new Set<string>();

  /** `all`: everything that makes it this message. */
  isAnother(all: string): boolean {
    return this.#open.size > 0 && !this.#open.has(all);
  }

  /** It went out. `isLost`: no answer came. An answer to another one says nothing about the one that is open. */
  went(all: string, isLost: boolean): void {
    if (isLost) this.#open.add(all);
    else this.#open.delete(all);
  }
}

export const sendThisToo = {
  title: "Send this one too?",
  text: "No answer came to a message that you sent from here, so it may have gone. This is another message, and both may arrive.",
  yes: "Send this one too",
  no: "Don't send",
  isCareful: true,
} as const;
