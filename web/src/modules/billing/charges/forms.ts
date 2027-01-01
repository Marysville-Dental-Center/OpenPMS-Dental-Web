// SPDX-License-Identifier: AGPL-3.0-or-later
// What is filled in for finance, billing and late charges: the practice's defaults, what is wrong, and what is sent.
import type { Schemas } from "../../../api/types";
import { type Day, shortDate } from "../../../ui/dates";
import { type Cents, dollars, showMoney } from "../../../ui/money";
import { fixFirst } from "../../../ui/wrong";
import type { Change } from "../statements/options";

type Pref = (name: string) => string;
const dayOf = (text: string): Day | null =>
  /^\d{4}-\d\d-\d\d/.test(text) && text >= "1880" ? text.slice(0, 10) : null;
const centsOf = (text: string): Cents | null => {
  const value = Number(text);
  return text.trim() === "" || !Number.isFinite(value) ? null : Math.round(value * 100);
};
const listOf = (text: string): number[] =>
  text
    .split(",")
    .map(Number)
    .filter((num) => num > 0);

/** The server has no way yet to say it before. So nobody is to believe that it was shown. */
export const notKnown = "How many accounts and how much is shown only after the run.";

// ---- Finance and billing charges ---------------------------------------------------------------------------------------------------

export type Kind = "Finance" | "Billing";
export interface FinanceForm {
  kind: Kind;
  date: Day | null;
  apr: string;
  atLeast: Cents | null;
  onlyIfOver: Cents | null;
  isCompound: boolean;
  /** For a billing charge. */
  amount: Cents | null;
  age: "Over30" | "Over60" | "Over90";
  billingTypes: ReadonlySet<number>;
  notBilledSince: Day | null;
  lessThan: Cents | null;
  excludeInactive: boolean;
  excludeBadAddresses: boolean;
  excludeInsPending: boolean;
  days: string;
  ignoreInPerson: boolean;
  excludeWithoutTil: boolean;
  /** Null: each patient's primary provider. */
  provider: number | null;
}

const lastRuns = {
  Finance: "FinanceChargeLastRun",
  Billing: "BillingChargeLastRun",
  Late: "LateChargeLastRunDate",
} as const;
export const lastRun = (pref: Pref, kind: keyof typeof lastRuns): Day | null => dayOf(pref(lastRuns[kind]));

export function firstFinance(pref: Pref, billingTypes: readonly number[], today: Day): FinanceForm {
  const kind: Kind = pref("BillingChargeOrFinanceIsDefault") === "Billing" ? "Billing" : "Finance";
  const excludeInsPending = pref("BillingExcludeInsPending") === "1";
  return {
    kind,
    date: today,
    apr: pref("FinanceChargeAPR"),
    atLeast: centsOf(pref("FinanceChargeAtLeast")),
    onlyIfOver: centsOf(pref("FinanceChargeOnlyIfOver")),
    isCompound: true,
    amount: centsOf(pref("BillingChargeAmount")),
    age: "Over90",
    billingTypes: new Set(billingTypes),
    notBilledSince: lastRun(pref, kind),
    lessThan: null,
    excludeInactive: false,
    excludeBadAddresses: false,
    excludeInsPending,
    days: excludeInsPending ? pref("BillingDaysExcludeInsPending") || "0" : "0",
    ignoreInPerson: false,
    excludeWithoutTil: false,
    provider: null,
  };
}

const inFuture = "Adjustments cannot be made for future dates.";
/** What keeps it from running. Null: nothing. */
export function financeFault(form: FinanceForm, today: Day, mayBeLater: boolean): string | null {
  const apr = Number(form.apr || 0);
  if (!form.date || (form.kind === "Finance" && !(apr >= 0 && apr <= 100))) return fixFirst;
  if (form.excludeInsPending && !/^\d{0,5}$/.test(form.days.trim())) return fixFirst;
  if (form.date > today && !mayBeLater) return inFuture;
  // Else every account gets a charge of 0.00.
  if (form.kind === "Billing" && form.amount === null) return "Please enter the amount of the billing charge.";
  return form.billingTypes.size === 0 ? "Please select at least one billing type first." : null;
}

