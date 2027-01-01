// SPDX-License-Identifier: AGPL-3.0-or-later
// What somebody types over a stored row. When the row changes elsewhere meanwhile, nothing that was typed is lost.
import { useState } from "react";
import { ApiError } from "../../api/client";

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
    /** After a save that was refused because the row had changed. */
    goOnWith: (newer: Stored<Row>) => {
      setStored(newer);
      setDraft(typedOver(draft, before, draftOf(newer.data)));
    },
  };
}

/** The version that the save named is no longer the stored one. */
export const isChanged = (error: unknown): boolean => error instanceof ApiError && error.status === 412;
export const changedText =
  "Somebody else has changed this meanwhile. What you typed is still here: look at it, and save again.";
