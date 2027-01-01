// SPDX-License-Identifier: AGPL-3.0-or-later
// The values of a letter merge as they are written in the letter. The API gives facts: a date as a date, a definition by its number. They are
// written as FormQuery.MakeReadable of the Windows app writes them, and nothing is added.
import type { Operations } from "../../api/types";
import { defsOf, type Lists } from "../../app/lists";
import { type Day, parts, timeText } from "../../ui/dates";

export type Fact = Operations["getLetterMergeData"]["Answer"]["Values"][number];
export const valueLists = ["Defs", "Providers", "FeeScheds"] as const;
type Needed = Lists<(typeof valueLists)[number]>;
export interface Clock {
  today: Day;
  inPractice: (time: string) => { day: Day; minutes: number };
}

/** The name that a field has in the template: `referral.LName` is `RefLName`. */
export const nameInTemplate = (field: string): string =>
  /^referral\./i.test(field) ? `Ref${field.slice("referral.".length)}` : field;

/** 1/2/2027, as on the papers of the Windows app. */
function dayText(value: string): string {
  const { year, month, day } = parts(value.slice(0, 10));
  return year > 1880 ? `${month}/${day}/${year}` : "";
}

/** "47"; of a child the months too. */
export function ageText(birth: Day, today: Day): string {
  if (birth > today) return "";
  const [from, to] = [parts(birth), parts(today)];
  const months = (to.year - from.year) * 12 + to.month - from.month - (to.day < from.day ? 1 : 0);
  const years = Math.floor(months / 12);
  return years < 18 ? `${years}y ${months % 12}m` : String(years);
}

const amounts = new Set(["bal_0_30", "bal_31_60", "bal_61_90", "balover90", "baltotal", "insest"]);

/** Nothing where there is no fact. */
export function wordsOf({ FieldName, Value }: Fact, { Defs, Providers, FeeScheds }: Needed, clock: Clock): string {
  if (Value === null || Value === "") return "";
  const name = FieldName.toLowerCase().replace(/^referral\./, "");
  const number = Number(Value);
  const text = String(Value);
  if (name === "age") return ageText(text.slice(0, 10), clock.today);
  if (name === "birthdate" || name.startsWith("date")) return dayText(text);
  if (name === "nextschedappt") {
    const { day, minutes } = clock.inPractice(text);
    return `${timeText(minutes)}   ${dayText(day)}`;
  }
  if (amounts.has(name)) return number.toFixed(2);
  if (typeof Value === "boolean") return Value ? "True" : "False";
  const defNamed = (category: Parameters<typeof defsOf>[1]) =>
    defsOf(Defs, category).find((one) => one.DefNum === number)?.ItemName ?? "";
  if (name === "billingtype") return defNamed("BillingTypes");
  if (name === "specialty") return defNamed("ProviderSpecialties");
  if (name === "priprov" || name === "secprov") return Providers.find((one) => one.ProvNum === number)?.Abbr ?? "";
  if (name === "feesched") return FeeScheds.find((one) => one.FeeSchedNum === number)?.Description ?? "";
  return text;
}

export function valuesOf(facts: readonly Fact[], lists: Needed, clock: Clock): ReadonlyMap<string, string> {
  return new Map(facts.map((one) => [nameInTemplate(one.FieldName).toLowerCase(), wordsOf(one, lists, clock)]));
}
