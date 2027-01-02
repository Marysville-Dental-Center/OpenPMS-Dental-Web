// SPDX-License-Identifier: AGPL-3.0-or-later
// Saved cards: what is known of each, its recurring charge, and who has to be asked before it changes. Of a card's number the page has the last
// four digits and no more: there is no field for a whole one, and none is ever sent.
import type { Operations, Schemas } from "../../../api/types";
import { addDays, addMonths, type Day } from "../../../ui/dates";
import type { Cents } from "../../../ui/money";
import type { Lists } from "../lists";
import { cents } from "../words";

export type SavedCard = Schemas["SavedCard"];
type Source = Schemas["CreditCardSource"];
type Frequency = NonNullable<Schemas["SavedCardFields"]["ChargeFrequency"]>;
export type Which = NonNullable<Frequency["WeekDay"]>["Frequency"];
export type WeekDay = NonNullable<Frequency["WeekDay"]>["Day"];

// ---- What a card is ------------------------------------------------------------------------------------------------------------------------

/** Cards of the patient portal's own pages aren't the practice's to manage, but for those of Global Payments V1. */
const ofPortal: ReadonlySet<Source> = new Set<Source>([
  "XWeb",
  "XWebPortalLogin",
  "PayConnectPortal",
  "PayConnectPortalLogin",
  "CareCredit",
  "EdgeExpressPaymentPortal",
  "EdgeExpressPaymentPortalGuest",
  "PayConnectPaymentPortal",
  "PayConnectPaymentPortalGuest",
  "PaySimplePaymentPortal",
  "PaySimplePaymentPortalGuest",
  "PaySimplePaymentPortalACH",
  "XWebPaymentPortal",
  "XWebPaymentPortalGuest",
  "MeetInTheCloudPaymentPortal",
  "MeetInTheCloudPaymentPortalGuest",
]);
export const shownCards = (cards: readonly SavedCard[]): readonly SavedCard[] =>
  cards.filter(({ CCSource }) => !ofPortal.has(CCSource));

export const isBank = ({ CCSource }: Pick<SavedCard, "CCSource">): boolean =>
  CCSource === "PaySimpleACH" || CCSource === "PaySimplePaymentPortalACH";
/** The last four digits, whatever stands before them. */
export const lastFour = (masked: string | undefined): string => (masked ?? "").replace(/\D/g, "").slice(-4);
export const cardText = ({ CCNumberMasked }: Pick<SavedCard, "CCNumberMasked">): string =>
  `•••• ${lastFour(CCNumberMasked)}`;
/** 08/28 */
export const expiryText = (day: Day | null | undefined): string =>
  day && day >= "1880" ? `${day.slice(5, 7)}/${day.slice(2, 4)}` : "";

const companies = {
  XCharge: "X-Charge",
  GlobalPaymentsV1: "Global Payments V1",
  GlobalPaymentsV2: "Global Payments V2",
  XWeb: "X-Web",
  PayConnect: "PayConnect",
  PaySimple: "PaySimple",
} as const;
type Company = keyof typeof companies;
/** Who holds the card: "PayConnect, X-Charge". */
export const companiesOf = ({ TokensFor = [] }: Pick<SavedCard, "TokensFor">): string =>
  TokensFor.map((one) => companies[one]).join(", ");

const hasProgram = (lists: Lists, name: string) => lists.find("Programs", "ProgName", name)?.Enabled === true;
/** With a card company in use a card can have a recurring charge. */
export const hasProcessor = (lists: Lists): boolean =>
  ["EdgeExpress", "Xcharge", "PayConnect", "PaySimple", "MeetInTheCloud"].some((name) => hasProgram(lists, name));

// ---- Its recurring charge ------------------------------------------------------------------------------------------------------------------

export const isRecurring = (card: SavedCard): boolean =>
  card.IsRecurring ?? Boolean(card.DateStart && card.ChargeAmt && card.ChargeFrequency);

