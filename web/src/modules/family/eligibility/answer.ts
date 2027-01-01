// SPDX-License-Identifier: AGPL-3.0-or-later
// What a payer's answer about benefits (X12 271) says, line by line, and what each line would be in a plan. The server gives the dates of the
// coverage and doesn't give these lines; once it does, this file, x12.ts and codes.ts can go. What isn't understood is said, and never left out.

import { type Day, shortDate } from "../../../ui/dates";
import { benefitFault, categoryNum } from "../plan/benefits";
import type { Benefit } from "../plan/draft";
import { amount } from "../words";
import { actions, dates, informations, insurances, levels, periods, quantities, reasons, services } from "./codes";
import { at, type Message, partAt, type Segment } from "./x12";

type Lists = Parameters<typeof categoryNum>[0] & {
  ProcedureCodes: readonly { CodeNum: number; ProcCode: string; AbbrDesc: string }[];
};

/** One EB segment for one kind of work, with the segments that belong to it. */
export interface Line {
  key: string;
  segment: Segment;
  more: readonly Segment[];
  /** In whose part of the answer it stands. */
  about: "subscriber" | "dependent";
}

export interface Answer {
  message: Message;
  lines: readonly Line[];
  /** Why the payer refuses, and what it asks to do. */
  refusals: readonly string[];
  /** More than one person is insured in it, or more than one depends on them: then nobody knows whose a line is. */
  isOfSeveral: boolean;
  hasDependent: boolean;
}

const refusalOf = (one: Segment): string => {
  const say = (words: Readonly<Record<string, string>>, code: string, name: string) =>
    words[code] ?? (code && `${name} ${code}, which isn't known here`);
  const why = say(reasons, at(one, 3), "The payer's reason");
  return [why || "The payer gave no reason", say(actions, at(one, 4), "What to do:")].filter(Boolean).join(". ");
};

const ends = new Set(["HL", "SE", "GE", "IEA", "ST", "GS", "ISA"]);

export function answerOf(message: Message): Answer {
  const { segments, repetition } = message;
  const lines: Line[] = [];
  let open: { segment: Segment; more: Segment[] } | null = null;
  let about: Line["about"] = "subscriber";
  /** Between LS and LE stands somebody else whom the line names. */
  let isInside = false;
  const close = () => {
    if (!open) return;
    const { segment, more } = open;
    const service = at(segment, 3);
    const all = repetition ? service.split(repetition).filter(Boolean) : [service];
    for (const [count, one] of (all.length > 0 ? all : [""]).entries())
      lines.push({
        key: `${lines.length}.${count}`,
        segment: segment.map((element, place) => (place === 3 ? one : element)),
        more,
        about,
      });
    open = null;
    isInside = false;
  };
  for (const segment of segments) {
    const [id = ""] = segment;
    if (id === "EB") {
      close();
      open = { segment, more: [] };
      continue;
    }
    const isPerson = id === "NM1" && !isInside && ["IL", "03"].includes(at(segment, 1));
    if (ends.has(id) || isPerson) close();
    if (id === "HL") about = at(segment, 3) === "23" ? "dependent" : "subscriber";
    if (id === "LS") isInside = true;
    if (id === "LE") isInside = false;
    open?.more.push(segment);
  }
  close();
  const count = (level: string) => segments.filter((one) => one[0] === "HL" && at(one, 3) === level).length;
  return {
    message,
    lines,
    refusals: segments.filter((one) => one[0] === "AAA").map(refusalOf),
    isOfSeveral: count("22") > 1 || count("23") > 1,
    hasDependent: count("23") > 0,
  };
}

// ---- One line in words ----

export interface Options {
  network: "in" | "out";
  /** Whose percentage the payer sends. */
  pays: "patient" | "insurance";
}

export interface Reading {
  line: Line;
  group: "coverage" | "left" | "benefit" | "other" | "unread";
  what: string;
  value: string;
  /** Messages, dates, names and numbers that belong to it. */
  notes: readonly string[];
  /** As the plan would have it; whose it is isn't said yet. */
  benefit: Benefit | null;
  /** Why it can't be taken over. */
  why: string | null;
}

