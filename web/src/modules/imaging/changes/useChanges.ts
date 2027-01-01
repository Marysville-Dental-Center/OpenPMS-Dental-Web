// SPDX-License-Identifier: AGPL-3.0-or-later
// Everything that changes the image or the mount that is open. Each change is saved by itself and at once, and can be taken back as long as it
// is open. Whether the person may do it, the buttons say beforehand (rights.ts).
import { useCallback } from "react";
import { useKeys } from "../../../ui/keys";
import type { Opened } from "./shown";
import { useDrawn } from "./useDrawn";
import { useLie } from "./useLie";
import { useLook } from "./useLook";
import { useSlots } from "./useSlots";
import { useTurns } from "./useTurns";

/** The component that uses it gets a `key` for each image and mount, as the steps belong to one. */
export function useChanges(opened: Opened) {
  const turns = useTurns(opened);
  const { look, lookOfAll } = useLook(turns);
  const { change, lie, prepareWindow } = useLie(turns);
  const slots = useSlots(turns, { change });
  const drawn = useDrawn(turns);
  const { steps, walk, isSaving } = turns;
  const undo = useCallback(() => void walk("back"), [walk]);
  const redo = useCallback(() => void walk("again"), [walk]);
  const [canUndo, canRedo] = [steps.done.length > 0, steps.undone.length > 0];
  useKeys([
    ...(canUndo ? [{ keys: "Ctrl+Z", does: `Undo: ${steps.done[0]?.does}`, run: undo }] : []),
    ...(canRedo ? [{ keys: "Ctrl+Y", does: `Redo: ${steps.undone[0]?.does}`, run: redo }] : []),
  ]);

  return { look, lookOfAll, lie, prepareWindow, ...slots, ...drawn, undo, redo, canUndo, canRedo, isSaving };
}
