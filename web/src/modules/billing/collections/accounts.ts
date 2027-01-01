// SPDX-License-Identifier: AGPL-3.0-or-later
// Accounts receivable and the collection agency: which accounts are unsent, sent or excluded, the filters of each list, and its columns.
import type { Schemas } from "../../../api/types";
import { addDays, type Day, parts } from "../../../ui/dates";
import { type Cents, toCents } from "../../../ui/money";
import type { Change } from "../statements/options";

export type Account = Schemas["ReceivableAccount"];
export type Tab = "unsent" | "sent" | "excluded";

// ---- Billing types ----------------------------------------------------------------------------------------------------------------

interface BillingType {
  num: number;
  name: string;
  value: string;
}
export interface BillingTypes {
  /** Accounts at the agency have this one. The practice marks it with C. */
  collection: number | null;
  /** Accounts that are never to be sent. CE. */
  excluded: number | null;
  others: readonly BillingType[];
}
export function billingTypesOf(all: readonly BillingType[]): BillingTypes {
  const of = (wanted: string) => all.find(({ value }) => value.toLowerCase() === wanted)?.num ?? null;
  return {
    collection: of("c"),
    excluded: of("ce"),
    others: all.filter(({ value }) => !["c", "ce"].includes(value.toLowerCase())),
  };
}

export const tabOf = ({ BillingType }: Account, { collection, excluded }: BillingTypes): Tab =>
  BillingType !== null && BillingType === collection
    ? "sent"
    : BillingType !== null && BillingType === excluded
      ? "excluded"
      : "unsent";

// ---- Filters ----------------------------------------------------------------------------------------------------------------------

export type Age = "" | "30" | "60" | "90";
export const ages: readonly { value: Age; text: string }[] = [
  { value: "", text: "Any Balance" },
  { value: "30", text: "Over 30 Days" },
  { value: "60", text: "Over 60 Days" },
  { value: "90", text: "Over 90 Days" },
];
export type Exclude = "insPending" | "unsentProcs" | "badAddress";
export const excludes: readonly { value: Exclude; text: string }[] = [
  { value: "insPending", text: "Insurance pending" },
  { value: "unsentProcs", text: "Unsent procedures" },
  { value: "badAddress", text: "Bad addresses (missing data)" },
];

export interface Filter {
  age: Age;
  minBal: Cents;
  /** Days since the last payment. 0: whenever it was. */
  days: number;
  /** Empty: all. So with the next two. */
  provs: ReadonlySet<number>;
  billingTypes: ReadonlySet<number>;
  transTypes: ReadonlySet<string>;
  excludes: ReadonlySet<Exclude>;
}
export type Filters = Readonly<Record<Tab, Filter>>;

type Pref = (name: string) => string;
const keys: Readonly<Record<Tab, { start: string; excludes?: Readonly<Record<Exclude, string>> }>> = {
  unsent: {
    start: "ArManagerUnsent",
    excludes: {
      insPending: "ArManagerExcludeInsPending",
      unsentProcs: "ArManagerExcludeIfUnsentProcs",
      badAddress: "ArManagerExcludeBadAddresses",
    },
  },
  sent: { start: "ArManagerSent" },
  excluded: {
    start: "ArManagerExcluded",
    excludes: {
      insPending: "ArManagerExcludedExcludeInsPending",
      unsentProcs: "ArManagerExcludedExcludeIfUnsentProcs",
      badAddress: "ArManagerExcludedExcludeBadAddresses",
    },
  },
};
const number = (text: string): number => Number(text) || 0;
const listOf = (text: string): string[] =>
  text
    .split(",")
    .map((one) => one.trim())
    .filter(Boolean);

export function filtersFrom(pref: Pref, knownTypes: ReadonlySet<number>): Filters {
  const of = (tab: Tab): Filter => {
    const { start, excludes: names } = keys[tab];
    const age = pref(`${start}AgeOfAccount`);
    return {
      age: age === "30" || age === "60" || age === "90" ? age : "",
      minBal: Math.round(number(pref(`${start}MinBal`)) * 100),
      days: number(pref(`${start}DaysSinceLastPay`)),
      provs: new Set(),
      billingTypes: new Set(
        tab === "unsent"
          ? listOf(pref("ArManagerBillingTypes"))
              .map(Number)
              .filter((num) => knownTypes.has(num))
          : [],
      ),
      transTypes: new Set(
        tab === "sent" ? listOf(pref("ArManagerLastTransTypes")).filter((one) => sentTypes.includes(one)) : [],
      ),
      excludes: new Set(excludes.map(({ value }) => value).filter((one) => names && pref(names[one]) === "1")),
    };
  };
  return { unsent: of("unsent"), sent: of("sent"), excluded: of("excluded") };
}

/** Save As Default keeps the filters of all three lists, not the providers. */
export function defaultsToSave(
  filters: Filters,
  rows: readonly { PrefName?: string; ValueString?: string }[],
): Change[] {
  const values: [string, string][] = (["unsent", "sent", "excluded"] as const).flatMap((tab) => {
    const { start, excludes: names } = keys[tab];
    const filter = filters[tab];
    return [
      [`${start}AgeOfAccount`, filter.age],
      [`${start}MinBal`, String(filter.minBal / 100)],
      [`${start}DaysSinceLastPay`, String(filter.days)],
      ...(names ? excludes.map(({ value }) => [names[value], filter.excludes.has(value) ? "1" : "0"]) : []),
    ] as [string, string][];
  });
  values.push(["ArManagerBillingTypes", [...filters.unsent.billingTypes].join()]);
  values.push(["ArManagerLastTransTypes", [...filters.sent.transTypes].join()]);
  return values.flatMap(([PrefName, ValueString]) => {
    const old = rows.find((one) => one.PrefName === PrefName)?.ValueString;
    const isNumber = PrefName.endsWith("MinBal") || PrefName.endsWith("LastPay");
    const isSame = old !== undefined && (isNumber ? number(old) === number(ValueString) : old === ValueString);
    return isSame ? [] : [{ PrefName, ValueString, ValueOld: old ?? null }];
  });
}

