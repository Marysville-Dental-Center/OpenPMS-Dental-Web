// SPDX-License-Identifier: AGPL-3.0-or-later
// The rows that the graphs of a tab are made of. Two graphs of the same kind share one run, over the days of both (DashboardCache).
import { useQueries, useQueryClient } from "@tanstack/react-query";
import type { Schemas } from "../../../api/types";
import { troubleOf } from "../../../app/problems";
import type { Day } from "../../../ui/dates";
import type { Range } from "../period";
import { NoReport, runReport } from "../run";
import { questionsOf, type ReportName } from "./series";
import type { Graph } from "./settings";

const key = "graph rows";

export interface Rows {
  table: Schemas["ReportTable"] | undefined;
  isLoading: boolean;
  /** Why it couldn't be read, in words. */
  fault: string | undefined;
}

export function useRows(graphs: readonly Graph[], today: Day) {
  const memory = useQueryClient();
  const questions = [...questionsOf(graphs, today)];
  // stays: a run is asked for anew by the person, and not by itself.
  const answers = useQueries({
    queries: questions.map(([report, { from, to }]: [ReportName, Range]) => ({
      queryKey: [key, report, from, to],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const { Tables } = await runReport(report, { DateFrom: from, DateTo: to }, signal);
        return Tables[0] ?? null;
      },
      // A run is asked for anew by the person, and not by itself.
      retry: false,
      structuralSharing: false,
    })),
  });
  const rows = new Map(
    questions.map(([report], at): [ReportName, Rows] => {
      const { data, error, isFetching } = answers[at] ?? {};
      const { title, text } = error instanceof NoReport ? error : error ? troubleOf(error) : { title: "", text: "" };
      return [
        report,
        {
          table: data ?? undefined,
          isLoading: isFetching ?? true,
          fault: error ? [title, text].filter(Boolean).join(". ") : undefined,
        },
      ];
    }),
  );
  return {
    rows,
    isLoading: answers.some(({ isFetching }) => isFetching),
    /** Reads all anew, or only those of one graph. */
    refresh: (reports?: readonly ReportName[]) =>
      void memory.invalidateQueries({
        predicate: ({ queryKey: [name, report] }) =>
          name === key && (!reports || reports.includes(report as ReportName)),
      }),
  };
}
