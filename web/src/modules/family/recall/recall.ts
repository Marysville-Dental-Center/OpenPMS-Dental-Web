// SPDX-License-Identifier: AGPL-3.0-or-later
// The recalls of one patient: what may be typed, what is sent, and how Prophy and Perio take each other's place.
import type { Operations, Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";
import type { Day } from "../../../ui/dates";
import type { Lists } from "../lists";
import { later } from "../words";

type Recall = Schemas["Recall"];
type Changes = Operations["updateRecall"]["Body"];

export const parts = ["Years", "Months", "Weeks", "Days"] as const;
export type Part = (typeof parts)[number];
const most: Record<Part, number> = { Years: 127, Months: 255, Weeks: 255, Days: 255 };

/** What one may change, as it is typed. */
export interface Draft {
  RecallTypeNum: number | null;
  DateDue: Day | null;
  interval: Record<Part, string>;
  RecallStatus: number | null;
  TimePatternOverride: string;
  DisableUntilDate: Day | null;
  /** In dollars. */
  DisableUntilBalance: number;
  isAsap: boolean;
  IsDisabled: boolean;
  Note: string;
}

const real = (day: Day | null | undefined): Day | null => (day && day >= "1880" ? day : null);
const typed = (one: Schemas["Interval"] = {}): Draft["interval"] => ({
  Years: String(one.Years ?? 0),
  Months: String(one.Months ?? 0),
  Weeks: String(one.Weeks ?? 0),
  Days: String(one.Days ?? 0),
});

export const draftOf = (one: Recall): Draft => ({
  RecallTypeNum: one.RecallTypeNum || null,
  DateDue: real(one.DateDue),
  interval: typed(one.RecallInterval),
  RecallStatus: one.RecallStatus || null,
  TimePatternOverride: one.TimePatternOverride ?? "",
  DisableUntilDate: real(one.DisableUntilDate),
  DisableUntilBalance: one.DisableUntilBalance ?? 0,
  isAsap: one.Priority === "ASAP",
  IsDisabled: one.IsDisabled ?? false,
  Note: one.Note ?? "",
});

/** Every six months, until somebody chooses a type. */
export const newRecall: Recall = { RecallInterval: { Months: 6 } };

const number = (text: string): number => (text.trim() === "" ? 0 : Number(text));
const intervalOf = (draft: Draft): Required<Schemas["Interval"]> => ({
  Years: number(draft.interval.Years),
  Months: number(draft.interval.Months),
  Weeks: number(draft.interval.Weeks),
  Days: number(draft.interval.Days),
});

/** What is wrong with a part of the interval, or nothing. */
export function partFault(part: Part, text: string): string | null {
  const value = number(text);
  if (!Number.isInteger(value)) return "Must be a number";
  if (value < 0) return "Number must be greater than or equal to 0";
  return value > most[part] ? `Number must be less than or equal to ${most[part]}` : null;
}

/** Why it can't be saved, or nothing. `hasFault`: a date or an amount can't be read. */
export function faultOf(draft: Draft, hasFault: boolean): string | undefined {
  if (!draft.RecallTypeNum) return "Please pick a type first.";
  if (/[^/X]/.test(draft.TimePatternOverride))
    return "Time Pattern may only contain '/' and 'X'.  Please fix to continue.";
  if (hasFault || parts.some((part) => partFault(part, draft.interval[part]) !== null))
    return "Please fix data entry errors first.";
  if (draft.DisableUntilBalance < 0) return "Disabled balance must be greater than zero.";
  return undefined;
}

const sent = (draft: Draft): Changes => ({
  DateDue: draft.DateDue,
  RecallInterval: intervalOf(draft),
  RecallStatus: draft.RecallStatus,
  TimePatternOverride: draft.TimePatternOverride,
  DisableUntilDate: draft.DisableUntilDate,
  DisableUntilBalance: draft.DisableUntilBalance,
  Priority: draft.isAsap ? "ASAP" : "Normal",
  IsDisabled: draft.IsDisabled,
  Note: draft.Note,
});

/** Only what was changed: the API works out again what hangs on it. */
export function changesOf(draft: Draft, now: Recall): Changes {
  const before = sent(draftOf(now));
  return Object.fromEntries(
    Object.entries(sent(draft)).filter(
      ([name, value]) => JSON.stringify(value) !== JSON.stringify(before[name as keyof Changes]),
    ),
  );
}

export const creation = (draft: Draft, PatNum: number): Operations["createRecall"]["Body"] => ({
  PatNum,
  RecallTypeNum: draft.RecallTypeNum,
  ...sent(draft),
});

/** One that is disabled has no due date; switched on again it has the calculated one. */
export const disable = (draft: Draft, IsDisabled: boolean, now: Recall): Draft => ({
  ...draft,
  IsDisabled,
  DateDue: IsDisabled ? null : real(now.DateDueCalc),
});

type Triggers = readonly ListRows["RecallTriggers"][];
const hasTrigger = (triggers: Triggers, RecallTypeNum: number): boolean =>
  triggers.some((one) => one.RecallTypeNum === RecallTypeNum);

/** A type brings its interval. Without procedures that set it off it is dated by hand, beginning today. */
export function chooseType(
  draft: Draft,
  type: ListRows["RecallTypes"],
  triggers: Triggers,
  today: Day,
): Draft {
  const interval = type.DefaultInterval ?? {};
  return {
    ...draft,
    RecallTypeNum: type.RecallTypeNum,
    interval: typed(interval),
    ...(!hasTrigger(triggers, type.RecallTypeNum) && !draft.IsDisabled && { DateDue: later(today, interval) }),
  };
}

const special = (lists: Lists) => ({
  prophy: Number(lists.text("RecallTypeSpecialProphy")),
  perio: Number(lists.text("RecallTypeSpecialPerio")),
});

export type Switch =
  | { does: "switch"; RecallNum: number; RecallTypeNum: number }
  | { does: "add"; RecallTypeNum: number }
  | { does: "nothing"; why: string };

/** What the button for Prophy and Perio says and does. */
export function prophyPerio(
  recalls: readonly Recall[],
  lists: Lists,
  triggers: Triggers,
): { name: "Set Perio" | "Set Prophy"; todo: Switch } {
  const { prophy, perio } = special(lists);
  const ofType = (type: number) => recalls.find((one) => type !== 0 && one.RecallTypeNum === type);
  const now = ofType(perio);
  const name = now ? "Set Prophy" : "Set Perio";
  if (!prophy || !perio || !hasTrigger(triggers, prophy) || !hasTrigger(triggers, perio))
    return {
      name,
      todo: {
        does: "nothing",
        why: "Prophy and Perio special recall types are not setup properly.  They must both exist, and they must both have a trigger.",
      },
    };
  const { RecallNum } = now ?? ofType(prophy) ?? {};
  const RecallTypeNum = now ? prophy : perio;
  return { name, todo: RecallNum ? { does: "switch", RecallNum, RecallTypeNum } : { does: "add", RecallTypeNum } };
}

export function hasSeveral(recalls: readonly Recall[], lists: Lists): boolean {
  const { prophy, perio } = special(lists);
  return recalls.filter((one) => one.RecallTypeNum && [prophy, perio].includes(one.RecallTypeNum)).length > 1;
}

/** Whether a sync has changed anything that isn't on the screen yet. */
export function isSame(one: readonly Recall[], other: readonly Recall[]): boolean {
  const key = (all: readonly Recall[]) =>
    all
      .map(({ RecallNum, DateDue, DatePrevious, DateScheduled }) =>
        [RecallNum, real(DateDue), real(DatePrevious), real(DateScheduled)].join(" "),
      )
      .toSorted()
      .join("\n");
  return key(one) === key(other);
}
