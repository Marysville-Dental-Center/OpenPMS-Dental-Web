// SPDX-License-Identifier: AGPL-3.0-or-later
// Unscheduled, planned and ASAP appointments: what one asks for, and what stands in the rows (FormUnsched.cs, FormTrackNext.cs, FormASAP.cs).
import type { Operations, Schemas } from "../../../api/types";
import type { InAddress } from "../../../app/address";
import { type Lists, prefOf } from "../../../app/lists";
import { nameOf } from "../../../app/patient";
import { addDays, type Day, shortDate } from "../../../ui/dates";

export type Row = Schemas["AppointmentWorklistRow"];
export type Who = Schemas["AppointmentWorklistPatient"];
export type List = "unscheduled" | "planned" | "asap";
export type Order = "Status" | "Name" | "Date";
type Query = Operations["listAppointmentWorklist"]["Query"];
type Prefs = Lists<"Prefs">["Prefs"];

export const isList = (text: string | undefined): text is List =>
  text === "unscheduled" || text === "planned" || text === "asap";
export const listNames: Readonly<Record<List, string>> = {
  unscheduled: "Unscheduled",
  planned: "Planned",
  asap: "ASAP",
};
const kinds = { unscheduled: "Unscheduled", planned: "Planned", asap: "Asap" } as const;

/** As many as come at once. */
export const most = 1000;

const aptStatuses = ["Scheduled", "Planned", "UnschedList", "Broken"] as const;
export type Status = (typeof aptStatuses)[number];
export const statusNames: Readonly<Record<Status, string>> = {
  Scheduled: "Scheduled",
  Planned: "Planned",
  UnschedList: "Unscheduled",
  Broken: "Broken",
};

export interface Filter {
  from: Day | null;
  to: Day | null;
  provider: number | null;
  site: number | null;
  clinic: number | null;
  codeFrom: string;
  codeTo: string;
  order: Order;
  /** Only unscheduled ones: broken ones too. */
  hasBroken: boolean;
  /** Only planned ones: those with an open scheduling release. */
  isReleased: boolean;
  /** Only ASAP. */
  statuses: readonly Status[];
  hygiene: "all" | "only" | "not";
  /** At most so many minutes long: who could come into a time that became free. */
  fits: number | null;
}

/** "none": without an end, where the practice has one. */
const none = "none";
const isDay = (text: string | undefined): text is Day => /^\d{4}-\d\d-\d\d$/.test(text ?? "");
const numberIn = (text: string | undefined): number | null => (/^\d+$/.test(text ?? "") ? Number(text) : null);

/** The days that the practice looks back and ahead; -1 is without an end. */
function usualDays(list: List, prefs: Prefs, today: Day): { from: Day | null; to: Day | null } {
  if (list === "asap") return { from: null, to: null };
  const [past, future] =
    list === "planned" ? ["PlannedApptDaysPast", "PlannedApptDaysFuture"] : ["UnschedDaysPast", "UnschedDaysFuture"];
  const days = (name = "") => {
    const text = prefOf(prefs, name);
    return text === "" || Number(text) < 0 ? null : Number(text);
  };
  const [before, after] = [days(past), days(future)];
  return { from: before === null ? null : addDays(today, -before), to: after === null ? null : addDays(today, after) };
}

export function filterOf(list: List, address: InAddress, prefs: Prefs, today: Day): Filter {
  const usual = usualDays(list, prefs, today);
  const day = (text: string | undefined, other: Day | null) => (isDay(text) ? text : text === none ? null : other);
  const { order, hygiene, statuses = "" } = address;
  return {
    from: day(address.from, usual.from),
    to: day(address.to, usual.to),
    provider: numberIn(address.provider),
    site: numberIn(address.site),
    clinic: numberIn(address.clinic),
    codeFrom: address.codeFrom ?? "",
    codeTo: address.codeTo ?? "",
    // The ASAP list had the order of the days.
    order: order === "Status" || order === "Name" || order === "Date" ? order : list === "asap" ? "Date" : "Status",
    hasBroken: address.broken === "1",
    isReleased: address.released === "1",
    statuses: aptStatuses.filter((one) => statuses.split(",").includes(one)),
    hygiene: hygiene === "only" || hygiene === "not" ? hygiene : "all",
    fits: numberIn(address.fits),
  };
}

/** What of it stands in the address: only what is not as usual. */
export function addressFor(list: List, filter: Filter, prefs: Prefs, today: Day): InAddress {
  const usual = filterOf(list, {}, prefs, today);
  const day = (value: Day | null, other: Day | null) => (value === other ? undefined : (value ?? none));
  const number = (value: number | null) => (value === null ? undefined : String(value));
  return {
    from: day(filter.from, usual.from),
    to: day(filter.to, usual.to),
    provider: number(filter.provider),
    site: number(filter.site),
    clinic: number(filter.clinic),
    codeFrom: filter.codeFrom.trim() || undefined,
    codeTo: (filter.codeFrom.trim() && filter.codeTo.trim()) || undefined,
    order: filter.order === usual.order ? undefined : filter.order,
    broken: filter.hasBroken ? "1" : undefined,
    released: filter.isReleased ? "1" : undefined,
    statuses: filter.statuses.join(",") || undefined,
    hygiene: filter.hygiene === "all" ? undefined : filter.hygiene,
    fits: number(filter.fits),
  };
}

