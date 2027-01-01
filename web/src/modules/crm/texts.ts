// SPDX-License-Identifier: AGPL-3.0-or-later
// Writing a text: how long it is, whether it may go now and why not, and what came of it (CrmTexts of the Windows app).
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { troubleOf } from "../../app/problems";
import { isInDoubt } from "../../app/saving";
import { noTexting } from "../../app/texting";
import { type Around, clockText, oneLine } from "./words";

export type Text = Schemas["CommText"];
type Check = Schemas["CommSendCheck"];

// ---- How long -------------------------------------------------------------------------------------------------------------------------

const most = 2048;
const basic = new Set(
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà",
);
const double = new Set("^{}\\[~]|€");

/** As the API gets it. */
export const composed = (text: string): string => text.normalize("NFC").replace(/\r\n?/g, "\n");

export interface Length {
  words: string;
  /** It can't go as it is. */
  isProblem: boolean;
  isEmpty: boolean;
}

/**
 * One text holds 160 letters of the basic set, or 70 when another one is among them. A longer one goes as a picture message, never split, and so
 * does one with a picture.
 */
export function lengthOf(typed: string, hasPicture = false): Length {
  const text = composed(typed);
  const letters = [...text];
  const count = letters.length.toLocaleString("en-US");
  const isEmpty = text.trim() === "";
  if (/[^\P{Cc}\n]/u.test(text))
    return {
      words: "Remove the special characters from the text (only line breaks are allowed).",
      isProblem: true,
      isEmpty,
    };
  if (letters.length > most)
    return { words: `Too long: ${count} of ${most.toLocaleString("en-US")} characters.`, isProblem: true, isEmpty };
  if (isEmpty)
    return {
      words: hasPicture ? "Goes as a picture message (MMS); write the words too." : "",
      isProblem: false,
      isEmpty,
    };
  if (hasPicture) return { words: "Goes as a picture message (MMS)", isProblem: false, isEmpty };
  const isBasic = letters.every((one) => basic.has(one) || double.has(one));
  const units = isBasic ? letters.reduce((sum, one) => sum + (double.has(one) ? 2 : 1), 0) : letters.length;
  const room = isBasic ? 160 : 70;
  if (units <= room) {
    const why = isBasic ? "" : " (it has characters outside the basic set)";
    return { words: `${units} of ${room}: one text${why}`, isProblem: false, isEmpty };
  }
  return { words: `${count} characters: goes as one picture message (MMS)`, isProblem: false, isEmpty };
}

// ---- Whether it may go ----------------------------------------------------------------------------------------------------------------

const reasons: Readonly<Record<string, string>> = {
  opted_out: "They replied STOP: no texts are sent to them until they reply START.",
  no_text_consent: "Their chart says not OK to text, or a chart with this number does (Edit Patient, Text OK).",
  not_textable:
    "This number cannot take texts: only mobile numbers that are not toll-free, and not the practice's own.",
  sending_disabled: noTexting(),
  not_on_test_allowlist: "Only the test numbers can be texted now (the practice's test mode).",
};
const unknownConsent =
  "The STOP list or the chart's Text OK cannot be checked right now, so a text would not go. Try again in a few minutes.";
const dailyLimit = "The practice has sent the most texts it sends in a day. Try again tomorrow.";

export interface May {
  /** In place of the box: nothing can be sent to them. */
  reason?: string;
  /** Their chart says no: there it can be changed. */
  isInChart?: boolean;
  /** Below the box. */
  message?: string;
  isProblem?: boolean;
  /** It goes only when somebody says so. */
  isQuiet?: boolean;
  isBlocked?: boolean;
}

/** `refused`: the code with which the last text was refused, until the next check. `hasService`: whether one of the lines takes texts. */
export function mayText(check: Check | undefined, refused?: string, hasService?: boolean): May {
  const code = refused ?? (check && !check.Allowed ? (check.Code ?? "") : "");
  const reason = reasons[code];
  if (code === "sending_disabled") return { reason: noTexting(undefined, hasService) };
  if (reason) return { reason, ...(code === "no_text_consent" && { isInChart: true }) };
  if (code === "daily_limit") return { message: dailyLimit, isProblem: true, isBlocked: true };
  if (code === "consent_unknown") return { message: unknownConsent, isProblem: true };
  if (code === "quiet_hours" || check?.NeedsQuietHoursConfirmation)
    return {
      isQuiet: true,
      message: "Quiet hours: the practice's automatic texts are held until they end. Send anyway to send this one now.",
    };
  if (code) return { message: `A text cannot go now (${oneLine(code, 40)}).`, isProblem: true };
  const left = check?.RemainingToday;
  if (left !== null && left !== undefined && left <= 10)
    return { message: `${left} ${left === 1 ? "text" : "texts"} left today.` };
  return {};
}

// ---- What came of it ------------------------------------------------------------------------------------------------------------------

const errors: Readonly<Record<string, string>> = {
  invalid_destination: "this number cannot take texts",
  message_too_long: "it is too long for the text service",
  limit_reached: "the text service's daily limit is reached",
  no_connection: "the text service could not be reached",
  no_answer: "the text service did not answer",
};
export const errorText = (code: string | null | undefined): string =>
  code ? (errors[code] ?? `the text service refused it (${oneLine(code, 40)})`) : "the text service refused it";

export interface Outcome {
  message: string;
  isProblem: boolean;
  /** It went, or may have: the box is empty again. */
  isDone: boolean;
  /** For `mayText`, until the next check. */
  refused?: string;
}

export function outcomeOf(text: Text, around: Around): Outcome {
  if (text.State === "Failed")
    return { message: `Not sent: ${errorText(text.ErrorCode)}.`, isProblem: true, isDone: false };
  return {
    message:
      text.State === "Unknown"
        ? "The text service did not answer, so it may have gone: the history shows it once it is known."
        : `Sent at ${clockText(text.DateTime, around)}.`,
    isProblem: false,
    isDone: true,
  };
}

export function refusalOf(error: unknown): Outcome {
  const problem = { isProblem: true, isDone: false };
  const { code = "", status = 0 } = error instanceof ApiError ? error : {};
  const reason = code === "sending_disabled" ? noTexting(error) : reasons[code];
  if (reason) return { ...problem, message: `Not sent: ${reason}`, refused: code };
  if (code === "quiet_hours") return { message: "", isProblem: false, isDone: false, refused: code };
  if (status === 429 || code === "daily_limit")
    return { ...problem, message: "Not sent: the practice has sent the most texts it sends in a day." };
  if (code === "consent_unknown") return { ...problem, message: `Not sent. ${unknownConsent}` };
  // The same text sent again has the same key, so the server sends it once at most.
  if (isInDoubt(error) || status >= 500)
    return {
      ...problem,
      message:
        "No answer came, so the text may have gone. Look at the history in a moment; Send text again sends it only if it did not go.",
    };
  const { title, text } = troubleOf(error);
  return { ...problem, message: `Not sent. ${[title, text].filter(Boolean).join(" ")}` };
}
