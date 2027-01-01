// SPDX-License-Identifier: AGPL-3.0-or-later
// What is done with the marked messages: which of them it changes, and how they go one after the other (FormEmailInbox.listHideInFlags_MouseClick,
// butDelete_Click, butMarkRead_Click).
import type { Schemas } from "../../../api/types";
import type { Saved } from "../../../app/saving";
import { hiddenAfter, hiddenIn, type Place, places } from "../email/places";
import type { Row } from "./question";
import { becomesRead } from "./rows";

type HideIn = Schemas["HideInFlags"][];

// ---- Read and unread -------------------------------------------------------------------------------------------------------------------

const wasRead: ReadonlySet<Row["SentOrReceived"]> = new Set([
  "Read",
  "WebMailRecdRead",
  "ReadDirect",
  "SecureEmailReceivedRead",
]);
/** Those that it changes. The others are as one wants them already. */
export const toMark = (rows: readonly Row[], isRead: boolean): readonly Row[] =>
  rows.filter(({ SentOrReceived }) => (isRead ? becomesRead(SentOrReceived) : wasRead.has(SentOrReceived)));

// ---- Show in ---------------------------------------------------------------------------------------------------------------------------

/** For how many of them a place shows the message. */
export const shownCount = (rows: readonly Row[], place: Place): number =>
  rows.filter((row) => !hiddenIn(row).includes(place)).length;

/**
 * Other than the Windows app: only the places that somebody has ticked or unticked change, and each message keeps its own others. There all of
 * them get every box of the list. To have it so, `changed` must name all places.
 */
export function hideInAfter(row: Row, changed: ReadonlyMap<Place, boolean>): HideIn | null {
  const before = hiddenIn(row);
  const hidden = places
    .map(({ place }) => place)
    .filter((place) => (changed.has(place) ? !changed.get(place) : before.includes(place)));
  const isSame = hidden.length === before.length && hidden.every((place) => before.includes(place));
  return isSame ? null : hiddenAfter(row, hidden);
}

// ---- Delete ----------------------------------------------------------------------------------------------------------------------------

/** One that is filed under a patient is only hidden. */
export const isOnlyHidden = ({ PatNum }: Row): boolean => Boolean(PatNum);
/**
 * Other than the Windows app: what hid it in the chart or in the account stays. There these marks are taken off. To have it so, leave out the
 * marks of `row`.
 */
export function hideInOfDeleted(row: Row): HideIn | null {
  const hidden = hiddenIn(row);
  const next = new Set<Place>([...hidden, "EmailInbox", "ApptEdit"]);
  return next.size === hidden.length ? null : hiddenAfter(row, [...next]);
}

const messages = (count: number) => (count === 1 ? "1 e-mail" : `${count} e-mails`);
/** The question before it, and its button: nobody deletes more than they know of. */
export function deletionOf(rows: readonly Row[]): { title: string; text: string; yes: string } {
  const hidden = rows.filter(isOnlyHidden).length;
  const gone = rows.length - hidden;
  const text = [
    gone > 0 && `${messages(gone)} without a patient will be deleted. It can't be undone.`,
    hidden > 0 &&
      `${messages(hidden)} filed under a patient will only be hidden from Email Inbox and Appointment Edit. The patient's Communication still shows ${hidden === 1 ? "it" : "them"}.`,
  ];
  return {
    title: "Permanently delete or hide selected email(s)?",
    text: text.filter(Boolean).join(" "),
    yes: [gone > 0 && `Delete ${gone}`, hidden > 0 && `${gone > 0 ? "hide" : "Hide"} ${hidden}`]
      .filter(Boolean)
      .join(", "),
  };
}

// ---- One after the other ---------------------------------------------------------------------------------------------------------------

type AnySaved = Saved<"setEmailMessageRead" | "setEmailMessagePatient" | "updateEmailMessage" | "deleteEmailMessage">;
export interface Outcome {
  done: readonly Row[];
  stopped: { row: Row; error: unknown } | null;
}
/** The first that is refused stops them: what is wrong with one is mostly wrong with all. */
export async function oneByOne(
  rows: readonly Row[],
  go: (row: Row, isLast: boolean) => Promise<AnySaved | null>,
  onStep: (count: number) => void,
): Promise<Outcome> {
  const done: Row[] = [];
  for (const row of rows) {
    onStep(done.length + 1);
    const saved = await go(row, done.length === rows.length - 1);
    if (saved && !saved.ok) return { done, stopped: { row, error: saved.error } };
    done.push(row);
  }
  return { done, stopped: null };
}
