// SPDX-License-Identifier: AGPL-3.0-or-later
// The tasks of an appointment (ApptTasks.cs, FormTasksForAppt.cs): which ones there are, and what its button Task does.
import type { Schemas } from "../../api/types";

type Row = Pick<Schemas["TaskViewTask"], "Task">;

export type Step = { kind: "new" } | { kind: "open"; number: number } | { kind: "list" };

/**
 * A practice may want one open task for an appointment at most. Then the one that is open opens, and of several one chooses. Those that are
 * done don't count: a new one begins.
 */
export function stepFor(tasks: readonly Row[], allowsMultiple: boolean): Step {
  if (allowsMultiple) return { kind: "new" };
  const open = tasks.filter(({ Task }) => Task.TaskStatus !== "Done");
  if (open.length > 1) return { kind: "list" };
  const number = open[0]?.Task.TaskNum;
  return number ? { kind: "open", number } : { kind: "new" };
}
