// SPDX-License-Identifier: AGPL-3.0-or-later
// Somebody else has the claim open: who, and how one gets it.

import type { Schemas } from "../../../api/types";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { wordsOf } from "./FinalizePayment";
import type { Hold } from "./useHold";

/** "2026-12-31T08:30:00-08:00" in the practice's own time. */
const clockOf = (time: string): string => {
  const [, hours = "", minutes = ""] = /T(\d\d):(\d\d)/.exec(time) ?? [];
  const hour = Number(hours);
  return hours ? `${hour % 12 || 12}:${minutes} ${hour < 12 ? "AM" : "PM"}` : "";
};

export function HoldBar({
  hold,
  onTake,
  onRelease,
}: {
  hold: Exclude<Hold, { is: "open" | "mine" }>;
  onTake: () => void;
  onRelease: (asked: Schemas["ClaimEditLockHolder"]) => Promise<unknown>;
}) {
  const ask = useAsk();
  const tell = useTell();
  const { may } = useRights();
  if (hold.is === "lost")
    return (
      <Bar kind="warning" actions={<Button onPress={onTake}>Edit now</Button>}>
        This claim is no longer held for you: an administrator released it, or the connection was away too long. What
        you typed and did not save still stands here to be copied.
      </Bar>
    );
  const name = hold.holder.UserName || "Somebody";
  if (hold.is === "free")
    return (
      <Bar kind="info" actions={<Button onPress={onTake}>Edit now</Button>}>
        {`${name} has closed this claim.`}
      </Bar>
    );
  const release = async () => {
    const isSure = await ask({
      title: `Take the claim from ${name}?`,
      text: "What they typed and did not save isn't saved then. Ask them first if you can.",
      yes: "Release",
      isDanger: true,
    });
    if (!isSure) return;
    try {
      await onRelease(hold.holder);
    } catch (error) {
      tell({ kind: "danger", text: wordsOf(error) });
    }
  };
  return (
    <Bar kind="warning" actions={may("SecurityAdmin") && <Button onPress={() => void release()}>Release</Button>}>
      {`${name} has this claim open since ${clockOf(hold.holder.DateTimeTaken)} (${hold.holder.ComputerName}). You can look at it, but not change it.`}
    </Bar>
  );
}
