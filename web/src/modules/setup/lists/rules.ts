// SPDX-License-Identifier: AGPL-3.0-or-later
// What the small lists can't be saved with, who shows, and the towns of a zip code.
import type { Schemas } from "../../../api/types";
import { type ListRows, type Lists, prefOf } from "../../../app/lists";

/** All typed words, in any of these. A phone number is found by its digits alone too. */
export function has(words: readonly string[], typed: string): boolean {
  const text = words.join(" ").toLowerCase();
  const digits = text.replace(/[^\d ]/g, "");
  const one = (word: string) =>
    text.includes(word) || (/^[\d().-]+$/.test(word) && digits.includes(word.replace(/\D/g, "")));
  return typed.toLowerCase().split(/\s+/).filter(Boolean).every(one);
}

/** "1 pharmacy", "3 pharmacies" */
export const countText = (count: number, one: string): string => {
  if (count === 1) return `1 ${one}`;
  return `${count} ${one.endsWith("y") ? `${one.slice(0, -1)}ies` : `${one}s`}`;
};

const byText = new Intl.Collator("en", { sensitivity: "base", numeric: true });
/** In the order of what `wordsOf` gives, the first first. */
export const inOrder = <Row>(rows: readonly Row[], wordsOf: (row: Row) => readonly string[]): readonly Row[] =>
  rows.toSorted((one, other) => {
    const words = wordsOf(other);
    return wordsOf(one).reduce((found, word, at) => found || byText.compare(word, words[at] ?? ""), 0);
  });

export const isSaid = (text: string): boolean => text.trim() !== "";

// ---- Phone numbers ------------------------------------------------------------------------------------------------------------------

/** The server writes them as the practice does; here they only have to be whole. A 1 before them doesn't count. */
export const isPhone = (typed: string): boolean => typed.replace(/\D/g, "").replace(/^1+/, "").length >= 10;

// ---- Employees ----------------------------------------------------------------------------------------------------------------------

export type Employee = Required<Schemas["Employee"]>;
export interface EmployeeSieve {
  Hidden: boolean;
  Furloughed: boolean;
  "Non-Furloughed": boolean;
  "Working Office": boolean;
  "Working From Home": boolean;
}
export const everyone: EmployeeSieve = {
  Hidden: false,
  Furloughed: true,
  "Non-Furloughed": true,
  "Working Office": true,
  "Working From Home": true,
};
export const showsEmployee = (one: Employee, sieve: EmployeeSieve): boolean =>
  (sieve.Hidden || !one.IsHidden) &&
  sieve[one.IsFurloughed ? "Furloughed" : "Non-Furloughed"] &&
  sieve[one.IsWorkingHome ? "Working From Home" : "Working Office"];

/** A title of the practice that is hidden now says so. */
export const titleOf = (key: number | null, titles: readonly ListRows["Defs"][]): string => {
  const title = titles.find(({ DefNum }) => DefNum === key);
  return title ? `${title.ItemName}${title.IsHidden ? " (hidden)" : ""}` : "";
};

const reasons = { ClockEvents: "clock events", TimeAdjusts: "time adjustments", User: "a user" } as const;
/** What became of Delete All, in words. */
export function deletedText(
  { EmployeeNums, Kept }: Schemas["EmployeesDeleted"],
  employees: readonly Employee[],
): string {
  const nameOf = (key: number) => {
    const one = employees.find(({ EmployeeNum }) => EmployeeNum === key);
    return one ? `${one.FName} ${one.LName}`.trim() : String(key);
  };
  const kept = Kept.map(({ EmployeeNum, Reason }) => `${nameOf(EmployeeNum)} (${reasons[Reason]})`);
  const done = `${countText(EmployeeNums.length, "employee")} deleted.`;
  return kept.length > 0 ? `${done} Kept, as they are in use: ${kept.join(", ")}.` : done;
}

/** A list for a spreadsheet, each field in quotes. */
export const toCsv = (rows: readonly (readonly string[])[]): string =>
  rows.map((row) => row.map((one) => `"${one.replaceAll('"', '""')}"`).join(",")).join("\r\n");

// ---- Pharmacies ---------------------------------------------------------------------------------------------------------------------

/**
 * The clinics of a pharmacy as they are sent: those one may see as they are chosen now, and the others as they were. What stays keeps its key.
 */
export function clinicsTo(
  now: readonly Schemas["PharmClinic"][],
  chosen: ReadonlySet<number>,
  mayChoose: (clinic: number) => boolean,
): Schemas["PharmacySave"]["Clinics"] {
  const kept = now.filter(({ ClinicNum }) => !mayChoose(ClinicNum ?? 0) || chosen.has(ClinicNum ?? 0));
  const there = new Set(kept.map(({ ClinicNum }) => ClinicNum ?? 0));
  return [
    ...kept.map(({ PharmClinicNum = null, ClinicNum = null }) => ({ PharmClinicNum, ClinicNum })),
    ...[...chosen].filter((one) => !there.has(one)).map((ClinicNum) => ({ ClinicNum })),
  ];
}

// ---- Places -------------------------------------------------------------------------------------------------------------------------

export const countyFault = (name: string, key: number, all: readonly ListRows["Counties"][]): string | null => {
  if (!isSaid(name)) return "Please enter a county name.";
  const isThere = all.some(
    (one) => one.CountyNum !== key && one.CountyName.toLowerCase() === name.trim().toLowerCase(),
  );
  return isThere ? "County name already exists. Duplicate not allowed." : null;
};

export const hasMedicaidLength = (prefs: Lists<"Prefs">["Prefs"]): boolean =>
  prefOf(prefs, "EnforceMedicaidIDLength") === "1";

/** The towns that a zip code brings when one leaves it: only while neither the city nor the state is there. */
export const townsOf = (
  { Zip, City, State }: { Zip: string; City: string; State: string },
  all: readonly ListRows["ZipCodes"][],
): readonly ListRows["ZipCodes"][] | null => {
  if (Zip.length < 5 || City || State) return null;
  return all.filter(({ ZipCodeDigits }) => ZipCodeDigits === Zip);
};
