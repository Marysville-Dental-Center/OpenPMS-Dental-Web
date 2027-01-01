// SPDX-License-Identifier: AGPL-3.0-or-later
// Runs a report: asks, waits for the run, fetches every page of its rows, and ends a run that nobody waits for any more (ReportRuns of the
// Windows app).
import { useEffect, useRef, useState } from "react";
import { ApiError, api } from "../../api/client";
import type { Schemas } from "../../api/types";

export type Run = Schemas["ReportRun"];
export type RunRequest = Omit<Schemas["ReportRunRequest"], "Wait">;

/** So long the server holds one question while the report runs, in seconds. Short, so that there is soon something to tell. */
const wait = 2;
/** A run whose result went before all its rows were here is made again, so often in all. */
const mostRuns = 3;

/** Why there is no report, in words for the person. */
export class NoReport extends Error {
  override readonly name = "NoReport";
  constructor(
    readonly title: string,
    readonly text: string,
  ) {
    super(title);
  }
}

const shorter = "Choose a shorter period, or fewer clinics or providers, and run it again.";

function failed({ Error: error }: Run): NoReport {
  if (error?.Code === "timed_out") return new NoReport("The report took too long and was stopped", shorter);
  if (error?.Code === "too_large") {
    const rows = error.RowCount === null ? "" : ` (${error.RowCount.toLocaleString("en-US")})`;
    return new NoReport(`The report has too many rows${rows}`, shorter);
  }
  return new NoReport("The report could not be made", "Try again. If it stays, tell whoever looks after the server.");
}

const sleep = (milliseconds: number, signal: AbortSignal): Promise<void> =>
  new Promise((done, stopped) => {
    signal.throwIfAborted();
    const stop = () => {
      clearTimeout(timer);
      stopped(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      done();
    }, milliseconds);
    signal.addEventListener("abort", stop, { once: true });
  });

const waitingWords = (ahead: number | null): string =>
  ahead ? `Waiting for other reports to finish. Ahead of this one: ${ahead}` : "Waiting for other reports to finish";

/** With too many of one's own under way, it asks again until one of them has ended. */
async function begin(
  Report: string,
  body: RunRequest,
  signal: AbortSignal,
  tell: (words: string) => void,
): Promise<Run> {
  for (;;) {
    try {
      return await api("runReport", { Path: { Report }, Body: { ...body, Wait: wait } }, { signal });
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== "too_many_runs") throw error;
      tell(waitingWords(null));
      await sleep(Math.min(Math.max(error.after ?? 5, 1), 30) * 1000, signal);
    }
  }
}

/** Every table whole. A page that doesn't go on is an answer that can't be used, and no endless question. */
async function withAllRows(run: Run, signal: AbortSignal, tell: (words: string) => void): Promise<Run> {
  const total = run.Tables.reduce((sum, table) => sum + table.Count, 0);
  let done = run.Tables.reduce((sum, table) => sum + table.Rows.length, 0);
  const Tables = [];
  for (const table of run.Tables) {
    const Rows = [...table.Rows];
    let next = table.RowsNext;
    while (next !== null) {
      tell(`Fetching the rows: ${done.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}`);
      const page = await api(
        "listReportRunRows",
        { Path: { RunId: run.RunId }, Query: { Table: table.Key, After: next } },
        { signal },
      );
      if (next !== Rows.length || page.Rows.length === 0) throw new Error(`The rows of ${table.Key} don't go on.`);
      for (const row of page.Rows) Rows.push(row);
      done += page.Rows.length;
      next = page.RowsNext;
    }
    Tables.push({ ...table, Rows, RowsNext: null });
  }
  return { ...run, Tables };
}

async function once(report: string, body: RunRequest, signal: AbortSignal, tell: (words: string) => void) {
  let run = await begin(report, body, signal, tell);
  const { RunId } = run;
  try {
    while (run.State === "Queued" || run.State === "Running") {
      tell(run.State === "Queued" ? waitingWords(run.Ahead) : "Running the report");
      await sleep(250, signal);
      run = await api("getReportRun", { Path: { RunId }, Query: { Wait: wait } }, { signal });
    }
    if (run.State === "Cancelled")
      throw new NoReport("The report was canceled", "You asked for the same one in another window. Run it again.");
    if (run.State !== "Succeeded") throw failed(run);
    return await withAllRows(run, signal, tell);
  } catch (error) {
    // Nobody waits for the answer. Without it the server ends the run by itself after two minutes.
    if (signal.aborted) void api("cancelReportRun", { Path: { RunId } }).catch(() => {});
    throw error;
  }
}

/** The report with all its rows. Rows of two runs are never put together. */
export async function runReport(
  report: string,
  body: RunRequest,
  signal: AbortSignal,
  tell: (words: string) => void = () => {},
): Promise<Run> {
  for (let runs = 1; ; runs++) {
    try {
      return await once(report, body, signal, tell);
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== "run_gone" || runs >= mostRuns) throw error;
    }
  }
}

export interface Running {
  /** The last one that came. It stays, paler, while the next is under way. */
  run: Run | undefined;
  /** What is going on, while it is. */
  words: string | undefined;
  error: unknown;
  again: () => void;
  stop: () => void;
  /** Reads a part of it again after a save, by what else is asked, and puts it in its place. */
  part: (more: Partial<RunRequest>, merge: (run: Run, part: Run) => Run) => void;
}

/** Runs it whenever something else is asked; `null`: nothing yet. */
export function useRun(report: string, body: RunRequest | null): Running {
  const asked = body && JSON.stringify(body);
  const [count, setCount] = useState(0);
  const [now, setNow] = useState<Pick<Running, "run" | "words" | "error">>({
    run: undefined,
    words: undefined,
    error: null,
  });
  const ending = useRef<AbortController>(undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `count` is the wish to run it once more
  useEffect(() => {
    if (asked === null) return;
    const control = new AbortController();
    ending.current = control;
    const isCurrent = () => !control.signal.aborted;
    setNow((before) => ({ run: before.run, words: "Running the report", error: null }));
    runReport(report, JSON.parse(asked), control.signal, (words) => {
      if (isCurrent()) setNow((before) => ({ ...before, words }));
    }).then(
      (run) => isCurrent() && setNow({ run, words: undefined, error: null }),
      (error) => isCurrent() && setNow({ run: undefined, words: undefined, error }),
    );
    return () => ending.current?.abort();
  }, [report, asked, count]);
  const again = () => setCount((before) => before + 1);
  return {
    ...now,
    again,
    part: (more, merge) => {
      // While the whole report is under way it would be older than what was saved.
      if (asked === null || !now.run || now.words) return again();
      const control = new AbortController();
      ending.current = control;
      const isCurrent = () => !control.signal.aborted;
      setNow((before) => ({ ...before, words: "Reading again what was saved" }));
      runReport(report, { ...JSON.parse(asked), ...more }, control.signal).then(
        (part) => isCurrent() && setNow(({ run }) => ({ run: run && merge(run, part), words: undefined, error: null })),
        (error) => isCurrent() && setNow({ run: undefined, words: undefined, error }),
      );
    },
    stop: () => {
      ending.current?.abort();
      setNow((before) => ({ run: before.run, words: undefined, error: null }));
    },
  };
}
