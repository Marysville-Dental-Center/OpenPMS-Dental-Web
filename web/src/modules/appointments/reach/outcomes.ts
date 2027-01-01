// SPDX-License-Identifier: AGPL-3.0-or-later
// What becomes of one message among many: whose fault it is when it doesn't go, and when nobody knows whether it went.
import { ApiError } from "../../../api/client";
import { mayHaveGone } from "../../../app/open";
import { troubleOf } from "../../../app/problems";
import { noTexting } from "../../../app/texting";

export type Outcome = (
  | { is: "sent"; note?: string }
  /** It went, and what belongs to it wasn't saved. `what`: "its status". */
  | { is: "unmarked"; what: string }
  /** `isFinal`: trying again from here would say the same. */
  | { is: "refused"; why: string; isFinal?: boolean }
  /** Nobody knows whether it went. `isOpen`: no answer came, and the same once more goes only if it didn't. */
  | { is: "doubt"; why: string; isOpen: boolean }
  /** It wasn't tried, or surely didn't go, for a reason that isn't this person's. */
  | { is: "waiting"; isQuiet?: boolean }
) & {
  /** It would be the same for everybody: the others wait until somebody has read this. */
  stops?: string;
};

const ofEverybody = new Set([
  "sending_disabled",
  "daily_limit",
  "consent_unknown",
  "sending_limit",
  "unsubscribe_page_not_set",
  "address_not_ready",
]);
const own: Record<string, string> = {
  daily_limit: "The practice has sent the most texts it sends in a day.",
  consent_unknown: "It can't be read now who wants no messages, so none goes out. Try again in a few minutes.",
  sending_limit: "The address has reached its limit at the mail service.",
  unsubscribe_page_not_set: "The page on which patients unsubscribe isn't set up, so no email to many goes out.",
  address_not_ready: "The address from which the emails go out isn't set up.",
};

/** Why one person gets none. */
const reasons: Record<string, string> = {
  // Of an email.
  OptedOut: "Has unsubscribed",
  DoNotContact: "Do not contact",
  NoAddress: "No email address",
  InvalidAddress: "The email address is not valid",
  do_not_contact: "Do not contact",
  invalid_address: "The email address is not valid",
  // Of a text.
  not_textable: "The number can't be texted",
  opted_out: "Wants no such messages any more",
  no_text_consent: "Not OK to text",
  quiet_hours: "Quiet hours",
  daily_limit: "The practice's limit for today is reached",
  sending_disabled: "No text service is set up, or texting is turned off",
  not_on_test_allowlist: "Not on the list for tests",
  consent_unknown: "It can't be read whether they want texts",
};
export const reasonText = (code: string | null | undefined): string => reasons[code ?? ""] ?? "Can't be reached so";

const wordsOf = (error: unknown): string => {
  const { title, text } = troubleOf(error);
  return `${title}. ${text}`.replaceAll("..", ".").trim();
};

/** Of a question to the API before anything was sent, or a send that was refused. */
export function outcomeOf(error: unknown, isSend: boolean): Outcome {
  if (isSend && mayHaveGone(error))
    return {
      is: "doubt",
      why: "No answer came, so it may have gone.",
      isOpen: true,
      stops: "No answer came to the last one. Look whether the connection is there before the others go out.",
    };
  const { code = "", status = 0 } = error instanceof ApiError ? error : {};
  // They began while this was running: from now on everybody is left alone, unless somebody says so.
  if (code === "quiet_hours")
    return { is: "waiting", isQuiet: true, stops: "From now on patients are left alone at this hour." };
  const stops = code === "sending_disabled" ? noTexting(error) : own[code];
  if (stops) return { is: "waiting", stops };
  // The sign-in has ended, a right is missing, too many at once, or the server is away or has a fault.
  const isAll =
    !(error instanceof ApiError) || ofEverybody.has(code) || [0, 401, 403, 429].includes(status) || status >= 500;
  if (isAll) return { is: "waiting", stops: wordsOf(error) };
  return { is: "refused", why: reasons[code] ?? wordsOf(error) };
}

/** What the text service says where it was asked and refused. */
export function textRefused(code: string | null | undefined): Outcome {
  const why = `The provider refused it${code ? `: ${code}` : ""}`;
  return code === "limit_reached" || code === "no_connection"
    ? { is: "refused", why, stops: `The text service takes none now (${code}).` }
    : { is: "refused", why };
}
