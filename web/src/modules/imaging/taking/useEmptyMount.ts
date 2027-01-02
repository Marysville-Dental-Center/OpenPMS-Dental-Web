// SPDX-License-Identifier: AGPL-3.0-or-later
// A mount that was made for a series is taken back when nothing came into it, or the list would fill with empty ones. After the Windows app's
// ControlImages.Acquire.cs (DeleteEmptyMountAfterSession) and CaptureSessionLauncher.cs (IsMountStillEmpty). The API looks once more, and
// refuses when anything lies in it.
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../../../api/client";
import { useSave } from "../../../app/saving";
import { listOf, viewOf } from "../changes/shown";
import type { View } from "./slots";
import type { Told } from "./told";

/** Gives whether it is gone. `why`: no series has begun with it. */
export function useTakeBackMount(patNum: number): (mountNum: number, why?: string) => Promise<boolean> {
  const { save } = useSave("discardMount");
  const own = useRef(save);
  own.current = save;
  return useCallback(
    async (MountNum, why) => {
      const Body = why
        ? { Reason: "SessionRefused" as const, Text: why.slice(0, 1000) }
        : { Reason: "SessionEmpty" as const };
      const saved = await own.current(
        { Path: { MountNum }, Body },
        { screens: [listOf(patNum)], deletes: [viewOf({ patNum, mountNum: MountNum })] },
      );
      return saved.ok || (saved.error instanceof ApiError && saved.error.status === 404);
    },
    [patNum],
  );
}

/** Nothing came, and nothing may still come: no image that waits for a person, none that the sensor's software may hold. */
export const isLeftEmpty = ({ now, isNow, images, held }: Told, view: View | undefined): boolean =>
  isNow &&
  (now?.Is === "Over" || now?.Is === "NotBegun") &&
  images.length === 0 &&
  held.length === 0 &&
  view?.Documents.length === 0;

/** Once the series is over. `mountNum`: only of a mount that was made for it. Gives whether it is gone. */
export function useEmptyMount(patNum: number, mountNum: number | null, told: Told, view: View | undefined): boolean {
  const takeBack = useTakeBackMount(patNum);
  const [isGone, setGone] = useState(false);
  const isAsked = useRef(false);
  const isEmpty = mountNum !== null && isLeftEmpty(told, view);
  useEffect(() => {
    if (!isEmpty || isAsked.current || mountNum === null) return;
    isAsked.current = true;
    // Is it refused or the answer lost, the mount stands in the list as before, and somebody can delete it there.
    void takeBack(mountNum).then(setGone);
  }, [isEmpty, mountNum, takeBack]);
  return isGone;
}
