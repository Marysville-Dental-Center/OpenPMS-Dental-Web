// SPDX-License-Identifier: AGPL-3.0-or-later
// Moves images in a mount.
import { useCallback } from "react";
import { ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useSave } from "../../../app/saving";
import * as mounts from "./mounts";
import { inRow, type Outcome } from "./steps";
import type { useLie } from "./useLie";
import { goneImage, type Turns } from "./useTurns";

type Shown = Schemas["DocumentShown"];
type Result<T> = { ok: true; data: T } | { ok: false; error: unknown };

export function useSlots(
  { memory, view, list, inTurn, refused, addStep, forget }: Turns,
  { change }: Pick<ReturnType<typeof useLie>, "change">,
) {
  const { save: savePlace } = useSave("placeMountImage");
  const { save: saveDrop } = useSave("dropImageIntoMount");
  const { save: saveDocument } = useSave("updateDocument");
  const { save: saveOut } = useSave("takeImageOutOfMount");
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
  /**
   * An image of the list, into a slot or, without one, beside the others. Back: out of the mount, with what it had before, and the image that
   * was in the slot is there again. Only while nobody has changed it or moved one of them.
   */
  const drop = useCallback(
    (before: Shown, slot: number | null) =>
      inTurn(async () => {
        const docNum = before.Document.DocNum ?? 0;
        const first = memory.mount();
        if (!first) return false;
        const path = { Path: { MountNum: first.Mount.MountNum ?? 0 } };
        const there = slot === null ? undefined : mounts.imageAt(first, slot);
        const other = there?.Document.DocNum;
        const concerned = [docNum, ...(other ? [other] : [])];
        const places = () => mounts.placesOf(memory.mount() ?? first, concerned);
        const put = async (image: Shown): Promise<Outcome> => {
          const now = memory.mount();
          const inSlot = now && slot !== null ? mounts.imageAt(now, slot) : undefined;
          const Body = {
            Document: mounts.seen(image),
            MountItemNum: slot,
            InSlot: inSlot ? mounts.seen(inSlot) : null,
          };
          const saved = await saveDrop({ ...path, Body }, { screens: [view, list] });
          if (!saved.ok) return refused(saved.error);
          if (memory.mount() === now) await memory.readAgain();
          return "done";
        };
        if ((await put(before)) !== "done") return false;
        const left = memory.image(docNum);
        const are = places();
        if (!left) return true;

        const outAgain = async (image: Shown): Promise<Outcome> => {
          const now = memory.mount();
          const saved = await saveOut({ ...path, Body: { Document: mounts.seen(image) } }, { screens: [view, list] });
          if (!saved.ok) return refused(saved.error);
          if (memory.mount() === now) await memory.readAgain();
          return "done";
        };
        const asItWas = async (): Promise<Outcome> => {
          try {
            const { data: now } = await ask("getDocumentView", { Path: { DocNum: docNum } });
            if (now.Place || now.Document.PatNum !== before.Document.PatNum) return refused(goneImage);
            const body = mounts.asBefore(before.Document, now.Document);
            if (!body) return "done";
            const saved = await saveDocument(
              { Path: { DocNum: docNum }, Body: body },
              { etag: now.ETag, screens: [list] },
            );
            return saved.ok ? "done" : refused(saved.error);
          } catch (error) {
            return refused(error);
          }
        };
        addStep({
          does: "Move from the list",
          back: async () => {
            const now = memory.image(docNum);
            if (!now || !mounts.areSamePlaces(places(), are) || !mounts.isSameImage(left.Document, now.Document))
              return "changed";
            const repairs = async (): Promise<Outcome> => {
              const image = there && memory.image(other ?? 0)?.Document;
              if (!image) return "done";
              return inRow(mounts.repairs(there.Document, image).map((one) => () => change(other ?? 0, one)));
            };
            return inRow([
              () => outAgain(now),
              asItWas,
              ...(other && slot !== null ? [() => place({ does: "move", docNum: other, slot }), repairs] : []),
            ]);
          },
          again: async () => {
            const now = memory.mount();
            if (!now || (slot !== null && mounts.imageAt(now, slot)?.Document.DocNum !== other)) return "changed";
            try {
              const { data: image } = await ask("getDocumentView", { Path: { DocNum: docNum } });
              if (image.Place || !mounts.isSameImage(before.Document, image.Document)) return "changed";
              return await put(image);
            } catch (error) {
              return refused(error);
            }
          },
        });
        return true;
      }),
    [addStep, change, inTurn, list, memory, place, refused, saveDocument, saveDrop, saveOut, view],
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
  /** For good, with its file. A slot stays, and is empty. */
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
  return { move, drop, takeOut, remove };
}
