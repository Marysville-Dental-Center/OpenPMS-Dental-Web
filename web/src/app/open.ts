// SPDX-License-Identifier: AGPL-3.0-or-later
// A message that may have gone, as no answer came. The same once more is found by its key and goes only once (saving.ts). Anything else could
// arrive beside it: then one is asked first.
import { ApiError } from "../api/client";
import { isInDoubt } from "./saving";

/** Without a way to the server, or refused by it before anything was tried: it certainly didn't go. */
const surelyNot = new Set(["api_unreachable", "store_unavailable", "sending_limit", "busy", "consent_unknown"]);

/** Whether nobody knows now if the message went. */
export const mayHaveGone = (error: unknown): boolean =>
  isInDoubt(error) || (error instanceof ApiError && error.status >= 500 && !surelyNot.has(error.code));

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
