// SPDX-License-Identifier: AGPL-3.0-or-later
// Moments as the practice reads them.
import { useCallback } from "react";
import { useInPractice } from "../../../app/clock";
import { shortDate, timeText } from "../../../ui/dates";

export function useMoment(): (at: string | null | undefined) => string {
  const inPractice = useInPractice();
  return useCallback(
    (at) => {
      if (!at) return "";
      const { day, minutes } = inPractice(at);
      return `${shortDate(day)} ${timeText(minutes)}`;
    },
    [inPractice],
  );
}
