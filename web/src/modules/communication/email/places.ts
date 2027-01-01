// SPDX-License-Identifier: AGPL-3.0-or-later
// Where a message can be hidden (HideInFlags of the Windows app), in the words and the order of its list.
import type { Schemas } from "../../../api/types";

export type Place = Schemas["HideInFlags"];
type Message = Pick<Schemas["EmailMessage"], "HideIn">;

export const places: readonly { place: Place; text: string }[] = [
  { place: "EmailInbox", text: "Email Inbox" },
  { place: "ApptEdit", text: "Appointment Edit" },
  { place: "ChartProgNotes", text: "Chart Progress Notes" },
  { place: "AccountCommLog", text: "Account Commlog" },
];

/** Of the places that one can choose. */
export const hiddenIn = ({ HideIn = [] }: Message): readonly Place[] =>
  places.map(({ place }) => place).filter((place) => HideIn.includes(place));

/** What is saved. A place that isn't offered here stays as it is. */
export const hiddenAfter = ({ HideIn = [] }: Message, hidden: readonly Place[]): Place[] => [
  ...HideIn.filter((one) => one !== "None" && !places.some(({ place }) => place === one)),
  ...places.map(({ place }) => place).filter((place) => hidden.includes(place)),
];

export const hiddenText = (message: Message): string =>
  places
    .filter(({ place }) => hiddenIn(message).includes(place))
    .map(({ text }) => text)
    .join(", ");

// ---- Delete in the inbox ---------------------------------------------------------------------------------------------------------------

/** One that is filed under a patient is only hidden there. */
export const isOnlyHidden = ({ PatNum }: { PatNum?: number | null }): boolean => Boolean(PatNum);
/**
 * Other than the Windows app: what hid it in the chart or in the account stays. There these marks are taken off. To have it so, leave out the
 * marks of `message`.
 */
export function hideInOfDeleted(message: Message): Place[] | null {
  const hidden = hiddenIn(message);
  const next = new Set<Place>([...hidden, "EmailInbox", "ApptEdit"]);
  return next.size === hidden.length ? null : hiddenAfter(message, [...next]);
}
