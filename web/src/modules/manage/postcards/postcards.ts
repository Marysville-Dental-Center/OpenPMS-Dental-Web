// SPDX-License-Identifier: AGPL-3.0-or-later
// Postcards: who may get one, what an order came to, and what is said of it (FormAdvertisingPostcardsSend, FormAdvertisingPatientList,
// PostcardMailing.cs, PostcardCalls.cs).
import { ApiError } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import { troubleOf } from "../../../app/problems";
import { namedBeside } from "../../../app/recordNames";
import { isInDoubt } from "../../../app/saving";
import type { Day } from "../../../ui/dates";

export type Patient = Schemas["PatientsForMailing"]["Items"][number];
export type Design = Schemas["PostcardDesigns"]["Items"][number];
export type Order = Schemas["PostcardOrder"];
export type VendorOrder = Schemas["PostcardVendorOrder"];
export type MailClass = Design["MailClasses"][number];
export type Estimate = Schemas["PostcardEstimate"];

// ---- Who gets one ------------------------------------------------------------------------------------------------------------------------

export interface Filter {
  ageFrom: string;
  ageTo: string;
  withoutNext: boolean;
  /** Only who was there since that day; `null`: whoever. */
  seenSince: Day | null;
  /** Only who was not there since that day. */
  notSeenSince: Day | null;
  contact: "Any" | "Email" | "None";
  statuses: ReadonlySet<Patient["PatStatus"]>;
  billingTypes: ReadonlySet<number>;
}
export const firstFilter = (threeYearsAgo: Day): Filter => ({
  ageFrom: "1",
  ageTo: "110",
  withoutNext: false,
  seenSince: threeYearsAgo,
  notSeenSince: null,
  contact: "Any",
  statuses: new Set(["Patient"]),
  billingTypes: new Set(),
});
/** Nobody mails to who has died, or to a record that was deleted. */
export const statuses: readonly { value: Patient["PatStatus"]; text: string }[] = [
  { value: "Patient", text: "Patient" },
  { value: "NonPatient", text: "NonPatient" },
  { value: "Inactive", text: "Inactive" },
  { value: "Archived", text: "Archived" },
  { value: "Prospective", text: "Prospective" },
];

const age = (text: string): number | undefined => (/^\d{1,3}$/.test(text.trim()) ? Number(text) : undefined);
export function filterFault({ ageFrom, ageTo, statuses: chosen }: Filter): string | null {
  const [from, to] = [age(ageFrom), age(ageTo)];
  if (from === undefined || to === undefined) return "Please enter ages from 0 to 999.";
  if (from > to) return "The 'From age' cannot be greater than the 'To age'.";
  return chosen.size === 0 ? "Please select a status." : null;
}
type Question = Operations["listPatientsForMailing"]["Query"];
export const questionOf = (filter: Filter): Question => ({
  PatStatuses: [...filter.statuses],
  AgeFrom: age(filter.ageFrom) ?? 0,
  AgeTo: age(filter.ageTo) ?? 999,
  WithoutNextAppointment: filter.withoutNext,
  ...(filter.seenSince && { SeenSince: filter.seenSince }),
  ...(filter.notSeenSince && { NotSeenSince: filter.notSeenSince }),
  ...(filter.contact !== "Any" && { PreferContactMethod: filter.contact }),
  ...(filter.billingTypes.size > 0 && { BillingTypes: [...filter.billingTypes] }),
});

const inUs = new Set(["", "us", "usa", "u.s.", "u.s.a.", "united states", "united states of america"]);
/** The vendor mails only within the United States, and only to a whole address. */
export const isMailable = ({ Address, Address2, City, State, Zip, Country }: Patient): boolean =>
  Boolean((Address.trim() || Address2.trim()) && City.trim() && State.trim() && Zip.trim()) &&
  inUs.has(Country.trim().toLowerCase().replace(/\s+/g, " "));

export const nameOf = ({ LName, FName, Preferred }: Patient): string =>
  `${LName}, ${Preferred ? `'${Preferred}' ` : ""}${FName}`;
export const addressText = ({ Address, Address2, City, State, Zip }: Patient): string =>
  `${[Address, Address2].filter(Boolean).join(", ")}, ${City}, ${State} ${Zip}`;
/** So many one request takes. */
export const mostPatients = 50_000;

// ---- The mailing -------------------------------------------------------------------------------------------------------------------------

export const mailClasses: Readonly<Record<MailClass, string>> = { FirstClass: "First Class", Standard: "Standard" };
export const classesOf = (design: Design | undefined): readonly MailClass[] =>
  design && design.MailClasses.length > 0 ? design.MailClasses : ["FirstClass", "Standard"];
export const designText = ({ Name, DesignID, SizeLabel }: Design): string =>
  `${Name || `Design ${DesignID}`}${SizeLabel ? ` (${SizeLabel})` : ""}`;
