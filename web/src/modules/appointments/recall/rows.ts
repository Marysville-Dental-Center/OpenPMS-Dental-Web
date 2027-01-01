// SPDX-License-Identifier: AGPL-3.0-or-later
// The Recall List's three parts: who is due, who was reminded, whom to win back (FormRecallList.cs, RecallListReads.cs).
import type { Operations, Schemas } from "../../../api/types";
import type { InAddress } from "../../../app/address";
import { isPrefOn, type ListRows, type Lists, prefOf } from "../../../app/lists";
import { addDays, type Day } from "../../../ui/dates";
import { type Chosen, clinicIn, clinicText } from "../clinicFilter";

// The server always answers with every field, though the specification doesn't promise it.
export type Due = Required<Schemas["RecallListRow"]>;
export type Reminded = Required<Schemas["RecallReminder"]>;
export type Lost = Required<Schemas["ReactivationListRow"]>;
export type Part = "due" | "reminded" | "reactivation";
type Prefs = Lists<"Prefs">["Prefs"];

export interface Filter {
  from: Day | null;
  to: Day | null;
  provider: number | null;
  clinic: number | null;
  site: number | null;
  types: readonly number[];
  /** So many reminders, or contacts; 6 is six and more. */
  count: number | null;
  order: string;
  isGrouped: boolean;
  /** Due: those who were reminded lately too. Reactivation: those who don't want to be contacted too. */
  hasMore: boolean;
  /** Due: only patients whose types of recall contradict each other. */
  isConflicting: boolean;
  /** Reactivation. */
  billing: number | null;
  hasInactive: boolean;
}

const isDay = (text: string | undefined): text is Day => /^\d{4}-\d\d-\d\d$/.test(text ?? "");
const numberIn = (text: string | undefined): number | null => (/^\d+$/.test(text ?? "") ? Number(text) : null);
const none = "none";

/** -1 in the setting is without an end. */
function usualDays(part: Part, prefs: Prefs, today: Day): { from: Day | null; to: Day | null } {
  const days = (name: string) => {
    const text = prefOf(prefs, name);
    return text === "" || Number(text) < 0 ? null : Number(text);
  };
  if (part === "due") {
    const [past, future] = [days("RecallDaysPast"), days("RecallDaysFuture")];
    return { from: past === null ? null : addDays(today, -past), to: future === null ? null : addDays(today, future) };
  }
  if (part === "reminded") return { from: addDays(today, -30), to: today };
  const since = days("ReactivationDaysPast");
  return { from: null, to: since === null ? null : addDays(today, -since) };
}

export const orders = {
  due: [
    { value: "DueDate", text: "Due Date" },
    { value: "Name", text: "Alphabetical" },
    { value: "BillingType", text: "Billing Type" },
  ],
  reactivation: [
    { value: "LastContact", text: "Last Contacted" },
    { value: "BillingType", text: "Billing Type" },
    { value: "Name", text: "Alphabetical" },
    { value: "LastSeen", text: "Last Seen" },
  ],
} as const;

export function filterOf(part: Part, address: InAddress, prefs: Prefs, today: Day, usualClinic: Chosen = null): Filter {
  const usual = usualDays(part, prefs, today);
  const day = (text: string | undefined, other: Day | null) => (isDay(text) ? text : text === none ? null : other);
  const choices: readonly { value: string }[] = part === "reminded" ? [] : orders[part];
  const group = isPrefOn(prefs, part === "due" ? "RecallGroupByFamily" : "ReactivationGroupByFamily");
  return {
    from: day(address.from, usual.from),
    to: day(address.to, usual.to),
    provider: numberIn(address.provider),
    clinic: clinicIn(address.clinic, prefs, usualClinic),
    site: numberIn(address.site),
    types: (address.types ?? "").split(",").flatMap((text) => numberIn(text) ?? []),
    count: numberIn(address.count),
    order: choices.find(({ value }) => value === address.order)?.value ?? choices[0]?.value ?? "",
    isGrouped: address.families === undefined ? group : address.families === "1",
    hasMore: address.more === "1",
    isConflicting: address.conflicting === "1",
    billing: numberIn(address.billing),
    hasInactive: address.inactive === "1",
  };
}

export function addressFor(
  part: Part,
  filter: Filter,
  prefs: Prefs,
  today: Day,
  usualClinic: Chosen = null,
): InAddress {
  const usual = filterOf(part, {}, prefs, today, usualClinic);
  const day = (value: Day | null, other: Day | null) => (value === other ? undefined : (value ?? none));
  const number = (value: number | null) => (value === null ? undefined : String(value));
  const flag = (is: boolean) => (is ? "1" : undefined);
  return {
    from: day(filter.from, usual.from),
    to: day(filter.to, usual.to),
    provider: number(filter.provider),
    clinic: clinicText(filter.clinic, usualClinic),
    site: number(filter.site),
    types: filter.types.join(",") || undefined,
    count: number(filter.count),
    order: filter.order === usual.order ? undefined : filter.order,
    families: filter.isGrouped === usual.isGrouped ? undefined : filter.isGrouped ? "1" : "0",
    more: flag(filter.hasMore),
    conflicting: flag(filter.isConflicting),
    billing: number(filter.billing),
    inactive: flag(filter.hasInactive),
  };
}
export const countOf = (part: Part, filter: Filter, prefs: Prefs, today: Day, usualClinic: Chosen = null): number =>
  Object.entries(addressFor(part, filter, prefs, today, usualClinic)).filter(
    ([name, value]) => value !== undefined && name !== "order",
  ).length;

