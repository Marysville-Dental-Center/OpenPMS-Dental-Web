// SPDX-License-Identifier: AGPL-3.0-or-later
// What all changes of an open image or mount have in common: they are saved one after another, a refused one is told, and there is a way back.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useRef, useState } from "react";
import { ApiError } from "../../../api/client";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { isInDoubt, type Screen } from "../../../app/saving";
import { Memory, type Opened, viewOf } from "./shown";
import { go, NO_STEPS, type Step, withStep } from "./steps";

const OLD =
  "Someone else changed this just now. What you see now is the new state. Look at it, then make your change again.";
const CHANGED = "This was changed on another computer since, so nothing was taken back. You see it as it is now.";

/** For an image that was there when the page was read and isn't any longer. */
export const goneImage = new ApiError({ type: "", title: "", status: 412, code: "changed" }, null);

export const isGone = (error: unknown) => error instanceof ApiError && error.status === 404;
export const isOld = (error: unknown) => error instanceof ApiError && error.status === 412;

export function useTurns(opened: Opened) {
  const client = useQueryClient();
  const tell = useTell();
  const name = JSON.stringify(opened);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the same image or mount is the same, whoever made the object.
  const { memory, view, list } = useMemo(() => {
    // As the pages read it.
    const inputs = { Path: { PatNum: opened.patNum }, Query: { Parts: ["List" as const] } };
    const list: Screen = { name: "getImagesModule", inputs };
    return { memory: new Memory(client, opened), view: viewOf(opened), list };
  }, [client, name]);
  const [steps, setSteps] = useState(NO_STEPS);
  const latest = useRef(steps);
  const keep = useCallback((next: typeof steps) => {
    latest.current = next;
    setSteps(next);
  }, []);

  // ---- One after another ---------------------------------------------------------------------------------------------------------------

  const [waiting, setWaiting] = useState(0);
  const last = useRef<Promise<unknown>>(Promise.resolve());
  /** The next save needs the version that the last one made. */
  const inTurn = useCallback(<T>(task: () => Promise<T>): Promise<T> => {
    setWaiting((count) => count + 1);
    const run = last.current.then(task).finally(() => setWaiting((count) => count - 1));
    last.current = run.catch(() => {});
    return run;
  }, []);

  const refused = useCallback(
    (error: unknown): "refused" => {
      const { title, text } = troubleOf(error);
      tell({ kind: "danger", text: `${isInDoubt(error) ? "" : "Not saved. "}${title}. ${text}`.trim() });
      // What shows then is what is stored.
      void memory.readAgain();
      if (isGone(error)) void client.invalidateQueries({ queryKey: [list.name, list.inputs], exact: true });
      return "refused";
    },
    [client, list, memory, tell],
  );

  /** Does it, and keeps the way back. */
  const doStep = useCallback(
    (step: Step | null) =>
      inTurn(async () => {
        const outcome = step ? await step.again() : "done";
        if (step && outcome === "done") keep(withStep(latest.current, step));
        if (outcome === "changed") {
          tell({ kind: "warning", text: OLD });
          void memory.readAgain();
        }
        return outcome === "done";
      }),
    [inTurn, keep, memory, tell],
  );
  const walk = useCallback(
    (way: "back" | "again") =>
      inTurn(async () => {
        const { steps: after, outcome } = await go(latest.current, way);
        keep(after);
        if (outcome === "changed") {
          tell({ kind: "warning", text: CHANGED });
          void memory.readAgain();
        }
        // What was refused has been said. The next change begins with what is stored now.
        if (outcome === "half") await memory.readAgain();
      }),
    [inTurn, keep, memory, tell],
  );

  /** What was just done, for the way back. */
  const addStep = useCallback((step: Step) => keep(withStep(latest.current, step)), [keep]);
  /** After something that has no way back, what was before it has none either. */
  const forget = useCallback(() => keep(NO_STEPS), [keep]);

  return useMemo(
    () => ({ memory, view, list, steps, isSaving: waiting > 0, inTurn, refused, doStep, addStep, forget, walk }),
    [memory, view, list, steps, waiting, inTurn, refused, doStep, addStep, forget, walk],
  );
}
export type Turns = ReturnType<typeof useTurns>;
