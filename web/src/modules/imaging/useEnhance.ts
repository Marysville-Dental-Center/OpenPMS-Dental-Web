// SPDX-License-Identifier: AGPL-3.0-or-later
// How the open image looks: as it is stored, or as somebody tries it while a slider moves. When it is let go it is saved, and the image shows
// what was chosen until the server has said yes or no. After a no it shows what is stored.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Schemas } from "../../api/types";
import { useRights } from "../../app/rights";
import { blockedText } from "../../ui/Button";
import type { GrayWindow, Levels } from "../../ui/image-viewer/window";
import { asTaken, isSameLook, type Look, levelsOf, lookOf, withLevels } from "./changes/look";
import { toEdit } from "./changes/rights";
import { useChanges } from "./changes/useChanges";

/** The component that uses it gets a `key` for each image. */
export function useEnhance(view: Schemas["DocumentView"], patNum: number) {
  const changes = useChanges({ patNum, docNum: view.Document.DocNum ?? 0 });
  return { ...changes, ...useLook(view, changes) };
}
export type Enhancing = ReturnType<typeof useEnhance>;

/** The same with what somebody else saves and takes back: of an image in a mount, the mount. */
export function useLook(
  { Document: document, Adjustments }: Pick<Schemas["DocumentShown"], "Document" | "Adjustments">,
  { look: saveLook, isSaving }: ReturnType<typeof useChanges>,
) {
  const { DocNum: docNum = 0, FileName } = document;
  const { missing } = useRights();
  const blocked = toEdit(missing, document);
  const isFixed = blockedText(blocked) !== undefined;

  const stored = useMemo(() => lookOf({ Document: document, Adjustments }), [document, Adjustments]);
  const [tried, setTried] = useState<Look | null>(null);
  const look = tried ?? stored;
  const [isOriginal, setOriginal] = useState(false);
  /** Counts what was tried, so that the answer to an older save doesn't take a newer look away. */
  const count = useRef(0);
  const choose = useCallback(
    async (to: Look, isSettled = true) => {
      if (isFixed) return;
      count.current += 1;
      const now = count.current;
      setTried(to);
      setOriginal(false);
      if (!isSettled) return;
      // Back where it was, and nothing is on its way: there is nothing to save or to take back.
      if (isSaving || !isSameLook(to, stored)) await saveLook(docNum, to);
      if (count.current === now) setTried(null);
    },
    [isFixed, isSaving, stored, saveLook, docNum],
  );

  // The sliders keep what was chosen, as not every pair of them comes back from its window unchanged.
  const [chosen, setChosen] = useState<{ levels: Levels; window: GrayWindow } | null>(null);
  const levels =
    chosen && chosen.window.min === look.window.min && chosen.window.max === look.window.max
      ? chosen.levels
      : levelsOf(look);
  const chooseLevels = (next: Partial<Levels>, isSettled: boolean) => {
    const all = { ...levels, ...next };
    const to = withLevels(look, all);
    setChosen({ levels: all, window: to.window });
    void choose(to, isSettled);
  };

  // ---- The image as it was taken, to compare: key O until the next click ----------------------------------------------------------------

  const toggleOriginal = useCallback(() => setOriginal((before) => !before), []);
  useEffect(() => {
    if (!isOriginal) return;
    const end = () => setOriginal(false);
    window.addEventListener("pointerdown", end, true);
    return () => window.removeEventListener("pointerdown", end, true);
  }, [isOriginal]);

  return {
    blocked,
    look,
    /** What the image shows, which is not always what is chosen. */
    shown: isOriginal ? asTaken(look, FileName) : look,
    choose,
    levels,
    chooseLevels,
    isOriginal,
    toggleOriginal,
  };
}
export type Looking = ReturnType<typeof useLook>;