export const queryFor = (list: List, filter: Filter): Query => ({
  List: kinds[list],
  ...(list !== "asap" && filter.from && { DateFrom: filter.from }),
  ...(list !== "asap" && filter.to && { DateTo: filter.to }),
  ...(list === "unscheduled" && filter.hasBroken && { IncludeBroken: true }),
  ...(list === "planned" && filter.isReleased && { HasOpenRelease: true }),
  ...(list === "asap" && filter.statuses.length > 0 && { AptStatuses: [...filter.statuses] }),
  ...(filter.provider !== null && { ProvNum: filter.provider }),
  ...(filter.site !== null && { SiteNum: filter.site }),
  ...(filter.clinic !== null && { ClinicNum: filter.clinic }),
  ...(filter.codeFrom && { CodeFrom: filter.codeFrom }),
  ...(filter.codeFrom && filter.codeTo && { CodeTo: filter.codeTo }),
  Order: filter.order,
  Limit: most,
});

export const lengthOf = ({ Pattern }: Row): number => Pattern.length * 5;

/** What the API has no question for is left out of what it gave. */
export const shownOf = (rows: readonly Row[], { hygiene, fits }: Filter, list: List): readonly Row[] =>
  rows.filter(
    (row) =>
      (list !== "asap" || hygiene === "all" || row.IsHygiene === (hygiene === "only")) &&
      (fits === null || lengthOf(row) <= fits),
  );

/** How many filters are set, for the button. */
export const countOf = (list: List, filter: Filter, prefs: Prefs, today: Day): number =>
  Object.entries(addressFor(list, filter, prefs, today)).filter(
    ([name, value]) => value !== undefined && name !== "order" && name !== "fits",
  ).length;

export const nameIn = (who: Who | undefined): string => (who ? nameOf(who) : "UNKNOWN");

const needs = { SavedPlan: "a saved plan", Signature: "signature", PriorVisit: "prior visit" } as const;
const urgencies = { Routine: "Routine", Soon: "Soon", Asap: "ASAP", ByDate: "By date" } as const;
const and = (words: readonly string[]) =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

/** In the place of the note, for released ones: how it stands with the release, and what staff are to keep to. */
export function releaseText(release: NonNullable<Row["Release"]>): string {
  const { State, WaitingFor, Mode, Preferences, DateLatest, RuleName, NoteStaff } = release;
  const waits = (["SavedPlan", "Signature", "PriorVisit"] as const).filter((one) => WaitingFor.includes(one));
  const isStaff = Mode === "StaffSchedule";
  const state =
    State === "Waiting"
      ? `Waiting for ${and(waits.length > 0 ? waits.map((one) => needs[one]) : ["signature"])}`
      : State === "Exhausted"
        ? "Options all taken"
        : isStaff
          ? `Staff - ${urgencies[Preferences?.Urgency ?? "Routine"]}`
          : `Online until ${shortDate(DateLatest)}`;
  const { PartsOfDay = [], NeedsAssistant, WithNextRecall, Urgency } = Preferences ?? {};
  const wishes = isStaff
    ? [
        PartsOfDay.length > 0 && `${PartsOfDay.map((one) => `${one.toLowerCase()}s`).join(", ")} only`,
        NeedsAssistant && "needs an assistant",
        WithNextRecall && "with the next hygiene visit",
        Urgency === "ByDate" && `by ${shortDate(DateLatest)}`,
      ].filter(Boolean)
    : [];
  return [
    RuleName ? `Auto: ${RuleName}, ${state[0]?.toLowerCase()}${state.slice(1)}` : state,
    wishes.join(", "),
    NoteStaff ?? "",
  ]
    .filter(Boolean)
    .join("; ");
}

export interface Pinning {
  numbers: readonly number[];
  /** What to say: whom it left out, or why nothing goes. */
  words: string;
}

/** One rule for all lists: nobody who may not be scheduled, who is archived or deceased, and no plan with something of it done. */
export function pinningOf(rows: readonly Row[], whoOf: (PatNum: number) => Who | undefined): Pinning {
  const isGone = (row: Row) => ["Archived", "Deceased"].includes(whoOf(row.PatNum)?.PatStatus ?? "");
  const isRestricted = (row: Row) => whoOf(row.PatNum)?.IsScheduleRestricted === true;
  if (rows.some((row) => row.AptStatus === "Planned" && row.HasCompletedProcedures))
    return {
      numbers: [],
      words:
        "Not allowed to send a planned appointment to the pinboard if completed procedures are attached. Edit the planned appointment first.",
    };
  const [gone, others] = [rows.filter(isGone), rows.filter((row) => !isGone(row))];
  const restricted = others.filter(isRestricted);
  const numbers = others.filter((row) => !isRestricted(row)).map((row) => row.AptNum);
  const words = [
    gone.length > 0 && `Appointments skipped because patient status is archived or deceased: ${gone.length}.`,
    restricted.length > 0 &&
      `Appointments skipped due to patient restriction Appointment Scheduling: ${restricted.length}.`,
    numbers.length === 0 && "There are no appointments to send to the pinboard.",
  ].filter(Boolean);
  return { numbers, words: words.join(" ") };
}