export function designWarning({ UnfilledFields, IsUpload }: Design): string | null {
  if (UnfilledFields.length > 0)
    return `This design has required fields this page doesn't fill: ${UnfilledFields.join(", ")}`;
  return IsUpload ? "Uploaded designs can't be edited here." : null;
}
export const sizes: readonly { value: NonNullable<Operations["openPostcardDesign"]["Body"]["Size"]>; text: string }[] =
  [
    { value: "46", text: "4.25 x 6 (First Class only)" },
    { value: "57", text: "5 x 7" },
    { value: "58", text: "5.5 x 8.5" },
    { value: "68", text: "6 x 8.5" },
    { value: "69", text: "6 x 9" },
    { value: "611", text: "6 x 11" },
  ];

export function recipientNotes({
  OutsideUS,
  IncompleteAddress,
  SharedCard,
}: Pick<Schemas["PostcardRecipients"], "OutsideUS" | "IncompleteAddress" | "SharedCard">): string {
  return [
    OutsideUS > 0 && `${OutsideUS} outside the US skipped`,
    IncompleteAddress > 0 && `${IncompleteAddress} with an incomplete address skipped`,
    SharedCard > 0 && `${SharedCard} share a household card`,
  ]
    .filter(Boolean)
    .join("; ");
}

/** A price isn't used in its last minutes: somebody still reads and confirms it. */
export const isPriceGood = (estimate: Estimate | null, now: number): boolean =>
  estimate !== null && Date.parse(estimate.ExpiresAt) - 5 * 60_000 > now;

export const lineText = (
  { Name, Quantity, Price, LineTotal }: Estimate["LineItems"][number],
  money: (amount: number) => string,
): string => `${Name}: ${Quantity ?? ""} x ${money(Price ?? 0)} = ${money(LineTotal ?? 0)}`;

// ---- What became of an order -------------------------------------------------------------------------------------------------------------

/** One that isn't known is taken as in doubt, never as not placed. */
export function statusOf({ State }: Pick<Order, "State">): { text: string; kind: "good" | "danger" | "attention" } {
  if (State === "Placed") return { text: "Placed", kind: "good" };
  if (State === "Refused") return { text: "Not placed", kind: "danger" };
  return { text: State === "Sending" ? "Being sent" : "Not known", kind: "attention" };
}
export function outcomeText({ State, OrderID, BatchID, Recipients, Message }: Order): string {
  if (State === "Placed")
    return `Placed: order ${OrderID ?? "?"}${BatchID ? `, batch ${BatchID}` : ""}, ${Recipients} recipients. Payment problems, if any, are resolved in the vendor portal.`;
  if (State === "Refused")
    return `The postcard service did not take the order. Nothing was bought.${Message ? ` ${Message}` : ""}`;
  return State === "Sending"
    ? "Open PMS is still sending this order. Don't order this mailing again. Click Refresh under Recent Orders in a few minutes."
    : "The postcard service gave no clear answer: the order may have been placed. Don't order this mailing again. Open PMS goes on looking for it. It is under Recent Orders until it is found or you settle it there.";
}

const refusals: Readonly<Record<string, string>> = {
  not_by_server: "The server isn't set up to mail postcards. Use the Windows app for it.",
  link_off: "Postcards are turned off. Turn them on in Setup.",
  not_configured: "No API key and secret are set up for this clinic or the default. Use Setup.",
  credentials_refused: "The postcard service rejected the API key or secret. Check them in Setup.",
  link_unreachable: "The server could not reach the postcard service. Try again shortly.",
  postcards_busy: "The postcard service is busy. Nothing was processed. Try again shortly.",
  address_not_allowed: "The editor address the postcard service returned is not allowed.",
  agreement_missing:
    "Patient names and addresses can't be sent until Setup records that a signed business associate agreement with the vendor is on file.",
  no_recipients: "Select at least one patient with a complete US mailing address.",
  estimate_ended: "This price is no longer valid. Nothing was ordered. Get a new estimate.",
  mailing_changed:
    "A name or an address of this mailing was changed meanwhile. Nothing was ordered. Get a new estimate.",
  clinic_not_allowed: "Patients of a clinic that you may not use can't be mailed. Leave them out.",
  too_late: "This order can no longer be canceled.",
  send_again_not_offered:
    "Open PMS can't send this order again by itself. Look for it in the vendor's portal. If it isn't there, choose that, and order the mailing anew.",
  not_in_doubt: "This order is no longer in doubt. Look under Recent Orders.",
};
export const refusalOf = (code: string | null | undefined): string | undefined => (code ? refusals[code] : undefined);

/** In the words of the Windows app, where it has some. */
export function postcardWords(error: unknown): string {
  if (error instanceof ApiError && !isInDoubt(error)) {
    const known = refusalOf(error.code);
    if (known) return known;
    if (error.code === "vendor_refused")
      return `The postcard service refused this: ${namedBeside(error.problem, error.problem.detail)}`.trim();
  }
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ");
}

/** Only the vendor's own pages open, and only over a connection that nobody reads. */
export function safeAddress(address: string | null | undefined): string | null {
  try {
    const url = new URL(address ?? "");
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}
/** Where the office signs in with its own login of the vendor. */
export const portal = "https://portal.pcmintegrations.com/";
