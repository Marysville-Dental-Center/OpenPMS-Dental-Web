// SPDX-License-Identifier: AGPL-3.0-or-later
// Versions of records (`ETag`). In the answer of a save the server writes that of the record alone, "x"; in a read that has more in it than the
// record, "x.y", where y is of the rest. Both are the same state of the record, and `If-Match` takes either.

/** Of the record alone, without quotes: also "W/" and the quotes may be there or not, in a header and in a body. What isn't a version stays. */
export const recordOf = (etag: string): string => /^(?:W\/)?"?([\w-]+)(?:\.[\w-]+)?"?$/.exec(etag)?.[1] ?? etag;

/** Whether a record is still as it was, for whoever asks "is it mine?": never compare the two as texts. None is the same as no other. */
export const isSameVersion = (one: string | null | undefined, other: string | null | undefined): boolean =>
  Boolean(one && other) && recordOf(one ?? "") === recordOf(other ?? "");
