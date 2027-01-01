// SPDX-License-Identifier: AGPL-3.0-or-later
// The page opens the patient's chart first, as the Chart module does. Medical has the same file.
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { Operations } from "../../api/types";
import { useApi } from "../../app/data";

type Asked = Omit<Operations["getChartModule"], "Answer">;

/** The Chart itself is on the screen, and this page is about to take its place. */
function comesFromChart(memory: QueryClient, PatNum: number): boolean {
  return memory
    .getQueryCache()
    .findAll({ queryKey: ["getChartModule"], type: "active" })
    .some(({ queryKey, state }) => {
      const { Path, Query } = (queryKey[1] ?? {}) as Partial<Asked>;
      return (
        state.status === "success" && Path?.PatNum === PatNum && (Query?.Parts?.includes("ProgressNotes") ?? false)
      );
    });
}

/**
 * Once for each time that the page is entered with a patient; a page gives its component a `key` by the patient. Nothing else of the patient
 * is read before `isOpen`, and nothing at all when it is refused.
 */
export function useOpening(PatNum: number): { isOpen: boolean; error: unknown; retry: () => void } {
  const memory = useQueryClient();
  const [isOpen, setOpen] = useState(() => comesFromChart(memory, PatNum));
  const chart = useApi(
    "getChartModule",
    // The smallest part: what the page shows comes with its own read.
    { Path: { PatNum }, Query: { Parts: ["Specialty"] } },
    { opens: PatNum, isOn: !isOpen },
  );
  const isAnswered = chart.isSuccess && chart.isFetchedAfterMount && !chart.isFetching;
  useEffect(() => {
    if (isAnswered) setOpen(true);
  }, [isAnswered]);
  return { isOpen, error: isOpen ? null : chart.error, retry: () => void chart.refetch() };
}
