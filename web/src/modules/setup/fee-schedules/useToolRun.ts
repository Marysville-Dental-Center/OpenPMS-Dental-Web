// SPDX-License-Identifier: AGPL-3.0-or-later
// A fee tool runs on the server, also when one leaves the page. This starts it, follows it to its end, and stops it.
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, ask } from "../../../api/client";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { useSave } from "../../../app/saving";
import { faultText } from "../asking";
import { isRunning, mostLines, type Run, type Start } from "./feeTools";

const pause = 1_500;
const wait = () => new Promise((done) => setTimeout(done, pause));

export interface ToolRun {
  kind: Start["Kind"] | null;
  run: Run | null;
  fault: string | null;
  isBusy: boolean;
  /** True when it came to its end. */
  start: (body: Start) => Promise<boolean>;
  stop: () => void;
}

export function useToolRun(): ToolRun {
  const { save } = useSave("startFeeToolRun");
  const { save: cancel } = useSave("cancelFeeToolRun");
  const saveAsking = useSaveAsking();
  const [now, setNow] = useState<Pick<ToolRun, "kind" | "run" | "fault" | "isBusy">>({
    kind: null,
    run: null,
    fault: null,
    isBusy: false,
  });
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);

  const follow = useCallback(async (kind: Start["Kind"], first: Run): Promise<Run> => {
    let run = first;
    while (isHere.current) {
      setNow({ kind, run, fault: null, isBusy: isRunning(run) });
      if (!isRunning(run)) break;
      await wait();
      run = (await ask("getFeeToolRun", { Path: { RunNum: run.RunNum } }, { background: true })).data;
    }
    return run;
  }, []);

  const start = useCallback(
    async (body: Start): Promise<boolean> => {
      setNow({ kind: body.Kind, run: null, fault: null, isBusy: true });
      const end = (fault: string | null) => {
        if (isHere.current) setNow((before) => ({ ...before, fault, isBusy: false }));
        return false;
      };
      const lines = body.Lines ?? [];
      // A file with more lines than one request takes goes in several runs, one after the other.
      for (let from = 0; from === 0 || from < lines.length; from += mostLines) {
        const some = { ...body, ...(body.Lines && { Lines: lines.slice(from, from + mostLines) }) };
        const { saved } = await saveAsking((Answers) => save({ Body: { ...some, Answers } }));
        if (!saved.ok) return end(isCancelled(saved.error) ? null : faultText(saved.error));
        try {
          const run = await follow(body.Kind, saved.data);
          if (run.State !== "Done") return false;
        } catch (error) {
          const more = error instanceof ApiError ? faultText(error) : "The server can't be reached.";
          return end(`${more} The tool goes on by itself.`);
        }
      }
      return true;
    },
    [save, saveAsking, follow],
  );
  const { run } = now;
  const stop = useCallback(() => {
    if (run) void cancel({ Path: { RunNum: run.RunNum } });
  }, [run, cancel]);
  return { ...now, start, stop };
}