const day = (text: string): Day | null => {
  const [, year, month, date] = /^(\d{4})(\d\d)(\d\d)$/.exec(text) ?? [];
  if (!year || year < "1880") return null;
  const found = `${year}-${month}-${date}`;
  const real = new Date(`${found}T00:00:00Z`);
  return !Number.isNaN(real.getTime()) && real.toISOString().startsWith(found) ? found : null;
};

/** A day, or two with a dash between. `null`: it is no date. */
const dayWords = (kind: string, text: string): string | null => {
  const days = kind === "RD8" ? text.split("-").map(day) : [day(text)];
  return days.every((one) => one !== null) ? days.map(shortDate).join("-") : null;
};
export const dateName = (code: string): string => dates[code] ?? `Date of kind ${code}`;

/** The last visit that a limit names, for the insurance history. */
export function lastVisitOf({ segment, more }: Line, today: Day): Day | null {
  if (at(segment, 1) !== "F") return null;
  const found = more.find((one) => one[0] === "DTP" && at(one, 1) === "304");
  const date = found ? day(at(found, 3)) : null;
  return date && date <= today ? date : null;
}

const numberOf = (text: string): number | null => (/^-?\d*\.?\d+$|^\d+\.$/.test(text) ? Number(text) : null);

/** From "0.8" the 80. `null`: it is no percentage. */
function percentOf(text: string): number | null {
  const share = numberOf(text);
  if (share === null) return null;
  const percent = Math.round(share * 1e6) / 1e4;
  return percent >= 0 && percent <= 100 ? percent : null;
}

type Often = Pick<Benefit, "QuantityQualifier" | "TimePeriod" | "Quantity">;
const wholeOf = (text: string): number | null => {
  const count = numberOf(text);
  return count !== null && Number.isInteger(count) && count >= 1 && count <= 255 ? count : null;
};

/** How often: one of the four ways that a plan knows, and nothing that is only near to it. */
export function oftenOf(segment: Segment): Often | null {
  const [kind, period] = [at(segment, 1), at(segment, 5)];
  const count = wholeOf(at(segment, 2));
  const times = at(segment, 6) === "" ? 1 : wholeOf(at(segment, 6));
  // On which days or in which pattern: a plan has no place for it, and without it the line would say more than the payer does.
  if ([3, 4, 7, 8].some((place) => at(segment, place) !== "")) return null;
  if (!["", "VS", "FL"].includes(kind) || count === null || times === null) return null;
  if (period === "21" && count === 1) return { QuantityQualifier: "Years", TimePeriod: "None", Quantity: times };
  if ((period === "22" || period === "23") && times === 1)
    return {
      QuantityQualifier: "NumberOfServices",
      TimePeriod: period === "22" ? "ServiceYear" : "CalendarYear",
      Quantity: count,
    };
  if (period === "34" && count === 1) return { QuantityQualifier: "Months", TimePeriod: "None", Quantity: times };
  if (period === "34" && times === 12)
    return { QuantityQualifier: "NumberOfServices", TimePeriod: "NumberInLast12Months", Quantity: count };
  return null;
}

const some = (count: number, word: string) => (count === 1 ? word : `${count} ${word}s`);
const yearNames: Readonly<Record<string, string>> = {
  ServiceYear: "service year",
  CalendarYear: "calendar year",
  NumberInLast12Months: "12 months",
};
export function oftenWords({ QuantityQualifier, TimePeriod = "None", Quantity = 0 }: Often): string {
  if (QuantityQualifier === "Years") return `Once in ${some(Quantity, "year")}`;
  if (QuantityQualifier === "Months") return `Once in ${some(Quantity, "month")}`;
  return `${Quantity} in ${TimePeriod === "NumberInLast12Months" ? "" : "a "}${yearNames[TimePeriod] ?? TimePeriod}`;
}

