// SPDX-License-Identifier: AGPL-3.0-or-later
// The lists of contacts: which tab and which filters ask the API for what, and what stands there when nobody is found.
import type { Schemas } from "../../api/types";
import type { Status } from "./words";

type Search = Schemas["CommContactSearch"];

export const tabs = [
  { id: "Lead", text: "Lead" },
  { id: "Patient", text: "Patient" },
  { id: "Lost", text: "Not going ahead" },
  { id: "Spam", text: "Spam" },
  { id: "Business", text: "Business" },
  { id: "All", text: "All" },
] as const;
export type ContactTab = (typeof tabs)[number]["id"];

export const reachedChoices = [
  { value: "", text: "Reached or not" },
  { value: "NotYet", text: "Not reached yet" },
  { value: "Tried", text: "Called, no answer" },
  { value: "Reached", text: "Reached" },
] as const;
export const bookedChoices = [
  { value: "", text: "Booked or not" },
  { value: "None", text: "Not booked" },
  { value: "Scheduled", text: "Booked" },
  { value: "FirstVisitDone", text: "First visit done" },
] as const;
export const sortChoices = [
  { value: "Heard", text: "Last heard from (newest first)" },
  { value: "Name", text: "Name (A-Z)" },
  { value: "Added", text: "Newest added" },
  { value: "FollowUp", text: "Follow-up date" },
  { value: "Status", text: "Status" },
  { value: "Source", text: "How they heard of us" },
] as const;

export interface ContactFilters {
  search: string;
  /** Only on All. */
  status: Status | "";
  /** 0: nobody. */
  assigned: number | null;
  reached: (typeof reachedChoices)[number]["value"];
  booked: (typeof bookedChoices)[number]["value"];
  /** Empty: not known. */
  source: string | null;
  isDue: boolean;
  sort: (typeof sortChoices)[number]["value"];
}

export const noFilters: ContactFilters = {
  search: "",
  status: "",
  assigned: null,
  reached: "",
  booked: "",
  source: null,
  isDue: false,
  sort: "Heard",
};

const isNumber = (text: string): boolean => text !== "" && /^[\d ()\-.+]+$/.test(text);
const digits = (text: string): string => text.replace(/\D/g, "");

/** Why this can't be searched for; nothing when it can. */
export const searchFault = (typed: string): string | undefined => {
  const text = typed.trim();
  return isNumber(text) && digits(text).length < 3 ? "Search a number with at least three digits." : undefined;
};

/** A whole phone number in the form that the API keeps; nothing for anything else. */
export function wholeNumber(typed: string): string | undefined {
  const text = typed.trim();
  if (!isNumber(text)) return undefined;
  const all = digits(text);
  const ten = all.length === 11 && all.startsWith("1") ? all.slice(1) : all;
  return ten.length === 10 ? `+1${ten}` : undefined;
}

export const pageSize = 100;

export function searchOf(tab: ContactTab, filters: ContactFilters, offset: number): Search {
  const stage = tab === "All" ? filters.status : tab;
  return {
    ...(filters.search.trim() && { Q: filters.search.trim() }),
    ...(stage && { Stage: stage }),
    ...(filters.assigned !== null && { AssignedUserNum: filters.assigned }),
    ...(filters.reached && { Contacted: filters.reached }),
    ...(filters.booked && { Booking: filters.booked }),
    ...(filters.source !== null && { ReferralSource: filters.source }),
    ...(filters.isDue && { FollowUpDue: true }),
    Sort: filters.sort,
    Offset: offset,
    Limit: pageSize,
  };
}

/** Whether anything but the order narrows the list. */
export const isFiltered = ({ sort: _, search, ...filters }: ContactFilters): boolean =>
  search.trim() !== "" ||
  Object.entries(filters).some(([name, value]) => value !== noFilters[name as keyof ContactFilters]);

export interface NobodyFound {
  title: string;
  about?: string;
  /** The same words may be found under another status. */
  canSearchAll: boolean;
  /** The number that was typed is nobody's yet. */
  canAdd?: string | undefined;
}

export function nobody(tab: ContactTab, filters: ContactFilters): NobodyFound {
  if (!isFiltered(filters))
    return tab === "All"
      ? {
          title: "No contacts yet",
          about: "Calls and texts from new numbers will show up here.",
          canSearchAll: false,
        }
      : { title: "Nobody here yet", canSearchAll: false };
  const isOnlySearch = !isFiltered({ ...filters, search: "" });
  return {
    title: "No contacts match",
    canSearchAll: tab !== "All",
    canAdd: isOnlySearch ? wholeNumber(filters.search) : undefined,
  };
}
