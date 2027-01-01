// SPDX-License-Identifier: AGPL-3.0-or-later
// Who is calling, in the words of the notice (CallerView in the Windows app): what the number belongs to, and what can be opened.
import type { Schemas } from "../../api/types";
import { oneLine, reasonText, statusLines } from "./words";

export type Match = Schemas["CommPhoneMatch"];
export type Call = Schemas["CommLiveCall"];

const phones = { HmPhone: "home phone", WkPhone: "work phone", WirelessPhone: "mobile phone" } as const;
const kinds = { Carrier: "Insurance carrier", Referral: "Referral", Pharmacy: "Pharmacy" } as const;

export interface Caller {
  /** Nothing: what stands in `say` is all there is. */
  say: string | null;
  patients: readonly { PatNum: number; name: string; about: string }[];
  businesses: readonly string[];
  contact: { ContactNum: number; name: string; about: string; isSpam: boolean } | null;
  /** Nobody knows it yet, so a contact can be made of it. */
  isNew: boolean;
}
const nobody: Caller = { say: null, patients: [], businesses: [], contact: null, isNew: false };

export function callerOf(match: Match): Caller {
  if (match.IsPracticeLine) return { ...nobody, say: "One of the practice's own lines." };
  if (match.Phone === null) return { ...nobody, say: "Not a number that can be looked up." };
  const { Contact, Patients, Businesses } = match;
  const contact =
    Contact && !Contact.IsNoCallerId
      ? {
          ContactNum: Contact.ContactNum,
          name: oneLine(Contact.DisplayName, 100),
          about: [
            Object.values(statusLines(Contact)).filter(Boolean).join(", "),
            Contact.OpenInboxReasons?.length && `In the inbox: ${Contact.OpenInboxReasons.map(reasonText).join(", ")}`,
          ]
            .filter(Boolean)
            .join(". "),
          isSpam: Contact.Stage === "Spam",
        }
      : null;
  const isNew = !contact && Patients.length === 0 && Businesses.length === 0;
  return {
    say: isNew ? "New number. Not in Open PMS or the CRM yet." : null,
    patients: Patients.map(({ PatNum, Name, PhoneField, HasUpcomingAppointment }) => ({
      PatNum,
      name: Name,
      about: [`Patient, ${phones[PhoneField]}`, HasUpcomingAppointment && "has an appointment booked"]
        .filter(Boolean)
        .join("; "),
    })),
    businesses: Businesses.map(({ Kind, Name }) => `${kinds[Kind]}: ${Name}`),
    contact,
    isNew,
  };
}

/**
 * Those that show: what rings, and what was answered, until it is over. `hidden`: put away by this person. `kept`: somebody is typing the number of
 * a caller who hid it, so that one stays when the call is over. `since`: when this page heard of calls for the first time. One that was going on for a
 * while then is somebody else's.
 */
export function shownCalls(
  calls: readonly Call[],
  hidden: ReadonlySet<number>,
  kept: Call | null,
  since: string | undefined,
): readonly (Call & { isOver: boolean })[] {
  const isOld = ({ State, DateTimeStart }: Call) =>
    State !== "Ringing" && since !== undefined && Date.parse(since) - Date.parse(DateTimeStart) > 60_000;
  const going = calls
    .filter((one) => !hidden.has(one.CallNum) && !isOld(one))
    .map((one) => ({ ...one, isOver: false }));
  const isGone = kept !== null && !hidden.has(kept.CallNum) && !calls.some(({ CallNum }) => CallNum === kept.CallNum);
  return [...going, ...(isGone ? [{ ...kept, isOver: true }] : [])].toSorted((one, other) =>
    other.DateTimeStart.localeCompare(one.DateTimeStart),
  );
}
