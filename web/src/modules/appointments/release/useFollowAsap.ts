// SPDX-License-Identifier: AGPL-3.0-or-later
// ASAP is one thing: at a planned appointment, and as the urgency of its release to staff. Where the one was changed, the other follows.
import { useCallback } from "react";
import { ask as read } from "../../../api/client";
import { useSave } from "../../../app/saving";
import { isOpen, urgencyAfter } from "./rules";

/** Gives back for how many the release still says something else. */
export function useFollowAsap(): (AptNums: readonly number[], asap: boolean) => Promise<number> {
  const { save } = useSave("updateSchedulingRelease");
  return useCallback(
    async (AptNums, asap) => {
      let count = 0;
      for (const PlannedAptNum of AptNums) {
        try {
          const { data } = await read("listSchedulingReleases", { Query: { PlannedAptNum } });
          const open = data.Items.find((one) => one.Mode === "StaffSchedule" && isOpen(one));
          const Urgency = urgencyAfter(asap, open?.Preferences?.Urgency);
          if (!open || Urgency === (open.Preferences?.Urgency ?? "Routine")) continue;
          const Path = { ReleaseNum: open.ReleaseNum };
          const { etag } = await read("getSchedulingRelease", { Path });
          const saved = await save({ Path, Body: { Preferences: { ...open.Preferences, Urgency } } }, { etag });
          if (!saved.ok) count += 1;
        } catch {
          count += 1;
        }
      }
      return count;
    },
    [save],
  );
}
