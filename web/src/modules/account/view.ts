// SPDX-License-Identifier: AGPL-3.0-or-later
// Which part of the account shows, as the address says it: /patients/912/account?family=1&from=2027-01-01&to=2027-01-31&claim=4471
import { type InAddress, useAddress } from "../../app/address";
import { addDays, type Day, parts, shortDate } from "../../ui/dates";

export interface View {
  /** The whole family is chosen. It always is in the list of the super family. */
  isFamily: boolean;
  isSuper: boolean;
  from: Day | null;
  to: Day | null;
  ClaimNum: number | null;
}

function dayOf(text: string | undefined): Day | null {
  if (!text || !/^\d{4}-\d\d-\d\d$/.test(text)) return null;
  const { year, month, day } = parts(text);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.toISOString().startsWith(text) ? text : null;
}

/** If one of the dates is none, neither counts. */
export function viewOf({ family, super: isSuper, from, to, claim }: InAddress): View {
  const days = { from: dayOf(from), to: dayOf(to) };
  const isWrong = (Boolean(from) && !days.from) || (Boolean(to) && !days.to);
  return {
    isFamily: family === "1" || isSuper === "1",
    isSuper: isSuper === "1",
    ...(isWrong ? { from: null, to: null } : days),
    ClaimNum: claim && /^[1-9]\d*$/.test(claim) ? Number(claim) : null,
  };
}

export interface Dates {
  from: Day | null;
  to: Day | null;
}

/** Which days show, in few words. */
export function datesText({ from, to }: Dates): string {
  if (from && to) return from === to ? shortDate(from) : `${shortDate(from)} - ${shortDate(to)}`;
  if (from) return `From ${shortDate(from)}`;
  return to ? `Until ${shortDate(to)}` : "All Dates";
}

/** The buttons below the two dates. */
export const ranges: readonly { name: string; of: (today: Day) => Dates }[] = [
  { name: "Today", of: (today) => ({ from: today, to: today }) },
  { name: "Last 45 Days", of: (today) => ({ from: addDays(today, -45), to: null }) },
  { name: "Last 90 Days", of: (today) => ({ from: addDays(today, -90), to: null }) },
  { name: "All Dates", of: () => ({ from: null, to: null }) },
];

export function useView() {
  const [values, set] = useAddress();
  const view = viewOf(values);
  return {
    view,
    setDates: ({ from, to }: Dates) => {
      if (from !== view.from || to !== view.to) set({ from: from ?? undefined, to: to ?? undefined });
    },
    setSuper: (is: boolean, how?: { replace: boolean }) => set({ super: is ? "1" : undefined, family: undefined }, how),
  };
}
