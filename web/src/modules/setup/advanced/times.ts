// SPDX-License-Identifier: AGPL-3.0-or-later
// Moments as the practice reads them.
import { useInPractice } from "../../../app/clock";
import { shortDate, timeText } from "../../../ui/dates";

export function useMoment(): (at: string | null | undefined) => string {
  const inPractice = useInPractice();
  return (at) => {
    if (!at) return "";
    const { day, minutes } = inPractice(at);
    return `${shortDate(day)} ${timeText(minutes)}`;
  };
}
