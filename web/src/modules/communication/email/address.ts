// SPDX-License-Identifier: AGPL-3.0-or-later
// Addresses of an e-mail: several in one line, the one that a message goes out from, and the autograph that belongs to it
// (EmailMessages.GetAddressSimple, EmailAddresses.GetByClinic and OverrideSenderAddressClinical, EmailAutographs.GetForOutgoing).
import type { ListRows } from "../../../app/lists";

type EmailAddress = ListRows["EmailAddresses"];
type EmailAutograph = ListRows["EmailAutographs"];
type Clinic = Pick<ListRows["Clinics"], "ClinicNum" | "EmailAddressNum" | "EmailAliasOverride">;

/** `"Demo, Ines" <ines@example.com>; jay@example.com` as two. What stands in quotes or in `<>` isn't cut. */
export function split(text: string): string[] {
  const all: string[] = [];
  let one = "";
  let isQuoted = false;
  let isWithin = false;
  for (const letter of text) {
    if (letter === '"') isQuoted = !isQuoted;
    else if (!isQuoted && letter === "<") isWithin = true;
    else if (letter === ">") isWithin = false;
    if (/[,;\r\n]/.test(letter) && !isQuoted && !isWithin) {
      all.push(one);
      one = "";
    } else one += letter;
  }
  return [...all, one].map((part) => part.trim()).filter(Boolean);
}
export const join = (addresses: readonly string[]): string => addresses.join(", ");

/** The address alone, without the name before it. */
export function simple(address: string | null | undefined): string {
  const text = (address ?? "").trim();
  const from = text.indexOf("<");
  const to = text.indexOf(">");
  return from < 0 || to < from ? text : text.slice(from + 1, to).trim();
}
/** The name before it, without its quotes; empty without one. */
export function nameIn(address: string): string {
  const at = address.indexOf("<");
  return at < 0
    ? ""
    : address
        .slice(0, at)
        .trim()
        .replace(/^"(.*)"$/, "$1");
}
/** With a name before it, in quotes where the name has a sign that means something in an address. */
export const named = (name: string, address: string): string => {
  const plain = name.replace(/["\\<>\r\n]/g, "").trim();
  if (!plain) return address;
  return `${/^[\w .'-]+$/.test(plain) ? plain : `"${plain}"`} <${address}>`;
};
export const isSame = (one: string, other: string): boolean =>
  simple(one).toLowerCase() === simple(other).toLowerCase();

/** Whether it can be one at all. Whether it is, only the mail server knows. */
export const isAddress = (address: string): boolean => /^[^\s@<>,;"]+@[^\s@<>,;"]+$/.test(simple(address));

// ---- From ------------------------------------------------------------------------------------------------------------------------------

const plainFrom = (one: EmailAddress): string => one.SenderAddress || one.EmailUsername;

/** What the recipient sees: a clinic may have a name of its own before the address. */
export function fromText(one: EmailAddress, clinic: Clinic | undefined): string {
  const sender = one.SenderAddress;
  const isPlain = sender.trim() !== "" && !/[<>]/.test(sender);
  return isPlain && clinic?.EmailAliasOverride ? `${clinic.EmailAliasOverride} <${sender}>` : plainFrom(one);
}

/** The clinic's address, else the practice's, else the first that belongs to nobody alone. */
export function ofClinic(all: readonly EmailAddress[], clinic: Clinic | undefined, practice: number) {
  const numbered = (number: number | null | undefined) => all.find((one) => number && one.EmailAddressNum === number);
  return numbered(clinic?.EmailAddressNum) ?? numbered(practice) ?? all.find((one) => !one.UserNum);
}

/** Those one may send from: the clinic's first, then the others of the practice, then one's own. */
export function offered(
  all: readonly EmailAddress[],
  me: number | undefined,
  clinic: Clinic | undefined,
  practice: number,
): readonly EmailAddress[] {
  const first = ofClinic(all, clinic, practice);
  const shared = all.filter((one) => !one.UserNum && one !== first);
  const own = all.filter((one) => one.UserNum && one.UserNum === me && one !== first);
  return [...(first ? [first] : []), ...shared, ...own];
}

/** A new message goes out from one's own address, if one has any. */
export const usual = (
  all: readonly EmailAddress[],
  me: number | undefined,
  clinic: Clinic | undefined,
  practice: number,
): EmailAddress | undefined => all.find((one) => one.UserNum && one.UserNum === me) ?? ofClinic(all, clinic, practice);

/** The one that a stored message names. */
export const behind = (all: readonly EmailAddress[], from: string): EmailAddress | undefined =>
  from.trim() === ""
    ? undefined
    : all.find((one) => [one.SenderAddress, one.EmailUsername].some((known) => known && isSame(known, from)));

// ---- Autographs ------------------------------------------------------------------------------------------------------------------------

export function autographOf(all: readonly EmailAutograph[], from: EmailAddress | undefined) {
  const known = [from?.EmailUsername, from?.SenderAddress].map((one) => simple(one).toLowerCase()).filter(Boolean);
  // One autograph may name several addresses.
  return all.find(({ EmailAddress }) => known.some((one) => simple(EmailAddress).toLowerCase().includes(one)));
}

/** It has pictures or HTML, so it can't stand in a plain text. */
export const isFormatted = ({ AutographText }: Pick<EmailAutograph, "AutographText">): boolean =>
  /<\s*([^ >]+)[^>]*>.*?<\s*\/\s*\1\s*>/.test(AutographText) ||
  /\[\[img:.*(?:bmp|gif|jpeg|jpg|png|svg)\]\]/i.test(AutographText);

/** Below the text, unless it ends with it already. */
export function withAutograph(text: string, { AutographText }: Pick<EmailAutograph, "AutographText">): string {
  if (!AutographText || text.trimEnd().toLowerCase().endsWith(AutographText.trim().toLowerCase())) return text;
  return `${text}\n\n${AutographText.replace(/\r\n?/g, "\n")}`;
}
