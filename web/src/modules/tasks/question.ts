// SPDX-License-Identifier: AGPL-3.0-or-later
// Where in the tasks one is, as it stands in the address, and the one question to the API that shows it (UserControlTasks.cs).
import type { InAddress } from "../../app/address";
import { isPrefOn } from "../../app/lists";
import { addDays, type Day } from "../../ui/dates";
import type { DateType, Practice, Tab, ViewQuery } from "./answers";
import { type Filter, filterQuery } from "./filter";

/** The tasks of one appointment have a place of their own, at the appointment. */
export type OwnTab = Exclude<Tab, "Appointment">;

export interface Place {
  tab: OwnTab;
  /** The open list; null at the top. */
  list: number | null;
  /** The list at the top through which one came: whose inbox it is decides whose marks are shown. */
  top: number | null;
  /** For the lists of a day, a week or a month. */
  day: Day | null;
}

const words = {
  me: "User",
  new: "New",
  open: "Open",
  patient: "Patient",
  main: "Main",
  reminders: "Reminders",
  repeating: "Repeating",
  day: "Day",
  week: "Week",
  month: "Month",
} as const satisfies Record<string, OwnTab>;

const dated: readonly Tab[] = ["Day", "Week", "Month"];
export const isDated = (tab: Tab): tab is "Day" | "Week" | "Month" => dated.includes(tab);

/** What a list or a task gets that is put at the top of a tab, or into a list there. */
export const dateTypeOf = (tab: Tab): DateType => (isDated(tab) ? tab : "None");

/** Which of them the practice uses: reminders, or the older repeating lists with the lists of a day, a week and a month. */
export function tabsOf(prefs: Practice["Prefs"]): readonly OwnTab[] {
  return [
    "User",
    "New",
    ...(isPrefOn(prefs, "TasksShowOpenTickets") ? (["Open"] as const) : []),
    "Patient",
    "Main",
    ...(isPrefOn(prefs, "TasksUseRepeating")
      ? (["Repeating", "Day", "Week", "Month"] as const)
      : ["Reminders" as const]),
  ];
}

const numberIn = (text: string | undefined): number | null =>
  text && /^[1-9]\d{0,15}$/.test(text) ? Number(text) : null;

/** What the address doesn't say, or says of something that isn't there, is the person's own lists. */
export function placeIn({ show, list, top, date }: InAddress, tabs: readonly OwnTab[], today: Day): Place {
  const named = Object.hasOwn(words, show ?? "") ? words[show as keyof typeof words] : "User";
  const tab = tabs.includes(named) ? named : "User";
  const opened = hasLists(tab) ? numberIn(list) : null;
  return {
    tab,
    list: opened,
    top: opened && (numberIn(top) ?? opened),
    day: isDated(tab) ? (date && /^\d{4}-\d\d-\d\d$/.test(date) ? date : today) : null,
  };
}

export const addressOf = ({ tab, list, top, day }: Place, today: Day): InAddress => ({
  show: tab === "User" ? undefined : Object.entries(words).find(([, one]) => one === tab)?.[0],
  list: list ? String(list) : undefined,
  top: list && top && top !== list ? String(top) : undefined,
  date: day && day !== today ? day : undefined,
});

/** New, Open Tasks and Patient Tasks have only tasks, from whatever list. */
export const hasLists = (tab: Tab): boolean => !["New", "Open", "Patient", "Appointment"].includes(tab);

export const atTop = (tab: OwnTab, today: Day): Place => ({
  tab,
  list: null,
  top: null,
  day: isDated(tab) ? today : null,
});

export const inList = (place: Place, list: number): Place => ({ ...place, list, top: place.top ?? list });

export interface Showing {
  /** Done tasks too, finished from this day on; null for none, "" for all. */
  finishedSince: Day | null;
  withArchived: boolean;
  /** In a list for appointments: by the time of the appointment. */
  isByAppointment: boolean;
}

/** As the area starts: no done tasks. Who turns them on sees those of the last week. */
export const showingAtFirst = (prefs: Practice["Prefs"]): Showing => ({
  finishedSince: null,
  withArchived: false,
  isByAppointment: isPrefOn(prefs, "TaskSortApptDateTime"),
});
export const usualSince = (today: Day): Day => addDays(today, -7);

/** How many tasks come at once. */
export const atOnce = 500;
/** Before any task: a start date left empty means all. */
const ever = "1900-01-01";

export function questionOf(
  { tab, list, top, day }: Place,
  { finishedSince, withArchived, isByAppointment }: Showing,
  filter: Filter | null,
  { PatNum, ClinicNum }: { PatNum: number | null; ClinicNum: number | null },
): ViewQuery {
  return {
    Tab: tab,
    ...(list && { TaskListNum: list }),
    ...(list && top && { TopTaskListNum: top }),
    // Also elsewhere, for the count beside Patient Tasks.
    ...(PatNum && { PatNum }),
    ...(day && { Date: day }),
    ...(finishedSince !== null && hasLists(tab) && { FinishedSince: finishedSince || ever }),
    ...(withArchived && { IncludeArchived: true }),
    ...(isByAppointment && list && { SortByAppointment: true }),
    ...(ClinicNum && { ClinicNum }),
    ...(filter && filterQuery(filter, list !== null)),
    Limit: atOnce,
  };
}
