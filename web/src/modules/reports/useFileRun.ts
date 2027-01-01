// SPDX-License-Identifier: AGPL-3.0-or-later
// Runs a report whose answer becomes a file, when somebody presses for it and not by itself: each run hands out patients' data.
import { useEffect, useRef, useState } from "react";
import { currentSession } from "../../api/client";
import { troubleOf } from "../../app/problems";
import { NoReport, type Run, type RunRequest, runReport } from "./run";

export function useFileRun(report: string) {
  const [state, setState] = useState<{ words?: string; error?: string }>({});
  const ending = useRef<AbortController>(undefined);
  useEffect(() => () => ending.current?.abort(), []);

  /** The report with all its rows; nothing when it was stopped or went wrong, or somebody else has signed in meanwhile. */
  const run = async (body: RunRequest): Promise<Run | null> => {
    ending.current?.abort();
    const control = new AbortController();
    ending.current = control;
    const began = currentSession();
    setState({ words: "Running the report" });
    try {
      const made = await runReport(report, body, control.signal, (words) => {
        if (!control.signal.aborted) setState({ words });
      });
      if (control.signal.aborted || currentSession() !== began) return null;
      setState({});
      return made;
    } catch (error) {
      if (control.signal.aborted) return null;
      const { title, text } = error instanceof NoReport ? error : troubleOf(error);
      setState({ error: [title, text].filter(Boolean).join(". ") });
      return null;
    }
  };
  const stop = () => {
    ending.current?.abort();
    setState({});
  };
  return { ...state, run, stop };
}
