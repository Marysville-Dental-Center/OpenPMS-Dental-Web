// SPDX-License-Identifier: AGPL-3.0-or-later
// After many days have changed at once.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { wordsFor } from "../../app/form";
import { isInDoubt } from "../../app/saving";

/** The calendar and the book are read again, also after an answer that was lost: then they show what is there. */
export function useReread(): () => void {
  const memory = useQueryClient();
  return useCallback(() => {
    for (const name of ["getScheduleMonth", "getScheduleDay", "getAppointmentPeriod"])
      void memory.invalidateQueries({ queryKey: [name] });
  }, [memory]);
}

export const troubleText = (error: unknown): string =>
  isInDoubt(error)
    ? "The answer was lost, so it may have been done. The calendar is read again and shows what is there. Nothing is sent a second time."
    : wordsFor(error);
