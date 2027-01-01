// SPDX-License-Identifier: AGPL-3.0-or-later
// When and how the Family Balancer runs by itself (FrmFamilyBalancerSetup): the settings, what is wrong with them, and what of them is sent.
import type { Operations } from "../../../api/types";
import { type Lists, prefOf } from "../../../app/lists";
import { shortDate, timeText } from "../../../ui/dates";
import { timeFrom, timeTo } from "../../../ui/times";

export interface Automation {
  isEnabled: boolean;
  /** Minutes after midnight. */
  time: number | null;
  logic: "Fifo" | "Rigorous";
  since: "LastRun" | "Days";
  /** As it is typed. */
  days: string;
  deletes: boolean;
}

const names = {
  isEnabled: "FamilyBalancerEnabled",
  time: "FamilyBalancerTimeRun",
  logic: "FamilyBalancerUseFIFO",
  since: "FamilyBalancerChangedSinceUseLastDayRun",
  days: "FamilyBalancerChangedSinceNumDays",
  deletes: "FamilyBalancerDeleteAllTransfers",
} as const satisfies Record<keyof Automation, string>;
type Name = (typeof names)[keyof typeof names];
/** What is stored, word for word: the server compares it with what is there when it saves. */
export type Stored = Readonly<Record<Name, string>>;

export const storedOf = (prefs: Lists<"Prefs">["Prefs"]): Stored =>
  Object.fromEntries(Object.values(names).map((name) => [name, prefOf(prefs, name) ?? ""])) as unknown as Stored;

const minutesOf = (value: string): number | null => timeFrom(value.replace(" ", "T"));

export const automationOf = (stored: Stored): Automation => ({
  isEnabled: stored.FamilyBalancerEnabled === "1",
  time: minutesOf(stored.FamilyBalancerTimeRun),
  logic: stored.FamilyBalancerUseFIFO === "1" ? "Fifo" : "Rigorous",
  since: stored.FamilyBalancerChangedSinceUseLastDayRun === "1" ? "LastRun" : "Days",
  days: stored.FamilyBalancerChangedSinceNumDays,
  deletes: stored.FamilyBalancerDeleteAllTransfers === "1",
});

const mostDays = 255;
export const daysFault = ({ since, days }: Automation): string | undefined =>
  since === "LastRun" || (/^\d+$/.test(days.trim()) && Number(days) <= mostDays)
    ? undefined
    : `Please enter a number from 0 to ${mostDays}.`;
export const faultOf = (now: Automation): string | undefined =>
  now.time === null
    ? "Please enter a valid Time To Run."
    : daysFault(now) && "Please enter a number for number of Days Before Today.";

type Item = NonNullable<Operations["savePreferences"]["Body"]["Items"]>[number];
/** Only what was changed, each with the value that the panel began with. The days count only where they are chosen. */
export function itemsOf(stored: Stored, now: Automation): Item[] {
  const before = automationOf(stored);
  const values: Record<keyof Automation, string> = {
    isEnabled: now.isEnabled ? "1" : "0",
    time: `0001-01-01 ${timeTo(now.time ?? 0)}`,
    logic: now.logic === "Fifo" ? "1" : "0",
    since: now.since === "LastRun" ? "1" : "0",
    days: String(Number(now.days)),
    deletes: now.deletes ? "1" : "0",
  };
  return (Object.keys(names) as (keyof Automation)[])
    .filter((key) => now[key] !== before[key] && (key !== "days" || now.since === "Days"))
    .map((key) => ({ PrefName: names[key], ValueString: values[key], ValueOld: stored[names[key]] }));
}

/** Asked when deleting is new: turned on, or what it goes with is turned on. */
export const asksToDelete = (stored: Stored, now: Automation): boolean => {
  const before = automationOf(stored);
  return now.deletes && (!before.deletes || (now.isEnabled && !before.isEnabled));
};

/** Of which families: those that were changed, or all. */
export const familiesOf = ({ since, days }: Automation, lastRun: string | null): string => {
  if (since === "Days") {
    const count = Number(days);
    const before = count === 1 ? "on the day before" : `in the ${count} days before`;
    return `the families that were changed today${count === 0 ? "" : ` or ${before}`}`;
  }
  return lastRun ? "the families that were changed since the last run" : "every family, as it has never run";
};

export const deletesText = (now: Automation, lastRun: string | null): string =>
  `${now.isEnabled ? `Each day at ${timeText(now.time ?? 0)} this deletes` : "Once it is enabled, each run deletes"} all income transfers of ${familiesOf(now, lastRun)}, whatever their date: the payments of 0.00 without a payment type. Then it makes them anew. This cannot be taken back.`;

/** "0001-01-01 00:00:00" is never. */
export const lastRunOf = (prefs: Lists<"Prefs">["Prefs"]): string | null => {
  const day = (prefOf(prefs, "FamilyBalancerDateLastRun") ?? "").slice(0, 10);
  return day > "0001-01-01" ? shortDate(day) : null;
};
