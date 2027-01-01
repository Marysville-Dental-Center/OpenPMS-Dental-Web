// SPDX-License-Identifier: AGPL-3.0-or-later
// Sheets of labels, three beside each other and ten below each other (FormRpLaserLabels of the Windows app): what stands on each, which ones
// stay free because they are used already, and where each is on the paper.
import type { Filled } from "../../app/sheets/drawing";

export interface Label {
  name: string;
  address: string;
  address2: string;
  city: string;
  state: string;
  zip: string;
}
export const onSheet = 30;
const across = 3;
/** Where the first one is, and how far it is to the next: in hundredths of an inch, as layouts count. */
const [left, top, width, height] = [50, 75, 275, 100];

/** An empty part leaves nothing behind: no comma without a city, and no line. */
export function linesOf({ name, address, address2, city, state, zip }: Label): readonly string[] {
  const place = [state, zip].filter(Boolean).join("   ");
  return [name, address, address2, [city, place].filter(Boolean).join(", ")].map((line) => line.trim()).filter(Boolean);
}

/** On the screen the address is one line, so that the whole sheet is in view. */
export const shortLinesOf = ({ address, address2, ...label }: Label): readonly string[] =>
  linesOf({ ...label, address: [address, address2].filter((one) => one.trim()).join(", "), address2: "" });

interface Person {
  LName: string;
  FName: string;
  MiddleI: string;
  Address: string;
  Address2: string;
  City: string;
  State: string;
  Zip: string;
}
export const ofPerson = ({ LName, FName, MiddleI, ...one }: Person): Label => ({
  name: [FName, MiddleI, LName].filter(Boolean).join(" "),
  address: one.Address,
  address2: one.Address2,
  city: one.City,
  state: one.State,
  zip: one.Zip,
});

export interface Carrier extends Omit<Person, "LName" | "FName" | "MiddleI"> {
  CarrierNum: number;
  CarrierName: string;
}
export const ofCarrier = (one: Carrier): Label => ({
  name: one.CarrierName,
  address: one.Address,
  address2: one.Address2,
  city: one.City,
  state: one.State,
  zip: one.Zip,
});

const sortText = ({ CarrierName, Address }: Carrier): string => `${CarrierName}${Address}`.trimEnd().toUpperCase();
/** By the letters themselves, as the old window compared them. */
const order = (one: string, other: string): number => (one < other ? -1 : one > other ? 1 : 0);

/** All from one to another by name and then address, both included, also hidden ones. */
export function carriersBetween(all: readonly Carrier[], from: Carrier, to: Carrier): readonly Carrier[] {
  const [first, last] = [sortText(from), sortText(to)];
  return all
    .filter((one) => sortText(one) >= first && sortText(one) <= last)
    .toSorted(
      (one, other) => order(sortText(one), sortText(other)) || order(one.City.toUpperCase(), other.City.toUpperCase()),
    );
}

/** What is on each sheet; the first `start` of the first one stay free. */
export function sheetsOf(labels: readonly Label[], start: number): readonly (readonly (Label | null)[])[] {
  if (labels.length === 0) return [];
  const all: (Label | null)[] = [...Array.from({ length: start }, () => null), ...labels];
  return Array.from({ length: Math.ceil(all.length / onSheet) }, (_, at) =>
    all.slice(at * onSheet, (at + 1) * onSheet),
  );
}

/** As the printer gets them. */
export const papersOf = (sheets: ReturnType<typeof sheetsOf>): readonly Filled[] =>
  sheets.map((sheet) => ({
    Sheet: { SheetType: "LabelPatient", FontName: "Arial", FontSize: 11, Width: 850, Height: 1100 },
    Fields: sheet.flatMap((label, at) => {
      if (!label) return [];
      const lines = linesOf(label);
      const isLong = lines.length > 3 || lines.some((line) => line.length > 32);
      return [
        {
          FieldType: "OutputText" as const,
          FieldValue: lines.join("\n"),
          XPos: left + (at % across) * width,
          YPos: top + Math.floor(at / across) * height,
          // Some room to the next one.
          Width: width - 15,
          Height: height,
          FontSize: isLong ? 9 : 11,
        },
      ];
    }),
  }));

// ---- Birthdays --------------------------------------------------------------------------------------------------------------------------

/** "12-31" */
export type MonthDay = string;
const two = (number: number): string => String(number).padStart(2, "0");
const lastDay = (month: number): number => new Date(Date.UTC(2028, month, 0)).getUTCDate();

/** "3/4" as "03-04"; nothing where it is no day of a year. */
export function readMonthDay(text: string): MonthDay | undefined {
  const [, month = "", day = ""] = /^\s*(\d{1,2})[/-](\d{1,2})\s*$/.exec(text) ?? [];
  const isDay = Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= lastDay(Number(month));
  return isDay ? `${two(Number(month))}-${two(Number(day))}` : undefined;
}
export const monthDayText = (day: MonthDay): string => day.replace("-", "/");

export interface Birthdays {
  from: MonthDay;
  to: MonthDay;
}
/** The whole month after that of today. */
export function nextMonth(today: string): Birthdays {
  const month = (Number(today.slice(5, 7)) % 12) + 1;
  return { from: `${two(month)}-01`, to: `${two(month)}-${lastDay(month)}` };
}
/** A month later or earlier; the last day of a month becomes the last day of the other. */
export function monthsOn({ from, to }: Birthdays, by: 1 | -1): Birthdays {
  const move = (day: MonthDay, keepsLast: boolean): MonthDay => {
    const [month = 1, date = 1] = day.split("-").map(Number);
    const next = ((month - 1 + by + 12) % 12) + 1;
    const isLast = keepsLast && date >= Math.min(lastDay(month), month === 2 ? 28 : 31);
    return `${two(next)}-${two(isLast ? lastDay(next) : Math.min(date, lastDay(next)))}`;
  };
  return { from: move(from, false), to: move(to, true) };
}
