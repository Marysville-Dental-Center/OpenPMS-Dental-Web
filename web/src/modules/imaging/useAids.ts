// SPDX-License-Identifier: AGPL-3.0-or-later
// The magnifying glass and the spotlight by their keys, as in the Windows app (ControlImageDisplay.cs, ProcessCmdKey). They stay on from one image
// to the next, and nothing of them is stored.
import { useState } from "react";
import { type AidsInUse, nextMagnifier } from "../../ui/image-viewer/aids";
import { useKeys } from "../../ui/keys";
import { remember, remembered } from "./remembered";

export function useAids(): AidsInUse {
  const [now, setNow] = useState(() => remembered().aids);
  const set = (change: Partial<typeof now>) => {
    const next = { ...remembered().aids, ...change };
    remember({ aids: next });
    setNow(next);
  };
  const onMagnifier = () => set({ magnifier: nextMagnifier(now.magnifier) });
  const onSpot = () => set({ hasSpot: !now.hasSpot });
  useKeys([
    { keys: "M", does: "Magnifier at the pointer: 2 times, 4 times, off", run: onMagnifier },
    { keys: "S", does: "Spotlight at the pointer: its grays spread. Ctrl with the wheel sizes it", run: onSpot },
  ]);
  return { ...now, onMagnifier, onSpot, onRadius: (radius) => set({ radius }) };
}
