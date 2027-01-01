// SPDX-License-Identifier: AGPL-3.0-or-later
// The transaction report of X-Charge: its rows as the program writes them, comma after comma.
import type { Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";
import { dayOf } from "../members/file";

export type ReportRow = Schemas["XChargeReportRow"];
export const atOnce = 5000;

/** "($12.50)" is less than nothing. Null: no amount. */
function amountOf(text: string): number | null {
  const plain = text.replaceAll("$", "").replaceAll('"', "").trim();
  if (plain === "") return 0;
  const found = /^(\()?(-?\d*\.?\d+)\)?$/.exec(plain);
  return found ? Number(found[2]) * (found[1] ? -1 : 1) : null;
}
/** "01/05/2027" and "14:03:22" */
function timeOf(day: string, time: string, timeAt: (day: Day, minutes: number) => string): string | null {
  const date = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(day);
  const clock = /^\s*(\d\d):(\d\d):(\d\d)/.exec(time);
  if (!date || !clock) return null;
  const two = (text = "") => text.padStart(2, "0");
  const named = dayOf(`${date[3]}${two(date[1])}${two(date[2])}`);
  const [hours, minutes] = [Number(clock[1]), Number(clock[2])];
  if (!named || hours > 23 || minutes > 59 || Number(clock[3]) > 59) return null;
  return timeAt(named, hours * 60 + minutes).replace(/(T\d\d:\d\d):\d\d/, `$1:${clock[3]}`);
}
/** Only its last four digits leave this computer. */
const masked = (card: string): string => {
  const digits = card.replace(/[\s-]/g, "");
  return /^\d{12,}$/.test(digits) ? `${"X".repeat(digits.length - 4)}${digits.slice(-4)}` : card;
};

export function readReport(
  text: string,
  timeAt: (day: Day, minutes: number) => string,
): { rows: ReportRow[] } | { fault: string } {
  const rows: ReportRow[] = [];
  const lines = text.split(/\r?\n/);
  for (const [at, line] of lines.entries()) {
    const parts = line.split(",");
    const part = (index: number) => parts[index] ?? "";
    // A day without transactions has a line of commas.
    if (parts.length < 16 || parts.every((one) => one === "")) continue;
    const [Amount, BatchTotal] = [amountOf(part(1)), amountOf(part(6))];
    const TransactionDateTime = timeOf(part(14), part(15), timeAt);
    if (Amount === null || BatchTotal === null || TransactionDateTime === null)
      return { fault: `Line ${at + 1} is not as X-Charge writes it. Nothing was imported.` };
    rows.push({
      TransType: part(0),
      Amount,
      CCEntry: part(2),
      // "PAT" and the number
      PatNum: /^...(\d+)/.test(part(3)) ? Number(/^...(\d+)/.exec(part(3))?.[1]) : 0,
      Result: part(4),
      ClerkID: part(5),
      BatchTotal,
      ResultCode: part(7),
      Expiration: part(8),
      CCType: part(9),
      CreditCardNum: masked(part(10)),
      BatchNum: part(11),
      ItemNum: part(12),
      ApprCode: part(13),
      TransactionDateTime,
    });
  }
  return rows.length > 0 ? { rows } : { fault: "There are no transactions in this file." };
}
