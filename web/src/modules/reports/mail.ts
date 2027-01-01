// SPDX-License-Identifier: AGPL-3.0-or-later
// To whom a report's labels and postcards go, and what stands on a birthday card (FormRpBirthday, FormRpTreatmentFinder).
import type { Schemas } from "../../api/types";
import { type Address, hasAddress, type LeftOut, type Piece } from "../../app/post/post";
import { recordsOf, textAt } from "./uds";

type Table = Schemas["ReportTable"];

/** "21st", "112th" */
export function ordinal(number: number): string {
  const teen = number % 100;
  if (teen >= 11 && teen <= 13) return `${number}th`;
  return `${number}${{ 1: "st", 2: "nd", 3: "rd" }[number % 10] ?? "th"}`;
}

export const tags = ["?FName", "?AgeOrdinal", "?Age"] as const;
/** A function in the place of a text: what stands in a name is never read as a sign of its own. */
export const cardText = (message: string, { name, age }: { name: string; age: number }): string =>
  message
    .replaceAll("?FName", () => name)
    .replaceAll("?AgeOrdinal", () => ordinal(age))
    .replaceAll("?Age", () => String(age));

/** One piece for each row that has an address. Without `message` they are labels. */
export function piecesOf(table: Table, message = ""): { pieces: readonly Piece[]; left: readonly LeftOut[] } {
  const pieces: Piece[] = [];
  const left: LeftOut[] = [];
  recordsOf(table).forEach((row, at) => {
    const text = (key: string) => textAt(row, key).trim();
    const key = `${textAt(row, "PatNum")} ${at}`;
    const name = [text("FName"), text("LName")].filter(Boolean).join(" ");
    const address: Address = {
      Address: text("Address"),
      Address2: text("Address2"),
      City: text("City"),
      State: text("State"),
      Zip: text("Zip"),
    };
    if (!hasAddress(address)) left.push({ key, name, why: "No address" });
    else
      pieces.push({
        key,
        name,
        address,
        // The practice itself wishes well, and not one of its clinics.
        ClinicNum: null,
        body: cardText(message, { name: text("Preferred") || text("FName"), age: Number(row.Age ?? 0) }),
      });
  });
  return { pieces, left };
}
