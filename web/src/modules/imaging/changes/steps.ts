// SPDX-License-Identifier: AGPL-3.0-or-later
// Undo and Redo of what was done to one image or mount since it was opened.
import { currentSession } from "../../../api/client";

/**
 * `changed`: somebody else has changed it since, so nothing was done. `refused`: the server said no, or gave no answer. `half`: of several
 * saves the first are done and one was refused, so it is neither as it was before nor as it was after.
 */
export type Outcome = "done" | "refused" | "changed" | "half";

/** Saves that belong together, up to the first that isn't done, and no further than the sign-in with which they began. */
export async function inRow(saves: readonly (() => Promise<Outcome>)[]): Promise<Outcome> {
  const began = currentSession();
  for (const [at, save] of saves.entries()) {
    if (currentSession() !== began) return "half";
    const outcome = await save();
    if (outcome !== "done") return at > 0 ? "half" : outcome;
  }
  return "done";
}

export interface Step {
  /** "Rotate right". */
  does: string;
  back: () => Promise<Outcome>;
  again: () => Promise<Outcome>;
}

export interface Steps {
  /** The last one first. */
  done: readonly Step[];
  undone: readonly Step[];
}
export const NO_STEPS: Steps = { done: [], undone: [] };

/** What is new ends what could be done again. */
export const withStep = ({ done }: Steps, step: Step): Steps => ({ done: [step, ...done], undone: [] });

/** One step back or again. Refused, it can be tried once more; after another's change, or half done, none of them fits any longer. */
export async function go(steps: Steps, way: "back" | "again"): Promise<{ steps: Steps; outcome: Outcome | null }> {
  const [step, ...rest] = way === "back" ? steps.done : steps.undone;
  if (!step) return { steps, outcome: null };
  const outcome = await step[way]();
  if (outcome === "refused") return { steps, outcome };
  if (outcome === "changed" || outcome === "half") return { steps: NO_STEPS, outcome };
  const after =
    way === "back" ? { done: rest, undone: [step, ...steps.undone] } : { done: [step, ...steps.done], undone: rest };
  return { steps: after, outcome };
}
