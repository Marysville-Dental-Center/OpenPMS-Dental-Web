// SPDX-License-Identifier: AGPL-3.0-or-later
// What is wrong, in words for the person in front of the screen. By the code only (docs/web-server.md).
import { ApiError } from "../api/client";
import { PartMissing } from "../api/tables";
import { blockedText } from "../ui/Button";
import { isMaybeOwn, maybeOwn } from "./ownSave";
import { namedBeside } from "./recordNames";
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
  busy: { title: "Many pictures are being fetched", text: "Try again in a moment." },
  sign_in_failed: { title: "The name or the password isn't right", text: "Use the password of your Windows account." },
  locked_out: { title: "Too many wrong passwords", text: "This user is locked for a while. Try again later." },
  too_many_tries: { title: "Too many wrong passwords", text: "Wait a few minutes, then try again." },
  no_windows_account: {
    title: "This browser shows no Windows account",
    text: "Sign in with the name and the password of your Windows account.",
  },
  clock_differs: {
    title: "This computer's clock is wrong",
    text: "It differs by more than five minutes from the server's. Set the clock, or sign in with name and password.",
  },
  not_linked: {
    title: "No user of Open PMS belongs to this Windows account",
    text: "Whoever looks after the users can link them.",
  },
  account_off: {
    title: "This Windows account is switched off",
    text: "Ask whoever looks after the computers.",
  },
  password_expired: {
    title: "Your Windows password has to be changed",
    text: "Change it in Windows first, then sign in here.",
  },
  account_locked: {
    title: "Windows has locked this account",
    text: "Wait a while, or ask whoever looks after the computers.",
  },
  directory_unreachable: {
    title: "The practice's directory gives no answer",
    text: "It checks the passwords, so nobody can sign in right now. Try again in a moment.",
  },
  save_in_doubt: {
    title: "It may have been saved",
    text: "The answer was lost. Look at the record before you save again.",
  },
  idempotency_in_progress: {
    title: "It is still being saved",
    text: "The first try isn't done yet. Wait a few seconds, then try the same again: it is done only once.",
  },
  in_hand: {
    title: "A patient has this page",
    text: "Nothing was saved. Somebody of the staff signs in first.",
  },
  not_to_hand_over: {
    title: "This can't be given to a patient",
    text: "The web server doesn't take it. Sign on this screen, and tell whoever looks after Open PMS.",
  },
  too_many_signers: {
    title: "Three people have signed in beside you already",
    text: "Use one of them, or take one away first.",
  },
  signer_ended: {
    title: "Who signs has to sign in again",
    text: "Nothing was saved. The sign-in of a second person holds for a few minutes. Press Change User once more.",
  },
  csrf_failed: {
    title: "This page has to be loaded again",
    text: "Press Ctrl+R. What isn't saved is then gone, so copy it first.",
  },
  reading_only: {
    title: "Nothing can be saved here right now",
    text: "The web app is set to looking only. Use the Windows app to save this.",
  },
  operation_not_allowed: {
    // The page is newer than its web server: for a moment at each update.
    title: "The server is being updated",
    text: "Try again in a moment. If it stays so, use the Windows app for it, and tell whoever looks after Open PMS.",
  },
};

const lostDeletion = "The answer was lost, and the server can't be asked now. Look whether it is still there.";

/** A file of the page didn't come (`PartMissing`): what may have happened, and what helps. */
export const partMissing =
  "The server may be away, or Open PMS has a new version. If trying again doesn't help, load the page anew.";

export function troubleOf(error: unknown): Trouble {
  if (error instanceof PartMissing)
    return { title: "A part of the page is missing", text: partMissing, request: undefined, isAway: false };
  // Without any answer: the network, or the web server itself.
  if (!(error instanceof ApiError)) return { ...away, request: undefined, isAway: true };
  const { problem } = error;
  const request = error.request ?? undefined;
  // What was missing for this request, in the words of the security window. Any one of several would have been enough.
  const [needed, ...others] = problem.Permissions ?? [];
  if (error.status === 403 && needed) {
    const limit = problem.DateLimit;
    const text = limit
      ? dateLimited(needed, limit)
      : (blockedText({ needs: [needed, ...others].map(permissionName) }) ?? "");
    return { title: "You may not do this", text, request, isAway: false };
  }
  if (isMaybeOwn(error))
    return { title: "This has changed since you opened it", text: maybeOwn, request, isAway: false };
  if (error.status === 412) return { ...changed, request, isAway: false };
  if (error.code === "locked_out" && problem.Until) {
    const time = new Date(problem.Until).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    return {
      title: "Too many wrong passwords",
      text: `This user is locked until ${time}.`,
      request,
      isAway: false,
    };
  }
  // In the word of the button: what was dropped may be dropped already.
  if (error.code === "deletion_in_doubt") return { title: problem.title, text: lostDeletion, request, isAway: false };
  const words = known[error.code] ?? { title: problem.title, text: namedBeside(problem, problem.detail) };
  return { ...words, request, isAway: error.code.startsWith("api_") };
}

/** In one sentence or two, for a line beside what was tried. */
export function wordsFor(error: unknown): string {
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ").replace(/\.\. /, ". ");
}
