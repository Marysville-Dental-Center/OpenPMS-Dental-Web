// SPDX-License-Identifier: AGPL-3.0-or-later
// What is wrong, in words for the person in front of the screen. By the code only (docs/web-server.md).
import { ApiError } from "../api/client";
import { dateLimited, permissionName } from "./rights";

export interface Trouble {
  title: string;
  /** What one can do. */
  text: string;
  /** The server's number of the request. */
  request: string | undefined;
  /** The server is away: the page may offer what helps without it. */
  isAway: boolean;
}

const away = {
  title: "Open PMS can't reach its server",
  text: "Nothing is lost. It tries again when you do.",
};

const changed = {
  title: "Someone else changed this just now",
  text: "What you see now is the new state. Look at it, then make your change again.",
};

const known: Record<string, { title: string; text: string }> = {
  api_unreachable: away,
  api_timeout: { title: "The server takes too long to answer", text: "Try again in a moment." },
  sign_in_failed: { title: "The name or the password isn't right", text: "Use the password of your Windows account." },
  locked_out: { title: "Too many wrong passwords", text: "This account is locked for a while. Try again later." },
  save_in_doubt: {
    title: "It may have been saved",
    text: "The answer was lost. Look at the record before you save again.",
  },
  csrf_failed: {
    title: "This page has to be loaded again",
    text: "Press Ctrl+R. What isn't saved is then gone, so copy it first.",
  },
  operation_not_allowed: {
    title: "This doesn't work here yet",
    text: "It is a fault of this app and not yours. Use the Windows app for it.",
  },
};

export function troubleOf(error: unknown): Trouble {
  // Without any answer: the network, or the web server itself.
  if (!(error instanceof ApiError)) return { ...away, request: undefined, isAway: true };
  const { problem } = error;
  const request = error.request ?? undefined;
  // What was missing for this request, in the words of the security window. Any one of several would have been enough.
  const [needed, ...others] = problem.Permissions ?? [];
  if (error.status === 403 && needed) {
    const limit = problem.DateLimit;
    const names = [needed, ...others].map((name) => `"${permissionName(name)}"`).join(" or ");
    const text = limit ? dateLimited(needed, limit) : `You need the permission ${names}.`;
    return { title: "You may not do this", text, request, isAway: false };
  }
  if (error.status === 412) return { ...changed, request, isAway: false };
  const words = known[error.code] ?? { title: problem.title, text: problem.detail ?? "" };
  return { ...words, request, isAway: error.code.startsWith("api_") };
}
