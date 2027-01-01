// SPDX-License-Identifier: AGPL-3.0-or-later
// A message that may have gone, as no answer came. The same once more is found by its key and goes only once (saving.ts). Anything else could
// arrive beside it: then one is asked first.
import { ApiError } from "../api/client";
import { isInDoubt } from "./saving";

/** Without a way to the server, or refused by it before anything was tried: it certainly didn't go. */
const surelyNot = new Set(["api_unreachable", "store_unavailable", "sending_limit", "busy", "consent_unknown"]);

/** Whether nobody knows now if this try went. */
export const mayHaveGone = (error: unknown): boolean =>
  isInDoubt(error) || (error instanceof ApiError && error.status >= 500 && !surelyNot.has(error.code));

/** A no of the API to the message, or any other save, itself. Any other was for this try alone, as when the sign-in has ended: of one before it says nothing. */
export const saysSo = (error: unknown): boolean =>
  error instanceof ApiError && error.status < 500 && ![401, 403, 429].includes(error.status);

export class OpenSend {
  readonly #open = new Set<string>();

  /** `all`: everything that makes it this message. */
  isAnother(all: string): boolean {
    return this.#open.size > 0 && !this.#open.has(all);
  }

  /** It was sent: `error` is what came back, and `null` when it was taken. An answer to another one says nothing about the one that is open. */
  went(all: string, error: unknown): void {
    if (error !== null && mayHaveGone(error)) this.#open.add(all);
    else if (error === null || saysSo(error)) this.#open.delete(all);
  }
}

export const sendThisToo = {
  title: "Send this one too?",
  text: "No answer came to a message that you sent from here, so it may have gone. This is another message, and both may arrive.",
  yes: "Send this one too",
  no: "Don't send",
  isCareful: true,
} as const;
