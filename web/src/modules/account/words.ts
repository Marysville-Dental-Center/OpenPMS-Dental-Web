// SPDX-License-Identifier: AGPL-3.0-or-later
// Names, dates and amounts in words. It writes what the API says and decides nothing.
import type { Schemas } from "../../api/types";
import { nameOf } from "../../app/patient";
import { type Day, shortDate } from "../../ui/dates";
import { type Cents, showMoney, toCents } from "../../ui/money";

export interface Named {
  LName?: string;
  FName?: string;
  MiddleI?: string;
  Preferred?: string;
}

/** The amounts of the API as cents. What it leaves out is nothing. */
export const cents = (dollars: number | null | undefined): Cents => toCents(dollars ?? 0);

/** 1,234.50 */
export const amount = (dollars: number | null | undefined): string => showMoney(cents(dollars));
/** 1234.50 */
export const plain = (of: Cents): string => showMoney(of).replaceAll(",", "");
/** $1,234.50, and -$10.00 */
export const currency = (of: Cents): string => `${of < 0 ? "-" : ""}$${showMoney(Math.abs(of))}`;
export const dollars = (of: number | null | undefined): string => currency(cents(of));

/** 3/9/2027. A day before 1880 stands for none. */
export const date = (day: Day | null | undefined): string => (day && day >= "1880" ? shortDate(day) : "");

/** Sample, 'Annie' Anna B */
/** Anna 'Annie' B Sample */
export const nameFL = ({ LName = "", FName = "", MiddleI = "", Preferred = "" }: Named = {}): string =>
  [FName, Preferred && `'${Preferred}'`, MiddleI, LName].filter(Boolean).join(" ");
export const nameLF = ({ LName = "", FName = "", MiddleI = "", Preferred = "" }: Named = {}): string =>
  LName || FName ? nameOf({ LName, FName, MiddleI, Preferred }) : "";

/** Anna 'Annie' */
export const nameFirst = ({ FName = "", Preferred = "" }: Named = {}): string =>
  [FName, Preferred && `'${Preferred}'`].filter(Boolean).join(" ");

/** Who paid. */
export const shortName = ({ FName, Preferred, LName }: Named = {}): string => FName || Preferred || LName || "";

/** A note with its lines, whichever way they end: old rows have all three, and a browser shows nothing for the oldest. */
export const withLines = (note: string): string => note.replace(/\r\n?/g, "\n");

export const lines = (...parts: readonly (string | false | undefined)[]): string =>
  parts
    .filter(Boolean)
    .map((part) => withLines(part as string))
    .join("\n");

/** Everybody whom the rows of an answer name by number. */
export type People = ReadonlyMap<number, Named>;
export const peopleOf = ({ Family, OtherPatients }: Pick<Schemas["AccountModule"], "Family" | "OtherPatients">) =>
  new Map<number, Named>([...(OtherPatients ?? []), ...(Family?.Members ?? [])].map((one) => [one.PatNum ?? 0, one]));