/** The segments that stand with a line and are understood. Of any other the line says that it has it. */
function notesOf({ more }: Line, message: Message): { notes: string[]; strange: string[] } {
  const notes: string[] = [];
  const strange: string[] = [];
  for (const one of more) {
    const [id = ""] = one;
    const rest = (from: number, to: number) =>
      one
        .slice(from, to + 1)
        .map((text) => text.trim())
        .filter(Boolean)
        .join(" ");
    if (id === "MSG") notes.push(at(one, 1));
    else if (id === "DTP") {
      const words = dayWords(at(one, 2), at(one, 3));
      if (words) notes.push(`${dateName(at(one, 1))}: ${words}`);
      else strange.push(`Date "${at(one, 3)}"`);
    } else if (id === "HSD") {
      const often = oftenOf(one);
      if (often) notes.push(oftenWords(often));
      else strange.push("how often (HSD)");
    } else if (id === "NM1") notes.push([at(one, 4), at(one, 3)].filter(Boolean).join(" "));
    else if (id === "N3" || id === "N4") notes.push(rest(1, 3));
    else if (id === "PER") notes.push([at(one, 2), at(one, 4), at(one, 6), at(one, 8)].filter(Boolean).join(" "));
    else if (id === "REF") notes.push([`Number ${at(one, 2)}`, at(one, 3)].filter(Boolean).join(" "));
    else if (id === "AAA") notes.push(refusalOf(one));
    else if (id === "III")
      strange.push(`where in the mouth or in which place (${partAt(one, 1, 1, message)} ${at(one, 2)})`);
    else if (id !== "LS" && id !== "LE") strange.push(id);
  }
  return { notes: notes.filter(Boolean), strange };
}

/** Out of the code lists, or what to say of a code that they don't have. */
function lookUp<T>(codes: Readonly<Record<string, T>>, code: string, name: string, unknown: string[]): T | undefined {
  if (code === "") return undefined;
  const found = Object.hasOwn(codes, code) ? codes[code] : undefined;
  if (!found) unknown.push(`${name} "${code}"`);
  return found;
}

const networks: Readonly<Record<string, string>> = {
  Y: "in network",
  N: "out of network",
  U: "unknown if in network",
  W: "in and out of network",
};