const ordinal = (number: number): string => {
  const tens = number % 100;
  const ending = tens > 10 && tens < 14 ? "th" : (["th", "st", "nd", "rd"][number % 10] ?? "th");
  return `${number}${ending}`;
};
export const whichNames: Readonly<Record<Which, string>> = {
  Every: "Every",
  EveryOther: "Every other",
  First: "First",
  Second: "Second",
  Third: "Third",
  Fourth: "Fourth",
  Fifth: "Fifth",
};
export const weekDays: readonly WeekDay[] = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
/** "1st and 15th of each month", "Every other Monday", "First Monday of the month" */
export function frequencyText(frequency: Frequency | null | undefined): string {
  const { DaysOfMonth: days = [], WeekDay: week } = frequency ?? {};
  if (week) {
    const isEach = week.Frequency === "Every" || week.Frequency === "EveryOther";
    return `${whichNames[week.Frequency]} ${week.Day}${isEach ? "" : " of the month"}`;
  }
  const all = days.map(ordinal);
  const last = all.pop();
  if (!last) return "";
  return `${all.length > 0 ? `${all.join(", ")} and ` : ""}${last} of each month`;
}

const monthAfter = (day: Day, months: number): { year: number; month: number } => {
  const at = Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1 + months;
  return { year: Math.floor(at / 12), month: (at % 12) + 1 };
};
const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const dayOf = (year: number, month: number, day: number): Day =>
  `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
const weekDayOf = (day: Day) => new Date(`${day}T00:00:00Z`).getUTCDay();

/**
 * The first day that the frequency names, from the start on or from today, whichever is later, and not after the stop. In a month without a
 * fifth one it is the last day, as the charges are run.
 */
export function nextCharge(
  frequency: Frequency | null | undefined,
  start: Day | null | undefined,
  stop: Day | null | undefined,
  today: Day,
): Day | null {
  if (!frequency || !start || (stop && start > stop)) return null;
  const from = start > today ? start : today;
  const inTime = (day: Day | undefined) => (day && (!stop || day <= stop) ? day : null);
  const { DaysOfMonth: days = [], WeekDay: week } = frequency;
  const at = week ? weekDays.indexOf(week.Day) : 0;
  const onWeekDay = (day: Day) => addDays(day, (at - weekDayOf(day) + 7) % 7);
  if (week?.Frequency === "Every") return inTime(onWeekDay(from));
  if (week?.Frequency === "EveryOther") {
    const first = Date.parse(onWeekDay(start));
    const weeks = Math.max(0, Math.ceil((Date.parse(from) - first) / (14 * 86_400_000)));
    return inTime(addDays(onWeekDay(start), 14 * weeks));
  }
  const nth = week ? ["First", "Second", "Third", "Fourth", "Fifth"].indexOf(week.Frequency) : 0;
  for (const months of [0, 1]) {
    const { year, month } = monthAfter(from, months);
    const end = dayOf(year, month, daysIn(year, month));
    const named = week
      ? [addDays(onWeekDay(dayOf(year, month, 1)), 7 * nth)]
      : days.toSorted((one, other) => one - other).map((day) => dayOf(year, month, Math.min(day, daysIn(year, month))));
    const found = named.map((day) => (day.slice(0, 7) === end.slice(0, 7) ? day : end)).find((day) => day >= from);
    if (found) return inTime(found);
  }
  return null;
}

/**
 * The days of late on which the card was to be charged, the newest first: what a payment can be for. By a day of the month or a first Monday
 * it is this month or the last one; of several days each has its last two; by the week those of two months.
 */
export function chargeDays(
  { ChargeFrequency: frequency, DateStart: start }: Pick<SavedCard, "ChargeFrequency" | "DateStart">,
  today: Day,
): readonly Day[] {
  if (!frequency || !start) return [];
  const { DaysOfMonth: days = [], WeekDay: week } = frequency;
  const found: Day[] = [];
  const at = week ? weekDays.indexOf(week.Day) : 0;
  if (week && (week.Frequency === "Every" || week.Frequency === "EveryOther")) {
    const step = week.Frequency === "Every" ? 7 : 14;
    const back = at - weekDayOf(today);
    const last = addDays(today, back > 0 ? back - step : back);
    for (let day = last; day >= addMonths(last, -2); day = addDays(day, -step)) found.push(day);
  } else {
    for (const months of [0, -1, -2]) {
      const { year, month } = monthAfter(today, months);
      const end = daysIn(year, month);
      if (week) {
        const first = dayOf(year, month, 1);
        const nth = ["First", "Second", "Third", "Fourth", "Fifth"].indexOf(week.Frequency);
        const named = addDays(first, ((at - weekDayOf(first) + 7) % 7) + 7 * nth);
        if (months > -2) found.push(named.slice(0, 7) === first.slice(0, 7) ? named : dayOf(year, month, end));
      } else
        for (const day of days) {
          const isLater = days.length > 1 && day > Number(today.slice(8, 10));
          if (months > (isLater ? -3 : -2)) found.push(dayOf(year, month, Math.min(day, end)));
        }
    }
  }
  return found.filter((day) => day <= today && day >= start).toSorted((one, other) => (one < other ? 1 : -1));
}

// ---- Editing -------------------------------------------------------------------------------------------------------------------------------

export interface CardFields {
  four: string;
  /** As it is typed: 0828 */
  expires: string;
  Address: string;
  Zip: string;
  Note: string;
  PaymentType: number | null;
  /** 0: none. */
  amount: Cents;
  DateStart: Day | null;
  DateStop: Day | null;
  PayPlanNum: number | null;
  isByWeekDay: boolean;
  days: readonly number[];
  which: Which;
  weekDay: WeekDay;
  Procedures: readonly string[];
  ExcludeProcSync: boolean;
  CanChargeWhenNoBal: boolean;
  IsRecurringActive: boolean;
}

const noCharge: Partial<SavedCard> = {
  PayPlanNum: null,
  ChargeAmt: 0,
  DateStart: null,
  DateStop: null,
  ChargeFrequency: null,
};
/** For a second recurring charge on a card: the same card once more, without the charge that it has. */
export const withoutCharge = (card: SavedCard): SavedCard => ({ ...card, ...noCharge });

export function cardFields(card: Partial<SavedCard>): CardFields {
  const { DaysOfMonth: days = [], WeekDay: week } = card.ChargeFrequency ?? {};
  return {
    four: lastFour(card.CCNumberMasked),
    expires: expiryText(card.CCExpiration).replace("/", ""),
    Address: card.Address ?? "",
    Zip: card.Zip ?? "",
    Note: card.Note ?? "",
    PaymentType: card.PaymentType || null,
    amount: cents(card.ChargeAmt),
    DateStart: card.DateStart ?? null,
    DateStop: card.DateStop ?? null,
    PayPlanNum: card.PayPlanNum || null,
    isByWeekDay: week !== undefined,
    days,
    which: week?.Frequency ?? "Every",
    weekDay: week?.Day ?? "Monday",
    Procedures: card.Procedures ?? [],
    ExcludeProcSync: card.ExcludeProcSync ?? false,
    CanChargeWhenNoBal: card.CanChargeWhenNoBal ?? false,
    IsRecurringActive: card.IsRecurringActive ?? true,
  };
}

/** The first day of the month that is typed: 0828, 08/28, 08-28 or 08 28. */
export function readExpiry(text: string): Day | null {
  const [, month = "", year = ""] = /^(\d\d)[/\- ]?(\d\d)$/.exec(text.trim()) ?? [];
  return Number(month) >= 1 && Number(month) <= 12 ? `20${year}-${month}-01` : null;
}
export const frequencyOf = ({ isByWeekDay, days, which, weekDay }: CardFields): Frequency =>
  isByWeekDay ? { WeekDay: { Frequency: which, Day: weekDay } } : { DaysOfMonth: [...days] };
const hasCharge = ({ amount, DateStart, DateStop }: CardFields) => amount !== 0 || Boolean(DateStart || DateStop);

/** In the words of the Windows app, by the field that they are about. */
export function cardFaults(
  mine: CardFields,
  before: CardFields,
  { today, isBank: ofBank, canRecur }: { today: Day; isBank: boolean; canRecur: boolean },
): { [Field in keyof CardFields]?: string | null } {
  const faults: { [Field in keyof CardFields]?: string | null } = {};
  if (!/^\d{4}$/.test(mine.four)) faults.four = "Enter the last four digits.";
  if (!readExpiry(mine.expires) && !(ofBank && mine.expires === "")) faults.expires = "Expiration format invalid.";
  if (!canRecur) return faults;
  const needsAmount = mine.PayPlanNum !== null || mine.DateStart !== null;
  if ((needsAmount && mine.amount === 0) || mine.amount < 0)
    faults.amount = "You need a positive charge amount for recurring charges.";
  if (mine.amount !== 0 && !mine.DateStart) faults.DateStart = "You need a start date for recurring charges.";
  if (hasCharge(mine) && !mine.isByWeekDay && mine.days.length === 0)
    faults.days = "You must select at least one date for recurring charges when Fixed day(s) of month is checked.";
  const isSame =
    mine.DateStart === before.DateStart && JSON.stringify(frequencyOf(mine)) === JSON.stringify(frequencyOf(before));
  const hadCharge = before.DateStart !== null && (before.isByWeekDay || before.days.length > 0);
  if (!isSame && hadCharge && mine.DateStart && mine.DateStart < today)
    faults.DateStart = "Start date is invalid. Must be today or later.";
  return faults;
}

/** Only what is different: a change that the recurring charges made meanwhile stays. */
export function cardBody(mine: CardFields, before: CardFields, canRecur: boolean): Schemas["SavedCardUpdate"] {
  const isNew = <Name extends keyof CardFields>(name: Name) =>
    JSON.stringify(mine[name]) !== JSON.stringify(before[name]);
  const same = <Name extends keyof CardFields & keyof Schemas["SavedCardUpdate"]>(...names: Name[]) =>
    Object.fromEntries(names.filter(isNew).map((name) => [name, mine[name]]));
  const day = readExpiry(mine.expires);
  const frequency = frequencyOf(mine);
  const hasFrequency = mine.DateStart !== null || before.isByWeekDay || before.days.length > 0;
  const isFrequencyNew =
    hasFrequency &&
    (JSON.stringify(frequency) !== JSON.stringify(frequencyOf(before)) ||
      (before.DateStart === null && !before.isByWeekDay && before.days.length === 0));
  return {
    ...(isNew("four") && { CCNumberMasked: `XXXXXXXXXXXX${mine.four}` }),
    ...(day !== readExpiry(before.expires) && { CCExpiration: day }),
    ...same("Address", "Zip", "PaymentType", "CanChargeWhenNoBal", "ExcludeProcSync", "IsRecurringActive"),
    ...(canRecur && {
      ...same("DateStart", "DateStop", "Note", "PayPlanNum"),
      ...(isNew("amount") && { ChargeAmt: mine.amount / 100 }),
      ...(isNew("Procedures") && { Procedures: [...mine.Procedures] }),
      ...(isFrequencyNew && { ChargeFrequency: frequency }),
    }),
  };
}

/** Everything of a new card. */
export function newCardBody(
  PatNum: number,
  mine: CardFields,
  {
    copyOf,
    ClinicNum,
    canRecur,
  }: { copyOf?: Pick<SavedCard, "CreditCardNum" | "CardHolderName"> | undefined; ClinicNum: number; canRecur: boolean },
): Operations["createCreditCard"]["Body"] {
  const all = cardBody(
    mine,
    { ...cardFields({}), four: "none", expires: "", IsRecurringActive: !mine.IsRecurringActive },
    canRecur,
  );
  const { Address, Zip, PaymentType, CanChargeWhenNoBal, ExcludeProcSync, Note, Procedures } = mine;
  return {
    PatNum,
    ...all,
    ClinicNum,
    // Of a card that is used again the server keeps whatever isn't named. So each of these is said, also where it is empty now: a procedure that was taken
    // off here would be paid by both cards.
    ...(copyOf && {
      Address,
      Zip,
      PaymentType,
      CanChargeWhenNoBal,
      ExcludeProcSync,
      ...(canRecur && { Note, Procedures: [...Procedures] }),
    }),
    // The same card once more, so its holder too.
    ...(copyOf?.CardHolderName && { CardHolderName: copyOf.CardHolderName }),
    ...(copyOf?.CreditCardNum && { CopyOfCreditCardNum: copyOf.CreditCardNum }),
  };
}

/** The patient's other active card that pays this procedure: with both it is charged twice. Of all cards, also those that aren't shown. */
export const otherCardFor = (
  code: string,
  CreditCardNum: number,
  cards: readonly SavedCard[],
  today: Day,
): SavedCard | undefined =>
  cards.find(
    (one) =>
      one.CreditCardNum !== CreditCardNum &&
      Boolean(one.DateStart && one.DateStart <= today) &&
      (!one.DateStop || one.DateStop >= today) &&
      Boolean(one.Procedures?.includes(code)),
  );

/**
 * Which fields of a stored card stay as the card company has them: with another expiration or zip its token would be worth nothing, and the
 * card couldn't be charged any more.
 */
export const fixedFields = (lists: Lists): { expires: boolean; Zip: boolean } => {
  const isPaySimple = hasProgram(lists, "PaySimple");
  return { expires: isPaySimple || hasProgram(lists, "PayConnect"), Zip: isPaySimple };
};
export const showsAccountType = (lists: Lists): boolean => hasProgram(lists, "PaySimple");

// ---- Who is asked before ---------------------------------------------------------------------------------------------------------------------

const ofPaySimple: ReadonlySet<Source> = new Set<Source>(["PaySimple", "PaySimpleACH", "PaySimplePaymentPortalACH"]);
const ofWeb: ReadonlySet<Source> = new Set<Source>([
  "XWeb",
  "XWebPortalLogin",
  "XWebPaymentPortal",
  "XWebPaymentPortalGuest",
  "EdgeExpressRCM",
  "EdgeExpressCNP",
  "EdgeExpressPaymentPortal",
  "EdgeExpressPaymentPortalGuest",
]);
export type Asked = "nobody" | "processor" | "workstation";

/**
 * Before a card is deleted, or gets another expiration, its card company is told: by the server (`processor`), or for X-Charge by the program
 * on a computer that has it (`workstation`), which a page can't start.
 */
export function whoIsAsked(card: SavedCard, lists: Lists, what: "delete" | "expiration"): Asked {
  if (what === "delete" && card.IsTokenShared) return "nobody";
  const hasGlobalV1 = hasProgram(lists, "EdgeExpress");
  const hasXCharge = hasProgram(lists, "Xcharge");
  if (card.TokensFor?.includes("XCharge") && (hasXCharge || (what === "delete" && hasGlobalV1))) return "workstation";
  if (ofWeb.has(card.CCSource) && (hasGlobalV1 || hasXCharge)) return "processor";
  return what === "delete" && ofPaySimple.has(card.CCSource) ? "processor" : "nobody";
}
export const features = { delete: "RemovedAtProcessor", expiration: "ChangedAtProcessor" } as const;

const notRemoved: readonly Company[] = ["PayConnect", "GlobalPaymentsV2"];
/** These two are told nothing when a card is deleted. */
export const staysAt = (card: SavedCard): string =>
  (card.TokensFor ?? [])
    .filter((one) => notRemoved.includes(one))
    .map((one) => companies[one])
    .join(" and ");
