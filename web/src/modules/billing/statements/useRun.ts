// SPDX-License-Identifier: AGPL-3.0-or-later
// A run of the server is followed until it has ended, as long as the page is there. The run itself goes on without it.
import { useCallback, useEffect, useRef, useState } from "react";
import { ask } from "../../../api/client";
import { useSave } from "../../../app/saving";
import { isGoing, type Run } from "./run";

const pause = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
export const goesOn = "The run goes on. Look in the Billing List and in Print Batches.";

export function useRun(): {
  /** The newest word about it. */
  run: Run | null;
  /** Ends with the run as it ended; null when nobody is there any more. It throws when the server can't be reached. */
  follow: (started: Run) => Promise<Run | null>;
  stop: () => void;
} {
  const [run, setRun] = useState<Run | null>(null);
  const isHere = useRef(true);
  const { save } = useSave("cancelWorkflowRun", { hasOwnRule: true });
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
  const follow = useCallback(async (started: Run) => {
    let now = started;
    setRun(now);
    while (isGoing(now)) {
      await pause(1500);
      if (!isHere.current) return null;
      now = (await ask("getStatementRun", { Path: { RunNum: started.RunNum } }, { background: true })).data;
      if (isHere.current) setRun(now);
    }
    return now;
  }, []);
  const stop = useCallback(() => {
    if (run && isGoing(run)) void save({ Path: { RunNum: run.RunNum } });
  }, [run, save]);
  return { run, follow, stop };
}