export function readingOf(line: Line, message: Message, { network, pays }: Options, lists: Lists): Reading {
  const { segment } = line;
  const get = (element: number) => at(segment, element);
  const unknown: string[] = [];
  const about = lookUp(informations, get(1), "What it is about", unknown);
  if (get(1) === "") unknown.push("What it is about is missing");
  const level = lookUp(levels, get(2), "Whom it is for", unknown);
  const service = lookUp(services, get(3), "Kind of work", unknown);
  const insurance = lookUp(insurances, get(4), "Kind of insurance", unknown);
  const period = lookUp(periods, get(6), "Period", unknown);
  const quantity = lookUp(quantities, get(9), "What is counted", unknown);
  const netText = lookUp(networks, get(12), "Network", unknown);
  const code = partAt(segment, 13, 2, message);
  const row = code ? lists.ProcedureCodes.find((one) => one.ProcCode === code) : undefined;
  const isNarrower = get(13).split(message.component).slice(2).some(Boolean);

  const money = numberOf(get(7));
  if (get(7) !== "" && money === null) unknown.push(`Amount "${get(7)}"`);
  const percent = percentOf(get(8));
  if (get(8) !== "" && percent === null) unknown.push(`Percentage "${get(8)}"`);
  const count = numberOf(get(10));
  if (get(10) !== "" && count === null) unknown.push(`Number "${get(10)}"`);
  const { notes, strange } = notesOf(line, message);
  // For which diagnosis: a plan knows none.
  if (get(14) !== "") unknown.push(`For which diagnosis "${get(14)}"`);
  unknown.push(...strange);

  // Only for co-insurance do the payers differ in whose percentage they send. Any other is always the patient's, as in the Windows app.
  const isOfPatient = pays === "patient" || about?.is !== "CoInsurance";
  const isGeneral = service?.is === "General";
  const subject = code
    ? [code, row?.AbbrDesc].filter(Boolean).join(" ")
    : service && !(get(3) === "30")
      ? service.text
      : "";
  const what = [about?.text ?? "Not read", subject, level?.text, netText].filter(Boolean).join(", ");
  const counted = [quantity?.text ?? (get(9) && `"${get(9)}"`), get(10)].filter(Boolean).join(": ");
  const value = [
    percent !== null && `${isOfPatient ? "Patient pays" : "Insurance pays"} ${percent}%`,
    money !== null && amount(money),
    counted,
    period?.text,
  ]
    .filter(Boolean)
    .join(", ");
  const said = [
    ...(insurance ? [insurance] : []),
    ...(get(5) ? [get(5)] : []),
    ...(get(11) === "Y" ? ["Authorization required"] : get(11) === "U" ? ["Unknown if authorization is required"] : []),
    ...notes,
  ];
  const reading = (group: Reading["group"], benefit: Benefit | null, why: string | null): Reading => ({
    line,
    group,
    what,
    value,
    notes: said,
    benefit,
    why,
  });
  if (unknown.length > 0) return reading("unread", null, `Not read: ${unknown.join(", ")}.`);
  const isCoverage = ["1", "2", "3", "4", "5", "6", "7", "8"].includes(get(1));
  if (isCoverage) return reading("coverage", null, null);
  const isLeft = ["24", "29", "33"].includes(get(6)) || get(9) === "99";
  if (isLeft) return reading("left", null, null);
  if (!about?.is) return reading("other", null, null);

  const no = (why: string) => reading("benefit", null, why);
  if (network === "in" ? ["N", "U"].includes(get(12)) : get(12) === "Y")
    return reading(
      "other",
      null,
      `It is ${netText}, and ${network === "in" ? "in" : "out of"} network is chosen above.`,
    );
  if (level && !level.is) return no("A plan has no benefit for these persons alone.");
  if (service && !service.is) return no("A plan has no category for this kind of work.");
  if (period && !period.is) return no("A plan has no benefit for this period.");
  if (quantity && !quantity.is) return no("A plan has nothing that is counted this way.");
  if (code && !row) return no("This code isn't in the practice's list of procedure codes.");
  if (isNarrower) return no("It is for a part of this code only, or for several codes.");
  if ((count === null) !== !quantity) return no("A number without what it counts, or the other way around.");
  if (count !== null && (!Number.isInteger(count) || count < 0 || count > 255))
    return no("The number is larger than a plan can have, or not whole.");
  if (percent !== null && !Number.isInteger(percent)) return no("A plan has whole percentages only.");
  if (percent !== null && !row && (!service || isGeneral)) return no("It doesn't say for which work.");
  if (money !== null && ["CoInsurance", "CoPayment"].includes(about.is))
    return no("Amounts like this are kept in a fee schedule.");

  const counts = line.more.filter((one) => one[0] === "HSD");
  const often = counts[0] && oftenOf(counts[0]);
  if (about.is === "Limitations") {
    if (counts.length > 1) return no("It says more than once how often.");
    if (!often && money === null) return no("A limit without an amount.");
    if (often && !row) return no("How often is kept for a code, and it names none.");
    if (often && money !== null) return no("An amount and how often in one line.");
    if (often && level?.is === "Family") return no("How often is kept for one person, not for the family.");
  } else if (counts.length > 0) return no("It says how often, and only a limit has that.");

  const category = service?.is;
  // For a code the code counts, and not the category that it is in.
  const CovCatNum = row || !category ? null : categoryNum(lists, category);
  if (CovCatNum === undefined) return no(`The practice has no insurance category for ${service?.text}.`);
  const benefit: Benefit = {
    BenefitType: about.is,
    CoverageLevel: percent !== null || often ? "None" : (level?.is ?? "None"),
    CovCatNum,
    CodeNum: row?.CodeNum ?? null,
    Percent: percent === null ? null : isOfPatient ? 100 - percent : percent,
    MonetaryAmt: money,
    TimePeriod: period?.is ?? "None",
    QuantityQualifier: quantity?.is ?? "None",
    Quantity: count ?? 0,
    ...often,
  };
  const fault = benefitFault(benefit, true);
  return fault ? no(fault) : reading("benefit", benefit, null);
}
