// SPDX-License-Identifier: AGPL-3.0-or-later
// What the window does while somebody types: capitals, telephone numbers, the town of a ZIP code, races that exclude each other.
import type { ListRows } from "../../../app/lists";
import { ssn } from "../words";
import type { Draft, Field } from "./draft";

const named = new Set<Field>(["LName", "FName", "MiddleI", "Preferred", "Salutation", "Address", "Address2", "City"]);
const phones = new Set<Field>(["HmPhone", "WkPhone", "WirelessPhone", "ICEPhone"]);
const states = new Set<Field>(["State", "MedicaidState"]);

/** (503)555-0101, also while it is typed. Anything else stays as it is. */
export function phoneTyped(text: string): string {
  const steps: readonly [RegExp, string][] = [
    [/^([2-9])$/, "($1"],
    [/^1(\d)$/, "1($1"],
    [/^(1?)\((\d{3})(\d)$/, "$1($2)$3"],
    [/^(1?)\((\d{3})\)(\d{3})(\d)$/, "$1($2)$3-$4"],
    [/^(1?)(\d{3})(\d{3})(\d{4})$/, "$1($2)$3-$4"],
  ];
  const step = steps.find(([form]) => form.test(text));
  return step ? text.replace(...step) : text;
}

/** A field as it stands after a key. */
export function typed(field: Field, text: string, region: string): string {
  if (phones.has(field)) return region === "US" || region === "CA" ? phoneTyped(text) : text;
  if (states.has(field)) {
    const most = region === "US" || region === "CA" ? 2 : 1;
    return text.length <= most ? text.toUpperCase() : text;
  }
  return named.has(field) && text.length === 1 ? text.toUpperCase() : text;
}

/** The number when one leaves the field: nine digits get their dashes. Only in America; what was read masked and not touched is left alone. */
export function leaveSsn(text: string, before: string, region: string): { text: string; fault?: string } {
  const formed = ssn(text);
  if (region !== "US" || !text || text === before || /^\d{3}-\d{2}-\d{4}$/.test(formed)) return { text: formed };
  return { text, fault: "Patient's Social Security Number is invalid." };
}

type ZipCode = ListRows["ZipCodes"];

/** The choices at the field: the frequent ones, or those of the code that stands there. */
export const zipChoices = (zip: string, all: readonly ZipCode[]): readonly ZipCode[] =>
  all.filter((one) => one.IsFrequent && (!zip.trim() || one.ZipCodeDigits === zip));

export type ZipLeft =
  { kind: "nothing" } | { kind: "new" } | { kind: "fill"; row: ZipCode } | { kind: "choose"; rows: readonly ZipCode[] };

/** After a code was typed: it fills city and state only when both are empty. One that nobody knows yet can be added to the list. */
export function leaveZip(
  { Zip, City, State }: Pick<Draft, "Zip" | "City" | "State">,
  all: readonly ZipCode[],
): ZipLeft {
  if (Zip.length < 5 || City || State) return { kind: "nothing" };
  const rows = all.filter((one) => one.ZipCodeDigits === Zip);
  const [row] = rows;
  if (!row) return { kind: "new" };
  return rows.length === 1 ? { kind: "fill", row } : { kind: "choose", rows };
}

export const townOf = ({ ZipCodeDigits, City, State }: ZipCode): Pick<Draft, "Zip" | "City" | "State"> => ({
  Zip: ZipCodeDigits,
  City,
  State,
});

/** Yes or No; the chosen one again is neither. */
export const textOk = (now: Draft["TxtMsgOk"], chosen: "Yes" | "No"): Draft["TxtMsgOk"] =>
  now === chosen ? "Unknown" : chosen;

// ---- Race and ethnicity ----

export const declinedRace = "ASKU-RACE";
export const declinedEthnicity = "ASKU-ETHNICITY";
/** Several, where nobody said which. */
export const severalRaces = "MULTI-RACE";
/** The short list, where the practice doesn't use the long one. */
export const shortRaces: readonly { code: string; text: string }[] = [
  { code: "2054-5", text: "AfricanAmerican" },
  { code: "1002-5", text: "AmericanIndian" },
  { code: "2028-9", text: "Asian" },
  { code: declinedRace, text: "DeclinedToSpecify" },
  { code: "2076-8", text: "HawaiiOrPacIsland" },
  { code: "2131-1", text: "Other" },
  { code: "2106-3", text: "White" },
];
export const shortEthnicities: readonly { code: string; text: string }[] = [
  { code: declinedEthnicity, text: "DeclinedToSpecify" },
  { code: "2186-5", text: "Not Hispanic" },
  { code: "2135-2", text: "Hispanic" },
];
const alone = new Set([declinedRace, "2131-1"]);

/** What the long list can't have together, in the words of its window. */
export function wrongRaces(chosen: readonly string[], ethnicities: ReadonlySet<string>): string | undefined {
  const own = chosen.filter((one) => ethnicities.has(one));
  if (chosen.length - own.length > 1 && chosen.includes(declinedRace))
    return "Cannot select 'DECLINED TO SPECIFY' and any other race.";
  if (own.length > 1 && own.includes(declinedEthnicity))
    return "Cannot select 'DECLINED TO SPECIFY' and any other ethnicity.";
  return own.length > 1 && own.includes("2186-5")
    ? "Cannot select 'NOT HISPANIC OR LATINO' and a Hispanic or Latino ethnicity."
    : undefined;
}

/** One race chosen or taken away. Declined and Other each stand alone: the last choice counts. */
export function toggleRace(chosen: readonly string[], code: string): readonly string[] {
  if (chosen.includes(code)) return chosen.filter((one) => one !== code);
  return alone.has(code) ? [code] : [...chosen.filter((one) => !alone.has(one)), code];
}
