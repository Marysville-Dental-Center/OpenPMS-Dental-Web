// SPDX-License-Identifier: AGPL-3.0-or-later
// The procedures by priority: each group with the priority's own name, its color and its sums, in the place of the rows "Subtotal".
import type { Lists } from "./lists";
import { type Amounts, type ProcedureRow, sumOf } from "./rows";

export interface PriorityGroup {
  key: string;
  /** What "Schedule" and "Set Priority" of the group are about. null: none, or one that is no definition any more. */
  Priority: number | null;
  /** As the practice calls it, never a word of ours. */
  title: string;
  /** #rrggbb, as the practice chose it, for a mark. Letters in it go through `readableInk`. */
  color: string | undefined;
  rows: readonly ProcedureRow[];
  sum: Amounts;
}

/** The words of the list Set Priority. */
export const noPriority = "no priority";

/**
 * Rows that follow each other with one priority. A saved plan stays in the order in which it was saved, so there a priority can come twice.
 */
export function groupsOf(rows: readonly ProcedureRow[], lists: Lists): readonly PriorityGroup[] {
  const groups: { Priority: number | null; rows: ProcedureRow[] }[] = [];
  for (const row of rows) {
    const Priority = row.Priority !== null && lists.priorities.has(row.Priority) ? row.Priority : null;
    const last = groups.at(-1);
    if (last && last.Priority === Priority) last.rows.push(row);
    else groups.push({ Priority, rows: [row] });
  }
  return groups.map(({ Priority, rows: own }) => {
    const priority = lists.priorities.get(Priority ?? 0);
    return {
      key: `${Priority ?? 0} ${own[0]?.key}`,
      Priority,
      title: priority?.name || noPriority,
      color: priority?.color,
      rows: own,
      sum: sumOf(own),
    };
  });
}