export const most = 1000;
type Query<N extends keyof Operations> = Operations[N] extends { Query?: infer Q } ? NonNullable<Q> : never;

const shared = ({ provider, clinic, site, isGrouped }: Filter) => ({
  ...(provider !== null && { ProvNum: provider }),
  ...(clinic !== null && { ClinicNum: clinic }),
  ...(site !== null && { SiteNum: site }),
  ...(isGrouped && { GroupByFamily: true }),
  Limit: most,
});

export const queryDue = (filter: Filter): Query<"listRecallList"> => ({
  // Left out it would be the practice's own range, which the page names itself.
  DateStart: filter.from ?? "0001-01-01",
  DateEnd: filter.to ?? "9999-12-31",
  ...(filter.types.length > 0 && { RecallTypeNums: [...filter.types] }),
  ...(filter.count !== null && { NumReminders: filter.count }),
  ...(filter.hasMore && { IncludeReminded: true }),
  ...(filter.isConflicting && { ConflictingTypesOnly: true }),
  Order: filter.order as "DueDate",
  ...shared(filter),
});
/** Those marked ASAP and without an appointment, whatever the practice says about reminders. */
export const queryAsap = (filter: Filter): Query<"listRecallList"> => ({ ...queryDue(filter), Priority: "ASAP" });
export const queryReminded = ({ from, to, clinic }: Filter): Query<"listRecallReminders"> => ({
  ...(from && { DateFrom: from }),
  ...(to && { DateTo: to }),
  ...(clinic !== null && { ClinicNums: [clinic] }),
  Limit: most,
});
export const queryLost = (filter: Filter, prefs: Prefs): Query<"listReactivationList"> => {
  const limit = Number(prefOf(prefs, "ReactivationCountContactMax"));
  // Nobody is contacted more often than the practice allows.
  const count = filter.count !== null && filter.count < 6 && limit > 0 ? Math.min(filter.count, limit) : filter.count;
  return {
    ...(filter.from && { DateLastSeenFrom: filter.from }),
    ...(filter.to && { DateLastSeenBefore: filter.to }),
    ...(filter.billing !== null && { BillingType: filter.billing }),
    ...(count !== null && { NumContacts: count }),
    ...(filter.hasInactive && { IncludeInactive: true }),
    ...(filter.hasMore && { IncludeDoNotContact: true }),
    Order: filter.order as "LastSeen",
    ...shared(filter),
  };
};

/** "6m1d" */
export const intervalText = ({ Years = 0, Months = 0, Weeks = 0, Days = 0 }: Schemas["Interval"]): string =>
  [Years && `${Years}y`, Months && `${Months}m`, Weeks && `${Weeks}w`, Days && `${Days}d`].filter(Boolean).join("");

type Reachable = Partial<Pick<Due, "HmPhone" | "WkPhone" | "WirelessPhone" | "Email" | "PreferRecallMethod">>;
/** How to reach somebody, in the words of the old list. */
export function contactOf(one: Reachable, guarantorEmail: string, isGrouped: boolean): string {
  const email = isGrouped ? guarantorEmail : one.Email;
  switch (one.PreferRecallMethod) {
    case "None":
    case "HmPhone":
      return `Hm:${one.HmPhone}`;
    case "WkPhone":
      return `Wk:${one.WkPhone}`;
    case "WirelessPh":
      return `Cell:${one.WirelessPhone}`;
    case "TextMessage":
      return `Text:${one.WirelessPhone}`;
    case "Email":
      return email ?? "";
    case "Mail":
      return "Mail";
    case "DoNotCall":
      return "Do Not Call";
    case "SeeNotes":
      return "See Notes";
    default:
      return "";
  }
}

/** Only these two are made for a family together. */
export const isProphyOrPerio = (RecallTypeNum: number, prefs: Prefs): boolean =>
  ["RecallTypeSpecialProphy", "RecallTypeSpecialPerio"].some((name) => Number(prefOf(prefs, name)) === RecallTypeNum);

/** The practice's own choice of columns for who is due, by their names in the old list. Web Sched is gone. */
export const columnNames = (rows: readonly ListRows["DisplayFields"][]): readonly string[] =>
  rows
    .filter((one) => one.Category === "RecallList" && one.InternalName !== "WebSched")
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
    .map((one) => one.InternalName);

const ways: Partial<Record<NonNullable<Reminded["Mode_"]>, string>> = { InPerson: "In Person", None: "" };
export const wayText = ({ Way, Mode_ }: Pick<Reminded, "Way" | "Mode_">): string =>
  Way === "OnlineByItself"
    ? "Automatic online scheduling"
    : Way === "OnlineByHand"
      ? "Online scheduling by hand"
      : (ways[Mode_ ?? "None"] ?? Mode_ ?? "");

const reasons: Record<string, string> = {
  no_recall_due: "No recall is due",
  recall_scheduled: "Recall has already been scheduled",
  patient_restricted: "Not allowed due to patient restriction: Appointment Scheduling",
  patient_status: "The patient is archived or deceased",
  failed: "It could not be made",
};
export const skippedText = (reason: string): string => reasons[reason] ?? reason;
