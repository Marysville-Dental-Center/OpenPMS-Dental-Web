// SPDX-License-Identifier: AGPL-3.0-or-later
// From what one types in one field to the searches of the API. Everything goes in the body: an address is kept in logs.
import type { Schemas } from "../api/types";
import { readDate } from "../ui/dates";

export type Wanted = Schemas["PatientSearch"];

/** % and _ stand for any letters in the API's search. Typed ones are meant as they are. */
const plain = (text: string) => text.replace(/[\\%_]/g, "\\$&");

/**
 * The searches for one text, the most likely first; who fits one of them is found. A name in any order, a birth date, a phone number, a
 * patient number, the number of a claim, an e-mail address, a chart number or the ID of a subscriber.
 */
export function searchesFor(typed: string, today: string): readonly Wanted[] {
  const text = typed.trim().replace(/\s+/g, " ");
  if (!text) return [];
  const number = /^#\s*(\d{1,15})$/.exec(text)?.[1];
  if (number) return [{ PatNum: Number(number) }];
  if (/^\d{1,4}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(text)) {
    const date = readDate(text, today);
    if (date.value) return [{ Birthdate: date.value }];
  }
  if (text.includes("@")) return [{ Email: text }];
  if (/^\+?[\d\s().-]+$/.test(text)) {
    const digits = text.replace(/\D/g, "");
    if (!digits) return [];
    return [
      ...(digits.length <= 9 && !digits.startsWith("0") ? [{ PatNum: Number(digits) }] : []),
      ...(digits.length >= 3 ? [{ Phone: digits }] : []),
      ...(digits.length >= 4 ? [{ ClaimNumber: text }] : []),
    ];
  }
  if (/\d/.test(text)) return [{ ChartNumber: plain(text) }, { SubscriberID: plain(text) }, { ClaimNumber: text }];
  const [last = "", first = ""] = text.split(",").map((part) => plain(part.trim()));
  if (text.includes(","))
    return last || first ? [{ ...(last && { LName: last }), ...(first && { FName: first }) }] : [];
  const words = text.split(" ").map(plain);
  if (words.length === 1) return [{ LName: last }, { FName: last }];
  const [one = "", ...others] = words;
  const rest = others.join(" ");
  // "Anna Sample", "Sample Anna", and the name "Van Dyke" itself.
  return [{ FName: one, LName: rest }, { LName: one, FName: rest }, { LName: words.join(" ") }];
}
