// SPDX-License-Identifier: AGPL-3.0-or-later
// Starts a run of charges on the server and follows it as long as the page is there. The run itself goes on without it.
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, ask } from "../../../api/client";
import { isCancelled } from "../../../app/questions";
import { isInDoubt, type Saved, useSave } from "../../../app/saving";
import { wordsFor } from "../parts";
import { isGoing, type Run, stoppedRun } from "./run";

type Start =
  | "runFinanceCharges"
  | "undoFinanceCharges"
  | "runLateCharges"
  | "undoLateCharges"
  | "runRepeatingCharges"
  | "runRecurringCharges";

const pause = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
/** So often it may fail to be read, one time after the other, before nobody waits any longer. */
const most = 20;
const notAnswering =
  "The server is not answering. The run goes on there: look at the accounts, or open this page again.";
export const maybeDeleted =
  "No answer came, so the charges may be being deleted now. Look at the accounts before you start again.";
const maybeMade = "No answer came, so the charges may be being made now. Look at the accounts before you start again.";

export interface ChargeRun {
  run: Run | null;
  /** From the first question until the run has ended. */
  isBusy: boolean;
  isStopping: boolean;
  wrong: string | null;
  /**
   * `steps` asks what has to be asked and sends; null: somebody said no. Nothing happens while another is under way. `maybe`: what it says
   * when nobody knows whether this one began.
   */
  begin: (steps: () => Promise<Saved<Start> | null>, maybe?: string) => Promise<Run | null>;
  /** Shows a run that is there already. */
  watch: (RunNum: number) => Promise<void>;
  stop: () => Promise<void>;
  clear: () => void;
}

/** `maybe`: what it says when nobody knows whether a run began. */
export function useChargeRun(maybe = maybeMade): ChargeRun {
  const [run, setRun] = useState<Run | null>(null);
  const [isBusy, setBusy] = useState(false);
  const [isStopping, setStopping] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const cancel = useSave("cancelWorkflowRun").save;
  const isHere = useRef(true);
  const isRunning = useRef(false);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);

  const read = useCallback(
    async (RunNum: number) => (await ask("getBillingChargeRun", { Path: { RunNum } }, { background: true })).data,
    [],
  );
  const follow = useCallback(
    async (started: Run): Promise<Run | null> => {
      let now = started;
      let failed = 0;
      setRun(now);
      while (isGoing(now)) {
        await pause(1500);
        if (!isHere.current) return null;
        try {
          now = await read(started.RunNum);
          failed = 0;
        } catch (error) {
          failed += 1;
          if (failed >= most || (error instanceof ApiError && error.status < 500)) {
            if (isHere.current) setWrong(notAnswering);
            return null;
          }
        }
        if (isHere.current) setRun(now);
      }
      return now;
    },
    [read],
  );
  const alone = useCallback(async <T>(work: () => Promise<T>): Promise<T | null> => {
    if (isRunning.current) return null;
    isRunning.current = true;
    setBusy(true);
    setWrong(null);
    try {
      return await work();
    } catch (error) {
      if (isHere.current) setWrong(wordsFor(error));
      return null;
    } finally {
      isRunning.current = false;
      if (isHere.current) {
        setBusy(false);
        setStopping(false);
      }
    }
  }, []);

  const begin: ChargeRun["begin"] = useCallback(
    (steps, maybeThis = maybe) =>
      alone(async () => {
        const saved = await steps();
        if (!saved) return null;
        if (saved.ok) return follow(saved.data);
        if (isCancelled(saved.error)) return null;
        // What stands there is of an earlier one.
        setRun(null);
        const before = stoppedRun(saved.error instanceof ApiError ? saved.error.problem : undefined);
        if (before !== null) {
          setWrong("Nothing new was started: an earlier run for this day did not get to its end.");
          setRun(await read(before));
          return null;
        }
        setWrong(isInDoubt(saved.error) ? maybeThis : wordsFor(saved.error));
        return null;
      }),
    [alone, follow, read, maybe],
  );
  const watch = useCallback(
    async (RunNum: number) => {
      await alone(async () => follow(await read(RunNum)));
    },
    [alone, follow, read],
  );
  const stop = useCallback(async () => {
    if (!run || !isGoing(run)) return;
    setStopping(true);
    const saved = await cancel({ Path: { RunNum: run.RunNum } });
    if (saved.ok || !isHere.current) return;
    setStopping(false);
    setWrong(wordsFor(saved.error));
  }, [run, cancel]);
  const clear = useCallback(() => {
    setRun(null);
    setWrong(null);
  }, []);
  return { run, isBusy, isStopping, wrong, begin, watch, stop, clear };
}
