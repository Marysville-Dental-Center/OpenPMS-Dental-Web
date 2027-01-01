// SPDX-License-Identifier: AGPL-3.0-or-later
// What the merges have in common: the lists they choose from, how often a record is used, and what the server has after a lost answer.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { ask } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import type { ListName, ListRows } from "../../../app/lists";
import type { Saved } from "../../../app/saving";
import type { Done, Found, Result, Side } from "./Merge";
import { type Pickable, RowField } from "./RowField";

/** One side whose record is chosen from a list that is here as a whole. */
export function sideOf(
  label: string,
  rows: readonly Pickable[],
  value: number | null,
  onChange: (num: number | null) => void,
  show: (num: number) => Side["record"],
): Side {
  const isThere = rows.some(({ num }) => num === value);
  return {
    field: (isFixed) => <RowField label={label} rows={rows} value={value} readOnly={isFixed} onChange={onChange} />,
    record: value !== null && isThere ? show(value) : undefined,
  };
}

/** The names of the fields that have another value. Spaces around a text say nothing. */
export function differing<Row>(
  from: Row | undefined,
  into: Row | undefined,
  fields: readonly (readonly [name: string, value: (row: Row) => unknown])[],
): readonly string[] {
  if (!from || !into) return [];
  const plain = (value: unknown) => (typeof value === "string" ? value.trim() : (value ?? null));
  return fields.filter(([, value]) => plain(value(from)) !== plain(value(into))).map(([name]) => name);
}

export const countOf = (count: number, one: string, many = `${one}s`): string =>
  count === 1 ? `1 ${one}` : `${new Intl.NumberFormat("en-US").format(count)} ${many}`;

type Use = Schemas["RecordUseKind"];

/** How often a record is used, as counts alone: no patient is named. */
export function useUses(
  Kind: Operations["listRecordUses"]["Query"]["Kind"],
  Num: number | null,
): { counts: Readonly<Partial<Record<Use, number>>> | undefined; error: unknown; refetch: () => void } {
  const { data, error, refetch } = useApi(
    "listRecordUses",
    { Query: { Kind, Limit: 0, ...(Num && { Num }) } },
    { isOn: Num !== null, old: { types: ["patient.*", "medicationpat.*", "refattach.*", "inssub.*", "insplan.*"] } },
  );
  const counts = data && Object.fromEntries(data.data.Uses.map(({ Use, Count }) => [Use, Count]));
  return { counts: Num === null ? undefined : counts, error, refetch: () => void refetch() };
}

/** The list as the server has it now, not as it is in memory. */
export async function rowsNow<Name extends ListName>(name: Name): Promise<readonly ListRows[Name][]> {
  const { data } = await ask("getReferenceData", { Query: { Lists: [name] } });
  return (data.Items.find(({ Name }) => Name === name)?.Rows ?? []) as unknown as readonly ListRows[Name][];
}

/** For what is deleted by the merge, as its last step: as long as it is there, the merge isn't done. */
export const foundByAbsence = (isThere: boolean, name: string): Found =>
  isThere
    ? { isMerged: false, text: `${name} is still there on the server.` }
    : { isMerged: true, text: `${name} isn't there any more on the server, so it was merged.` };

/** The same for what is hidden or marked as deleted at the end. */
export const foundByMark = (isMarked: boolean, wasMarked: boolean, name: string, mark: string): Found =>
  wasMarked
    ? { isMerged: null, text: `${name} was ${mark} before, so the list can't tell. Look at what used it.` }
    : isMarked
      ? { isMerged: true, text: `${name} is ${mark} on the server now, so it was merged.` }
      : { isMerged: false, text: `${name} isn't ${mark} on the server.` };

export const resultOf = <Name extends keyof Operations>(
  saved: Saved<Name>,
  done: (data: Operations[Name]["Answer"]) => Done,
): Result => (saved.ok ? { ok: true, done: done(saved.data) } : saved);

/** One's own merge has changed the list. What others change the stream says. */
export function useListAgain(): (name: ListName) => void {
  const memory = useQueryClient();
  return useCallback((name) => void memory.invalidateQueries({ queryKey: ["getReferenceData", name] }), [memory]);
}
