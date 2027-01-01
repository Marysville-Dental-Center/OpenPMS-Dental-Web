// SPDX-License-Identifier: AGPL-3.0-or-later
// What somebody types over a stored row. When the row changes elsewhere meanwhile, nothing that was typed is lost.
import { useState } from "react";
import { ApiError } from "../../api/client";
import { date, spaced } from "./words";

interface Stored<Row> {
  data: Row;
  etag: string | null;
}

const differs = (one: unknown, other: unknown): boolean => JSON.stringify(one) !== JSON.stringify(other);

/** The newer row with what was typed over the older one. */
export function typedOver<Draft extends object>(draft: Draft, before: Draft, newer: Draft): Draft {
  const typed = Object.entries(draft).filter(([name, value]) => differs(value, before[name as keyof Draft]));
  return { ...newer, ...Object.fromEntries(typed) };
}

/** `draftOf` is a function of the module, so that it is the same each time. */
export function useDraft<Row, Draft extends object>(read: Stored<Row>, draftOf: (row: Row) => Draft) {
  const [stored, setStored] = useState(read);
  const [draft, setDraft] = useState(() => draftOf(read.data));
  const before = draftOf(stored.data);
  const isUnsaved = differs(draft, before);
  const begin = (from: Stored<Row>) => {
    setStored(from);
    setDraft(draftOf(from.data));
  };
  // Nobody has typed anything: the newer one shows.
  if (read.etag !== stored.etag && !isUnsaved) begin(read);
  return {
    /** The row that was typed over, and the version that a save has to name. */
    now: stored.data,
    etag: stored.etag,
    draft,
    setDraft,
    isUnsaved,
    begin,
    /** After a save that was refused because the row had changed. Gives back what to say about it. */
    goOnWith: (newer: Stored<Row>): string => {
      const theirs = draftOf(newer.data);
      setStored(newer);
      setDraft(typedOver(draft, before, theirs));
      return changedBy(clashes(draft, before, theirs));
    },
  };
}

/** The version that the save named is no longer the stored one. */
export const isChanged = (error: unknown): boolean => error instanceof ApiError && error.status === 412;
export const changedText =
  "Somebody else has changed this meanwhile. What you typed is still here: look at it, and save again.";

/** As they stand on the fields, where that isn't the API's word. */
const names: Readonly<Record<string, string>> = {
  DiscountPlanNum: "Discount Plan",
  SubNote: "Subscriber Note",
  SubscNote: "Subscriber note",
  PatID: "Optional Patient ID",
  Ordinal: "Order",
  FeeSched: "Fee Schedule",
  DateDue: "Actual Due Date",
  interval: "Recall Interval",
  RecallTypeNum: "Type",
  RecallStatus: "Status",
  isAsap: "Schedule ASAP",
  IsDisabled: "Always Disabled",
  DisableUntilBalance: "Until balance is below",
  ReferralNum: "Name",
  RefType: "Referral Type",
  RefDate: "Date",
  RefToStatus: "Status",
  DateProcComplete: "Date Proc Completed",
  ProvNum: "Referring Provider",
  IsTransitionOfCare: "Transition of Care",
  ElectID: "Electronic ID",
};

/** What both have changed, each in another way: the name of the field, and theirs where it is words or a day. */
export function clashes<Draft extends object>(mine: Draft, before: Draft, newer: Draft): readonly string[] {
  return Object.entries(newer).flatMap(([name, theirs]) => {
    const key = name as keyof Draft;
    if (!differs(mine[key], before[key]) || !differs(theirs, before[key]) || !differs(mine[key], theirs)) return [];
    const shown = typeof theirs === "string" ? (/^\d{4}-\d\d-\d\d$/.test(theirs) ? date(theirs) : theirs) : null;
    return [`${names[name] ?? spaced(name)}${shown === null ? "" : ` (theirs: ${shown || "empty"})`}`];
  });
}
/** Said before the next save. Where both have changed the same, nobody else's is written over unseen. */
export const changedBy = (both: readonly string[]): string =>
  both.length === 0
    ? changedText
    : `Somebody else has changed the same meanwhile: ${both.join(", ")}. Yours still stands here; saving again puts it in place of theirs.`;