const toDollars = (cents: Cents | null): number => (cents ?? 0) / 100;
export function financeBody(form: FinanceForm): Schemas["WorkflowFinanceChargeRequest"] {
  const isFinance = form.kind === "Finance";
  return {
    Kind: form.kind,
    ChargeDate: form.date ?? "",
    AgeOfAccount: form.age,
    BillingTypes: [...form.billingTypes],
    ...(isFinance
      ? {
          APR: Number(form.apr || 0),
          AtLeast: toDollars(form.atLeast),
          OnlyIfOver: toDollars(form.onlyIfOver),
          IsCompound: form.isCompound,
        }
      : { BillingChargeAmount: toDollars(form.amount) }),
    ExcludeInsPending: form.excludeInsPending,
    DaysInsPendingExclude: form.excludeInsPending ? Number(form.days || 0) : 0,
    ExcludeBadAddresses: form.excludeBadAddresses,
    ExcludeInactive: form.excludeInactive,
    ExcludeWithoutTruthInLending: form.excludeWithoutTil,
    ExcludeLessThan: toDollars(form.lessThan),
    IgnoreInPerson: form.ignoreInPerson,
    ExcludeNotBilledSince: form.notBilledSince,
    ProvNum: form.provider,
  };
}

const overText = { Over30: "30", Over60: "60", Over90: "90" } as const;
/** The last question: what is charged, and to whom. */
export function financeText(form: FinanceForm, typeOf: (num: number) => string, allTypes: number): string {
  const charge =
    form.kind === "Finance" ? `${Number(form.apr || 0)}% APR` : `${dollars(toDollars(form.amount))} for each account`;
  const types =
    form.billingTypes.size === allTypes ? "all billing types" : [...form.billingTypes].map(typeOf).join(", ");
  return `${charge}, dated ${shortDate(form.date)}, on balances over ${overText[form.age]} days, for ${types}. ${notKnown}`;
}

// ---- Late charges ------------------------------------------------------------------------------------------------------------------

export interface LateForm {
  date: Day | null;
  percent: string;
  min: Cents | null;
  max: Cents | null;
  /** Days ago. Either may be the earlier one. */
  from: string;
  to: string;
  billingTypes: ReadonlySet<number>;
  lessThan: Cents | null;
  excludeExisting: boolean;
  excludeWithoutTil: boolean;
  provider: number | null;
}
export const firstLate = (pref: Pref, known: ReadonlySet<number>, today: Day): LateForm => ({
  date: today,
  percent: pref("LateChargePercent"),
  min: centsOf(pref("LateChargeMin")),
  max: centsOf(pref("LateChargeMax")),
  from: pref("LateChargeDateRangeStart"),
  to: pref("LateChargeDateRangeEnd"),
  billingTypes: new Set(listOf(pref("LateChargeDefaultBillingTypes")).filter((num) => known.has(num))),
  lessThan: centsOf(pref("LateChargeExcludeBalancesLessThan")),
  excludeExisting: pref("LateChargeExcludeExistingLateCharges") === "1",
  excludeWithoutTil: pref("LateChargeExcludeAccountNoTil") === "1",
  provider: null,
});

const isWhole = (text: string): boolean => /^\d{0,9}$/.test(text.trim());
const settingsFault = ({ percent, from, to, lessThan }: LateForm): string | null =>
  [percent, from, to].every(isWhole) && (lessThan === null || lessThan >= 1) ? null : fixFirst;
export function lateFault(form: LateForm, today: Day, mayBeLater: boolean): string | null {
  const { date, min, max, from, to, billingTypes, lessThan } = form;
  const wrong = settingsFault(form);
  if (wrong) return wrong;
  if (!date || min === null || max === null || lessThan === null || !from.trim() || !to.trim() || !billingTypes.size)
    return "All fields other than the percentage must be filled out and at least one Billing Type must be selected.";
  if (date > today && !mayBeLater) return `${inFuture} Late charges were not made.`;
  if (max <= 0) return "The maximum charge is less than or equal to zero. Late charges were not made.";
  return max < min ? "The maximum charge must be greater than or equal to the minimum charge." : null;
}
export const lateBody = (form: LateForm): Schemas["WorkflowLateChargeRequest"] => ({
  ChargeDate: form.date ?? "",
  DaysFrom: Number(form.from || 0),
  DaysTo: Number(form.to || 0),
  BillingTypes: [...form.billingTypes],
  Percent: Number(form.percent || 0),
  MinCharge: toDollars(form.min),
  MaxCharge: toDollars(form.max),
  ExcludeLessThan: toDollars(form.lessThan),
  ExcludeWithoutTruthInLending: form.excludeWithoutTil,
  ExcludeExistingLateCharges: form.excludeExisting,
  ProvNum: form.provider,
});
export function lateText(form: LateForm, typeOf: (num: number) => string): string {
  const [first, second] = [Number(form.from), Number(form.to)].toSorted((one, other) => one - other);
  const percent = Number(form.percent || 0);
  const charge =
    percent === 0
      ? `${dollars(toDollars(form.min))} each`
      : `${percent}% of what is due, ${dollars(toDollars(form.min))} to ${dollars(toDollars(form.max))} each`;
  const types = [...form.billingTypes].map(typeOf).join(", ");
  return `${charge}, dated ${shortDate(form.date)}, for statements sent ${first} to ${second} days ago that are not paid, for ${types}. ${notKnown}`;
}

