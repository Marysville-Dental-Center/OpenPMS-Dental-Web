// SPDX-License-Identifier: AGPL-3.0-or-later
// What was stored when somebody began to type, for forms that stand on a page whose reads are renewed while they are open. A save goes with that
// version, never with the newest one: a colleague's value would be written over, and nobody would have seen it. A form that is opened as a
// record of its own has `useForm` (form.ts), which does this too.
import { useState } from "react";
import { ApiError } from "../api/client";
import { recordOf } from "./version";

export interface Begun<T> {
  /** What the save goes against: the values to compare with, and its `ETag`. While nothing is typed it is what is stored now. */
  from: T;
  /** What stood there when one began, also after a refusal. */
  first: T;
  /** Somebody has saved something else since one began. Say so beside what is typed, with what is stored now, until it is saved or given up. */
  isOther: boolean;
  /**
   * What a save sends of the fields: only what somebody has changed, and never what the form happened to show when it opened. What a colleague has
   * changed beside that stays theirs, also after a refusal.
   */
  changes: <F extends Partial<T>>(mine: F) => Partial<F>;
  /**
   * After a save that didn't go. When it was refused because somebody was faster, and theirs has come and shows, the next save goes on from
   * theirs, and puts one's own in its place.
   */
  refused: (error: unknown) => void;
}

/** A version counts by the part that is the record's. */
const written = (one: unknown): string =>
  JSON.stringify(one, (name, value) => (/etag$/i.test(name) && typeof value === "string" ? recordOf(value) : value)) ??
  "";
const isSame = (one: unknown, other: unknown): boolean => written(one) === written(other);

/** `const { from, isOther, refused } = useBegun(text !== null, { note: stored.Note, etag: stored.ETag })`. `now`: small, and with the version. */
export function useBegun<T>(isTyping: boolean, now: T): Begun<T> {
  const [begun, setBegun] = useState<{ from: T; first: T } | null>(null);
  const [isRefused, setRefused] = useState(false);
  if (isTyping && (begun === null || (isRefused && !isSame(begun.from, now)))) {
    setBegun({ from: now, first: begun?.first ?? now });
    setRefused(false);
  } else if (!isTyping && (begun !== null || isRefused)) {
    setBegun(null);
    setRefused(false);
  }
  return {
    from: isTyping && begun ? begun.from : now,
    first: isTyping && begun ? begun.first : now,
    isOther: isTyping && begun !== null && !isSame(begun.first, now),
    changes: (mine) => {
      const first: Partial<T> = (isTyping && begun ? begun.first : now) ?? {};
      return Object.fromEntries(
        Object.entries(mine).filter(([field, value]) => !isSame(value, first[field as keyof T])),
      ) as Partial<typeof mine>;
    },
    refused: (error) => {
      if (error instanceof ApiError && [404, 409, 412].includes(error.status)) setRefused(true);
    },
  };
}

/** As the API says it with 412, for what the page finds out by itself because the API takes no version there. */
export const changedElsewhere = new ApiError({ type: "", title: "", status: 412, code: "changed_elsewhere" }, null);

/** Beside what is typed. */
export const otherText = (stored?: string | null): string =>
  `Someone else changed this just now.${stored === undefined ? "" : ` Stored now: ${stored || "nothing"}`}`;
