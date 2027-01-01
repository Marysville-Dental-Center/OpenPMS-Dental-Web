// SPDX-License-Identifier: AGPL-3.0-or-later
// Save As Default: a form that began with the practice's defaults, and keeps what stands in it as the new ones. Only what somebody changed here is
// sent: what a colleague has changed in the meantime, and nobody here, stays theirs.
import { useState } from "react";
import { ApiError } from "../../api/client";
import type { Operations } from "../../api/types";
import type { Saved } from "../../app/saving";

export interface DefaultRow {
  PrefName?: string;
  ValueString?: string;
}
export interface DefaultChange {
  PrefName: string;
  ValueString: string;
  /** Null: there was none. */
  ValueOld: string | null;
}

const valueIn = (rows: readonly DefaultRow[], name: string) =>
  rows.find(({ PrefName }) => PrefName === name)?.ValueString ?? null;
const withValues = (rows: readonly DefaultRow[], values: readonly DefaultRow[]): DefaultRow[] => [
  ...rows.filter(({ PrefName }) => !values.some((one) => one.PrefName === PrefName)),
  ...values,
];

export interface AsDefault {
  /** As they were when the form began: compare with these. */
  begun: readonly DefaultRow[];
  /** The form was filled anew from these. */
  restart: (rows: readonly DefaultRow[]) => void;
  /** Some of it was filled anew. */
  take: (values: readonly DefaultRow[]) => void;
  /** Null: nothing was changed. When a colleague was faster it says so, and the next time one's own takes the place of theirs. */
  send: <Name extends keyof Operations>(
    items: readonly DefaultChange[],
    save: (items: DefaultChange[]) => Promise<Saved<Name>>,
  ) => Promise<Saved<Name> | null>;
}

/** `now`: the defaults as they are stored now, undefined while they load. */
export function useAsDefault(now: readonly DefaultRow[] | undefined): AsDefault {
  const [begun, setBegun] = useState(now);
  const [isRefused, setRefused] = useState(false);
  if (!begun && now) setBegun(now);
  return {
    begun: begun ?? [],
    restart: (rows) => {
      setBegun(rows);
      setRefused(false);
    },
    take: (values) => setBegun((rows) => withValues(rows ?? [], values)),
    send: async (items, save) => {
      if (items.length === 0) return null;
      const sent = items.map((one) => (isRefused ? { ...one, ValueOld: valueIn(now ?? [], one.PrefName) } : one));
      const saved = await save(sent);
      if (saved.ok) setBegun((rows) => withValues(rows ?? [], sent));
      const isElsewhere = !saved.ok && saved.error instanceof ApiError && saved.error.code === "changed_elsewhere";
      setRefused(isElsewhere);
      return saved;
    },
  };
}
