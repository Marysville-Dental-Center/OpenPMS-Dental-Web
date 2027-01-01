// SPDX-License-Identifier: AGPL-3.0-or-later
// The balances by age of all families, made new by a run of the server before a page that works with them. It is followed while the page is there.
import { useCallback, useEffect, useRef, useState } from "react";
import { ask } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useSave } from "../../app/saving";
import { useAsk } from "../../ui/Dialog";
import { shortDate, useToday } from "../../ui/dates";
import { wordsFor } from "./parts";

export type AgingRun = Schemas["AccountModuleAgingRun"];

const count = new Intl.NumberFormat("en-US");
export const isGoing = ({ State }: AgingRun): boolean => State === "Queued" || State === "Running";

export function agingText({ State, Waiting, FamiliesDone, FamiliesTotal }: AgingRun): string {
  if (State === "Queued" && Waiting?.trim()) return `Aging waits for the run of ${Waiting.trim()}`;
  if (FamiliesTotal <= 0) return "Calculating aging for all patients";
  return `Calculating aging: ${count.format(FamiliesDone)} of ${count.format(FamiliesTotal)} families`;
}

/** Empty when all went well. */
export function agingFailure({ State }: AgingRun): string {
  if (State === "Succeeded") return "";
  if (State === "PartlySucceeded")
    return "Aging finished, but some families could not be aged. The workflow's run shows which.";
  if (State === "Cancelled") return "The aging run was canceled.";
  if (State === "None") return "Aging has not run.";
  return "The aging run failed. The workflow's run shows why.";
}

const pause = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

export interface Aging {
  /** What it says while it runs. Null: it doesn't run. */
  progress: string | null;
  /** Why the balances may be old. */
  wrong: string | null;
  /** The day for which they were made last. */
  last: string | null;
  /** Once more today only after a question. */
  runAgain: () => Promise<void>;
}

/** Runs it when the page opens, unless it was done today. `onDone`: read the page's balances again. */
export function useAging(onDone: () => void, { isOn = true }: { isOn?: boolean } = {}): Aging {
  const today = useToday();
  const askPerson = useAsk();
  const { save } = useSave("runAging", { hasOwnRule: true });
  const [progress, setProgress] = useState<string | null>(isOn ? "Calculating aging for all patients" : null);
  const [wrong, setWrong] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const isHere = useRef(true);
  const isRunning = useRef(false);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);

  /** The run as it ended; null when it went wrong or nobody is there any more. */
  const run = useCallback(
    async (Force: boolean): Promise<AgingRun | null> => {
      if (isRunning.current) return null;
      isRunning.current = true;
      setWrong(null);
      setProgress("Calculating aging for all patients");
      try {
        const started = await save({ Body: { Force } });
        if (!started.ok) throw started.error;
        let now = started.data;
        while (isGoing(now)) {
          if (isHere.current) setProgress(agingText(now));
          await pause(1500);
          if (!isHere.current) return null;
          now = (await ask("getAgingRunProgress", {}, { background: true })).data;
        }
        if (!isHere.current) return null;
        setLast(now.DateLastAging ?? null);
        setWrong(agingFailure(now) || null);
        if (!now.AlreadyToday) done.current();
        return now;
      } catch (error) {
        if (isHere.current) setWrong(wordsFor(error));
        return null;
      } finally {
        isRunning.current = false;
        if (isHere.current) setProgress(null);
      }
    },
    [save],
  );

  const isOpened = useRef(false);
  useEffect(() => {
    if (!isOn || isOpened.current) return;
    isOpened.current = true;
    void run(false);
  }, [isOn, run]);

  const runAgain = async () => {
    const now = await run(false);
    if (!now?.AlreadyToday) return;
    const isSure = await askPerson({
      title: "Run aging again?",
      text: `Aging has already been calculated for ${shortDate(now.DateLastAging ?? today)} and does not normally need to run more than once per day.`,
      yes: "Run Aging",
    });
    if (isSure) await run(true);
  };
  return { progress, wrong, last, runAgain };
}
