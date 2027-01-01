// SPDX-License-Identifier: AGPL-3.0-or-later
// From another page to the book, with the panel that looks for a time beside it.
import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
import { useOpenPanel } from "../../../app/panels";
import type { Day } from "../../../ui/dates";

const book = "/appointments/book";

/** `findTime(AptNum)`: for one that is on the pinboard. The book opens at `day`, or where it would open anyway. */
export function useFindTime(): (AptNum: number, day?: Day | null) => void {
  const { history } = useRouter();
  const openPanel = useOpenPanel();
  return useCallback(
    (AptNum, day = null) => {
      // A panel belongs to the page on which it opens, and the way there takes a moment. Whoever goes somewhere else instead gets none.
      const stop = history.subscribe(({ location }) => {
        stop();
        if (location.pathname === book) void openPanel("appointment-search", { AptNum });
      });
      history.push(day ? `${book}?date=${day}` : book);
    },
    [history, openPanel],
  );
}
