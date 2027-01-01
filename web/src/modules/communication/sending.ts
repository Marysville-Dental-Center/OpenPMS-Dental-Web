// SPDX-License-Identifier: AGPL-3.0-or-later
// What the API says about a text before and after it is sent, in the words of the Windows app's CRM (CommFormat, CrmTextBand).
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { isInDoubt } from "../../app/saving";
import { noTexting } from "../../app/texting";

/** As many characters as a text may have. */
export const longest = 2048;
/** From here on one is told how many are left for the day. */
const few = 10;

const reasons: Record<string, string> = {
  opted_out: "They replied STOP: no texts are sent to them until they reply START.",
  no_text_consent: "Their chart says not OK to text, or a chart with this number does (Edit Patient, Text OK).",
  not_textable: "This number can't take texts: only mobile numbers that are not toll-free, and not the practice's own.",
  sending_disabled: noTexting(),
  not_on_test_allowlist: "Only the test numbers can be texted now (the practice's test mode).",
  daily_limit: "The practice has sent the most texts it sends in a day. Try again tomorrow.",
};
const unknown = "The STOP list or the chart's Text OK can't be checked right now, so a text would not go.";

export interface Verdict {
  /** Why none can be sent at all. */
  stop?: string;
  /** Something to know that stops nobody. */
  about?: string;
  /** Only with a second look: it is late or early. */
  isQuiet: boolean;
}

/** What the API's check says, before anything is written. */
export function verdictOf(check: Schemas["CommSendCheck"] | undefined): Verdict {
  if (!check) return { isQuiet: false };
  const { Allowed, Code, NeedsQuietHoursConfirmation, RemainingToday } = check;
  const isQuiet = Code === "quiet_hours" || (Allowed && NeedsQuietHoursConfirmation === true);
  if (!Allowed && !isQuiet) {
    // That may be over in a moment: one may try.
    if (Code === "consent_unknown") return { about: unknown, isQuiet };
    return { stop: reasons[Code ?? ""] ?? `A text can't go now${Code ? ` (${Code})` : ""}.`, isQuiet };
  }
  if (typeof RemainingToday === "number" && RemainingToday <= few)
    return { about: `${RemainingToday} ${RemainingToday === 1 ? "text" : "texts"} left today.`, isQuiet };
  return { isQuiet };
}

/** Why a text didn't go. `isOpen`: it may have gone, and sending the same again sends nothing twice. Null: the page's general words. */
export function refusalOf(error: unknown): { text: string; isOpen: boolean } | null {
  // Without a way to the server it certainly didn't go (docs/web-server.md).
  const isSure = error instanceof ApiError && ["consent_unknown", "api_unreachable"].includes(error.code);
  if (isInDoubt(error) || (error instanceof ApiError && error.status >= 500 && !isSure))
    return {
      text: "No answer came, so the text may have gone. Press Send again without changing it: it is never sent twice.",
      isOpen: true,
    };
  const code = error instanceof ApiError ? error.code : "";
  if (code === "consent_unknown") return { text: `Not sent. ${unknown} Try again in a few minutes.`, isOpen: false };
  const reason = code === "sending_disabled" ? noTexting(error) : reasons[code];
  return reason ? { text: `Not sent. ${reason}`, isOpen: false } : null;
}

export const isQuietHours = (error: unknown): boolean => error instanceof ApiError && error.code === "quiet_hours";
