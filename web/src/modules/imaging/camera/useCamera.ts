// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { currentSession, onSession } from "../../../api/client";
import { type Camera, cameras, openCamera, type Trouble, troubleWith } from "./device";

export type Now = { is: "starting" } | { is: "on"; camera: Camera } | { is: "trouble"; trouble: Trouble };

const onVisible = (tell: () => void) => {
  document.addEventListener("visibilitychange", tell);
  return () => document.removeEventListener("visibilitychange", tell);
};
const isSeen = () => document.visibilityState !== "hidden";
const isSignedIn = () => currentSession() !== null;

/**
 * The camera, as long as it is needed. It goes off as soon as it isn't, when another window or tab is before this one, and under the cover of a
 * sign-in. Which one of several was chosen is known only as long as the page is there.
 */
export function useCamera(isNeeded: boolean) {
  const [now, setNow] = useState<Now>({ is: "starting" });
  const [chosen, setChosen] = useState<string | null>(null);
  const [all, setAll] = useState<readonly { id: string; name: string }[]>([]);
  const [tries, setTries] = useState(0);
  const isThere = useSyncExternalStore(onVisible, isSeen);
  const isSomebody = useSyncExternalStore(onSession, isSignedIn);
  const isOn = isNeeded && isThere && isSomebody;

  // biome-ignore lint/correctness/useExhaustiveDependencies: another try is another beginning
  useEffect(() => {
    if (!isOn) return;
    let isOver = false;
    let open: Camera | null = null;
    const fail = (trouble: Trouble) => {
      if (!isOver) setNow({ is: "trouble", trouble });
    };
    setNow({ is: "starting" });
    openCamera(chosen).then(
      async (camera) => {
        if (isOver) {
          camera.stop();
          return;
        }
        open = camera;
        for (const track of camera.stream.getTracks())
          track.addEventListener("ended", () =>
            fail({ title: "The camera is gone", text: "Plug it in again, then press Retry." }),
          );
        setNow({ is: "on", camera });
        const found = await cameras();
        if (!isOver) setAll(found);
      },
      (error: unknown) => fail(troubleWith(error)),
    );
    return () => {
      isOver = true;
      open?.stop();
    };
  }, [isOn, chosen, tries]);

  const tryAgain = useCallback(() => setTries((before) => before + 1), []);
  return { now, all, choose: setChosen, tryAgain };
}
