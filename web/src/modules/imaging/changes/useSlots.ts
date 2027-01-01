// SPDX-License-Identifier: AGPL-3.0-or-later
// Moves images in a mount.
import { useCallback } from "react";
import type { Schemas } from "../../../api/types";
import { useSave } from "../../../app/saving";
import * as mounts from "./mounts";
import { inRow, type Outcome } from "./steps";
import type { useLie } from "./useLie";
import { goneImage, type Turns } from "./useTurns";

type Result<T> = { ok: true; data: T } | { ok: false; error: unknown };

export function useSlots(
  { memory, view, list, inTurn, refused, addStep, forget }: Turns,
  { change }: Pick<ReturnType<typeof useLie>, "change">,
) {
  const { save: savePlace } = useSave("placeMountImage");
  const { save: saveDrop } = useSave("dropImageIntoMount");
  const { save: saveOut } = useSave("takeImageOutOfMount");
  const { save: saveSplit } = useSave("splitMount");
  const { save: saveDelete } = useSave("deleteDocument");
  const place = useCallback(
    async (gesture: mounts.Gesture): Promise<Outcome> => {
      const mount = memory.mount();
      const body = mount && mounts.placeOf(mount, gesture);
      if (!mount || !body) return "changed";
      const saved = await savePlace(
        { Path: { MountNum: mount.Mount.MountNum ?? 0 }, Body: body },
        { screens: [view, list] },
      );
      if (!saved.ok) return refused(saved.error);
      // The mount as it is now came with the answer, as a rule.
      if (memory.mount() === mount) await memory.readAgain();
      return "done";
    },
    [list, memory, refused, savePlace, view],
  );
  const move = useCallback(
    (gesture: mounts.Gesture) =>
      inTurn(async () => {
        const before = memory.mount();
        // Dropped where it was.
        if (!before || !mounts.placeOf(before, gesture)) return false;
        const other = gesture.does === "move" ? mounts.imageAt(before, gesture.slot)?.Document.DocNum : undefined;
        const concerned = [gesture.docNum, ...(other ? [other] : [])];
        const were = mounts.placesOf(before, concerned);
        if ((await place(gesture)) !== "done") return false;
        const placesNow = () => mounts.placesOf(memory.mount() ?? before, concerned);
        const are = placesNow();
        const images = concerned.flatMap((docNum) => mounts.imageIn(before, docNum)?.Document ?? []);
        addStep({
          does: gesture.does === "unmount" ? "Unmount" : "Move",
          again: async () => (mounts.areSamePlaces(placesNow(), were) ? place(gesture) : "changed"),
          back: async () => {
            if (!mounts.areSamePlaces(placesNow(), are)) return "changed";
            const outcome = await place(mounts.wayBack(were, gesture.docNum, other ?? null));
            if (outcome !== "done") return outcome;
            const repairs = images.flatMap((image) => {
              const docNum = image.DocNum ?? 0;
              const now = memory.image(docNum)?.Document ?? image;
              return mounts.repairs(image, now).map((one) => () => change(docNum, one));
            });
            // It is back in its slot, but not as it was there.
            return (await inRow(repairs)) === "done" ? "done" : "half";
          },
        });
        return true;
      }),
    [change, inTurn, addStep, memory, place],
  );

  /** What concerns the mount and has no way back: the page asks before, and says after it what was done. */
  const without = useCallback(
    <T>(send: (path: { Path: { MountNum: number } }, mount: Schemas["MountView"]) => Promise<Result<T>>) =>
      inTurn(async (): Promise<T | null> => {
        const mount = memory.mount();
        if (!mount) return null;
        const saved = await send({ Path: { MountNum: mount.Mount.MountNum ?? 0 } }, mount);
        if (!saved.ok) {
          refused(saved.error);
          return null;
        }
        forget();
        if (memory.mount() === mount) await memory.readAgain();
        return saved.data;
      }),
    [forget, inTurn, memory, refused],
  );
  /** An image of the list, into a slot or, without one, beside the others. */
  const drop = useCallback(
    (Document: Schemas["ImageSeen"], slot: number | null) =>
      without((path, mount) => {
        const there = slot === null ? undefined : mounts.imageAt(mount, slot);
        const Body = { Document, MountItemNum: slot, InSlot: there ? mounts.seen(there) : null };
        return saveDrop({ ...path, Body }, { screens: [view, list] });
      }),
    [list, saveDrop, view, without],
  );
  /** Into the list, as an image by itself. */
  const takeOut = useCallback(
    (docNum: number) =>
      without(async (path, mount) => {
        const image = mounts.imageIn(mount, docNum);
        if (!image) return { ok: false, error: goneImage };
        return saveOut({ ...path, Body: { Document: mounts.seen(image) } }, { screens: [view, list] });
      }),
    [list, saveOut, view, without],
  );
  /** For good, with its file. Only an unmounted one: a slot is emptied before. */
  const remove = useCallback(
    (docNum: number) =>
      without(async (_path, mount) => {
        const image = mounts.imageIn(mount, docNum);
        if (!image) return { ok: false, error: goneImage };
        const inputs = { Path: { DocNum: docNum } };
        const saved = await saveDelete(inputs, { etag: image.ETag, screens: [view, list] });
        return saved.ok ? { ok: true, data: docNum } : saved;
      }),
    [list, saveDelete, view, without],
  );
  /** The mount is gone then, as a rule, so the list shows first. */
  const split = useCallback(
    () =>
      without((path, mount) =>
        saveSplit({ ...path, Body: { Documents: mount.Documents.map(mounts.seen) } }, { screens: [list] }),
      ),
    [list, saveSplit, without],
  );

  return { move, drop, takeOut, remove, split };
}