/** What the family owes itself. */
export const dueOf = ({ BalTotal, InsEst }: Account): Cents => toCents(BalTotal) - toCents(InsEst);

export function isShown(account: Account, filter: Filter, tab: Tab, today: Day): boolean {
  const { BalOver90, Bal_61_90, Bal_31_60, DateLastPay, PriProv, BillingType, LastTransType } = account;
  const before = addDays(today, -filter.days);
  const owes = {
    "": true,
    "30": Bal_31_60 > 0 || Bal_61_90 > 0 || BalOver90 > 0,
    "60": Bal_61_90 > 0 || BalOver90 > 0,
    "90": BalOver90 > 0,
  };
  return (
    dueOf(account) >= filter.minBal &&
    (filter.days <= 0 || !DateLastPay || DateLastPay < before) &&
    (filter.provs.size === 0 || filter.provs.has(PriProv ?? 0)) &&
    (tab !== "unsent" || filter.billingTypes.size === 0 || filter.billingTypes.has(BillingType ?? 0)) &&
    (tab !== "sent" || filter.transTypes.size === 0 || !LastTransType || filter.transTypes.has(LastTransType)) &&
    (!filter.excludes.has("insPending") || !account.HasInsPending) &&
    (!filter.excludes.has("unsentProcs") || !account.HasUnsentProcs) &&
    (!filter.excludes.has("badAddress") || account.HasAddress) &&
    owes[filter.age]
  );
}

// ---- Words ------------------------------------------------------------------------------------------------------------------------

/** What a message to the agency says, by its name in the API. */
const transTypes: Readonly<Record<string, string>> = {
  None: "None",
  CN: "Cancel",
  CR: "Credit Adjustment",
  DB: "Debit Adjustment",
  PF: "Paid in Full",
  PL: "Placement",
  PP: "Partial Payment",
  PT: "Paid in Full, Thank You",
  RI: "Reinstate",
  SS: "Suspend",
  Agg: "Aggregate",
  Excluded: "Excluded",
};
export const allTransTypes: readonly string[] = Object.keys(transTypes);
export const transText = (type: string | null): string => (type ? (transTypes[type] ?? type) : "");
/** The last message of an account that is with the agency. The others take it away from there. */
export const sentTypes: readonly string[] = allTransTypes.filter(
  (one) => !["PF", "PT", "SS", "CN", "Agg"].includes(one),
);

export type Service = "Accelerator" | "ProfitRecovery" | "ProfessionalCollections";
export const services: readonly { value: Service; text: string }[] = [
  { value: "Accelerator", text: "Accelerator" },
  { value: "ProfitRecovery", text: "Profit Recovery" },
  { value: "ProfessionalCollections", text: "Professional Collections" },
];
export const serviceText = (service: string | null): string =>
  services.find(({ value }) => value === service)?.text ?? service ?? "";

/** What the agency needs and the account lacks. */
export const lacks = ({ IsAdult, HasAddress }: Account): string =>
  [!IsAdult && "Birthdate", !HasAddress && "Address"].filter(Boolean).join(" and ");

/** Days from one to the other. */
export function daysBetween(from: Day, to: Day): number {
  const at = (day: Day) => {
    const { year, month, day: number } = parts(day);
    return Date.UTC(year, month - 1, number) / 86_400_000;
  };
  return at(to) - at(from);
}

// ---- Columns ----------------------------------------------------------------------------------------------------------------------

interface Field {
  InternalName?: string;
  Description?: string;
  ItemOrder?: number;
  Category?: string;
}
const categories: Readonly<Record<Tab, string>> = {
  unsent: "ArManagerUnsentGrid",
  sent: "ArManagerSentGrid",
  excluded: "ArManagerExcludedGrid",
};
const usual = ["Guarantor", "Clinic", "Prov"];
const sums = ["0-30 Days", "31-60 Days", "61-90 Days", "> 90 Days", "Total", "-Ins Est", "=Patient"];
const defaults: Readonly<Record<Tab, readonly string[]>> = {
  unsent: [...usual, "Billing Type", ...sums, "PayPlan Due", "Last Paid", "DateTime Suspended"],
  excluded: [...usual, "Billing Type", ...sums, "PayPlan Due", "Last Paid", "DateTime Suspended"],
  sent: [...usual, ...sums, "PayPlan Due", "Last Paid", "Service Type", "Last Transaction"],
};
/** The columns that the practice has chosen in Display Fields, each with its head. */
export function fieldsOf(tab: Tab, rows: readonly Field[]): { name: string; head: string }[] {
  const own = rows
    .filter(({ Category }) => Category === categories[tab])
    .toSorted((one, other) => (one.ItemOrder ?? 0) - (other.ItemOrder ?? 0));
  if (own.length === 0) return defaults[tab].map((name) => ({ name, head: name }));
  return own.map(({ InternalName = "", Description }) => ({
    // The same column by its name of old.
    name: InternalName === "Demand Type" ? "Service Type" : InternalName,
    head: Description?.trim() || InternalName,
  }));
}
