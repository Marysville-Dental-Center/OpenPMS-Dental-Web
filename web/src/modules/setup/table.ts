// SPDX-License-Identifier: AGPL-3.0-or-later
// The plain saves of a list of settings whose rows come with the practice's lists: a row is read for its version, saved, and the list read
// again. What differs from list to list are the names of the operations.
import { ask } from "../../api/client";
import type { Operations } from "../../api/types";
import type { ListName } from "../../app/lists";
import { type Saved, useSave } from "../../app/saving";
import { faultText, useListsAgain, versionFor, versionShown } from "./asking";

type Name = keyof Operations;

export interface Table<Key extends string> {
  /** The lists that are read again after a save. */
  lists: readonly ListName[];
  /** The number of a row, by its name in the address too. */
  key: Key;
  get: Name;
  create: Name;
  update: Name;
  /** Left out where a row is only hidden: then `remove` is never called. */
  remove?: Name;
}

type Send = (inputs: object, options?: { etag?: string | null }) => Promise<Saved<Name>>;
type Read<Row> = (name: Name, inputs: object) => Promise<{ data: Row; etag: string | null }>;

/** `save(row, change)`, without a row for a new one; `remove(row)`. Nothing when it went well, otherwise what is wrong. */
export function useTable<Key extends string, Row extends { [Name in Key]?: number }>(table: Table<Key>) {
  const again = useListsAgain();
  // Each is an operation of a table with the same form; the names are checked where the table is written down.
  const create = useSave(table.create) as unknown as { save: Send; isSaving: boolean };
  const update = useSave(table.update) as unknown as { save: Send; isSaving: boolean };
  const erase = useSave(table.remove ?? table.update) as unknown as { save: Send; isSaving: boolean };
  const read = ask as unknown as Read<Row>;
  const inputsOf = (row: Row) => ({ Path: { [table.key]: row[table.key] } });
  const end = (saved: Saved<Name>): string | null => {
    if (!saved.ok) return faultText(saved.error);
    again(...table.lists);
    return null;
  };
  return {
    isSaving: create.isSaving || update.isSaving || erase.isSaving,
    save: async (row: Row | undefined, Body: object): Promise<string | null> => {
      if (!row) return end(await create.save({ Body }));
      if (Object.keys(Body).length === 0) return null;
      const { etag, fault } = await versionFor(() => read(table.get, inputsOf(row)), row, Body);
      if (fault) {
        again(...table.lists);
        return fault;
      }
      return end(await update.save({ ...inputsOf(row), Body }, { etag }));
    },
    remove: async (row: Row): Promise<string | null> => {
      const { etag, fault } = await versionShown(() => read(table.get, inputsOf(row)), row);
      if (fault) again(...table.lists);
      return fault ?? end(await erase.save(inputsOf(row), { etag }));
    },
  };
}

/** Only what differs from the row as it is shown. */
export const changed = <Draft extends object>(draft: Draft, row: Partial<Draft>): Partial<Draft> =>
  Object.fromEntries(
    Object.entries(draft).filter(
      ([name, value]) => JSON.stringify(value ?? null) !== JSON.stringify(row[name as keyof Draft] ?? null),
    ),
  ) as Partial<Draft>;