interface PrefRow {
  PrefName?: string;
  ValueString?: string;
}
/** Save As Default. A field that is empty stays empty: that is not 0. */
export function lateDefaults(form: LateForm, rows: readonly PrefRow[]): { fault: string } | { items: Change[] } {
  const fault = settingsFault(form);
  if (fault) return { fault };
  const money = (cents: Cents | null) => (cents === null ? "" : (cents / 100).toFixed(2));
  const values: [string, string][] = [
    ["LateChargeDefaultBillingTypes", [...form.billingTypes].join()],
    ["LateChargeExcludeAccountNoTil", form.excludeWithoutTil ? "1" : "0"],
    ["LateChargeExcludeExistingLateCharges", form.excludeExisting ? "1" : "0"],
    ["LateChargeExcludeBalancesLessThan", money(form.lessThan)],
    ["LateChargePercent", form.percent.trim()],
    ["LateChargeMin", money(form.min)],
    ["LateChargeMax", money(form.max)],
    ["LateChargeDateRangeEnd", form.to.trim()],
    ["LateChargeDateRangeStart", form.from.trim()],
  ];
  return {
    items: values.flatMap(([PrefName, ValueString]) => {
      const old = rows.find((one) => one.PrefName === PrefName)?.ValueString;
      const isNumber = /Less|Min|Max/.test(PrefName) && Boolean(old) && Boolean(ValueString);
      const isSame = isNumber ? Number(old) === Number(ValueString) : old === ValueString;
      return isSame ? [] : [{ PrefName, ValueString, ValueOld: old ?? null }];
    }),
  };
}

// ---- The amount of many repeating charges ------------------------------------------------------------------------------------------

export interface ManyForm {
  code: string;
  old: Cents | null;
  next: Cents | null;
  which: "Enabled" | "Disabled" | "Both";
  startFrom: Day | null;
  head: number | null;
}
export const firstMany: ManyForm = { code: "", old: null, next: null, which: "Enabled", startFrom: null, head: null };
export function manyFault(form: ManyForm, isCode: (code: string) => boolean): string | null {
  if (!isCode(form.code.trim())) return "Please enter a valid Procedure Code.";
  if (form.old === null || form.next === null) return "Please enter both Charge Amounts.";
  if (form.old < 0 || form.next < 0) return "Please enter a Charge Amount greater than zero.";
  return form.old === form.next ? "Current Charge Amount and New Charge Amount cannot be the same." : null;
}
export const manyBody = (form: ManyForm, PreviewOnly: boolean) => ({
  ProcCode: form.code.trim(),
  ChargeAmt: toDollars(form.old),
  NewChargeAmt: toDollars(form.next),
  SuperFamilyHead: form.head,
  DateStartFrom: form.startFrom,
  Which: form.which,
  PreviewOnly,
});
/** What was chosen and whose amounts were changed, line by line, as the window writes it. */
export function manyFile(
  form: ManyForm,
  changed: readonly { PatNum: number; IsEnabled: boolean; name: string }[],
): string {
  const on = changed.filter(({ IsEnabled }) => IsEnabled).length;
  return [
    "Search Criteria:",
    `ProcCode:\t\t${form.code.trim()}`,
    `Current Charge Amount:\t${showMoney(form.old)}`,
    `New Charge Amount:\t${showMoney(form.next)}`,
    `Super Family PatNum:\t${form.head ?? "All"}`,
    `Start Date:\t\t${shortDate(form.startFrom) || "All"}`,
    `Is Enabled:\t\t${form.which}`,
    `Number of Repeat Charges updated: ${changed.length}`,
    "",
    ...changed.map(
      (one) => `PatNum: ${one.PatNum}, Is Enabled: ${one.IsEnabled ? "True" : "False"},\tPatient: ${one.name}`,
    ),
    "",
    `Total Enabled Updated: ${on}\tTotal Disabled Updated: ${changed.length - on}`,
    "",
  ].join("\r\n");
}
export const manyQuestion = (form: ManyForm, found: number): string =>
  `Repeating charges that will be changed: ${found}. Their amount of ${dollars(toDollars(form.old))} becomes ${dollars(toDollars(form.next))}. This cannot be undone.`;
