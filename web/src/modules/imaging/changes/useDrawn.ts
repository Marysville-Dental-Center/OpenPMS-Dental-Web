// SPDX-License-Identifier: AGPL-3.0-or-later
// Saves what is drawn.
import { useCallback, useRef } from "react";
import { ask } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import { type Saved, useSave } from "../../../app/saving";
import { type Draft, type Drawing, type NewDrawing, scaleIn } from "./drawings";
import type { Outcome } from "./steps";
import { isGone, isOld, type Turns } from "./useTurns";

/** Kept now, or somebody has set one meanwhile, which counts then. */
export type KeptScale = "kept" | "another" | "refused";

export function useDrawn({ memory, view, inTurn, refused, doStep, forget }: Turns) {
  const { save: addDrawing } = useSave("createImageDraw");
  /** After a lost answer the image is read again, which says whether it has a scale. */
  const { save: addScale } = useSave("createImageDraw", { hasOwnRule: true, isAside: true });
  const { save: changeDrawing } = useSave("updateImageDraw");
  const { save: eraseDrawing } = useSave("deleteImageDraw");
  const { save: saveNoFindings } = useSave("deleteImageAnalysis");
  /** A drawing that was erased and comes back has another number. The steps before know it by the old one. */
  const renamed = useRef(new Map<number, number>());
  const numberNow = useCallback((number: number) => {
    let now = number;
    for (let next = renamed.current.get(now); next !== undefined; next = renamed.current.get(now)) now = next;
    return now;
  }, []);

  const create = useCallback(
    async (drawing: NewDrawing): Promise<Saved<"createImageDraw">> => {
      const saved = await addDrawing({ Body: drawing });
      if (saved.ok)
        memory.putDrawings((all) => [
          // The new scale takes the place of the old one.
          ...all.filter(
            (one) =>
              // The list may have been read again meanwhile and have it already.
              one.ImageDrawNum !== saved.data.ImageDrawNum &&
              (one.DrawType !== "ScaleValue" || drawing.DrawType !== "ScaleValue"),
          ),
          saved.data,
        ]);
      return saved;
    },
    [addDrawing, memory],
  );
  /** Its version comes only with the drawing itself. What it must still be is what the person saw. */
  const readDrawing = useCallback(
    async (number: number, seen: Partial<Drawing>): Promise<{ etag: string | null } | "changed" | "refused"> => {
      try {
        const { data, etag } = await ask("getImageDraw", { Path: { ImageDrawNum: number } });
        const names = Object.keys(seen) as (keyof Operations["getImageDraw"]["Answer"])[];
        return names.every((one) => data[one] === seen[one]) ? { etag } : "changed";
      } catch (error) {
        return isGone(error) ? "changed" : refused(error);
      }
    },
    [refused],
  );
  const rewrite = useCallback(
    async (number: number, from: Partial<Drawing>, to: Partial<Drawing>): Promise<Outcome | Drawing> => {
      const now = numberNow(number);
      const read = await readDrawing(now, from);
      if (typeof read === "string") return read;
      const saved = await changeDrawing({ Path: { ImageDrawNum: now }, Body: to }, read);
      if (!saved.ok) return isOld(saved.error) ? "changed" : refused(saved.error);
      memory.putDrawings((all) => all.map((one) => (one.ImageDrawNum === now ? { ...one, ...saved.data } : one)));
      return saved.data;
    },
    [changeDrawing, memory, numberNow, readDrawing, refused],
  );
  const erase = useCallback(
    async (number: number, from: Partial<Drawing>): Promise<Outcome> => {
      const now = numberNow(number);
      const read = await readDrawing(now, from);
      if (typeof read === "string") return read;
      const saved = await eraseDrawing({ Path: { ImageDrawNum: now } }, read);
      if (!saved.ok) return isOld(saved.error) ? "changed" : refused(saved.error);
      memory.putDrawings((all) => all.filter((one) => one.ImageDrawNum !== now));
      return "done";
    },
    [eraseDrawing, memory, numberNow, readDrawing, refused],
  );
  const draw = useCallback(
    (draft: Draft, does: string) => {
      if ("change" in draft) {
        const number = draft.change.ImageDrawNum ?? 0;
        const before = Object.fromEntries(
          Object.keys(draft.to).map((field) => [field, draft.change[field as keyof Drawing]]),
        ) as Partial<Drawing>;
        let seen = before;
        const put = async (to: Partial<Drawing>): Promise<Outcome> => {
          const now = await rewrite(number, seen, to);
          if (typeof now === "string") return now;
          // As the server has written it.
          seen = Object.fromEntries(Object.keys(to).map((field) => [field, now[field as keyof Drawing]]));
          return "done";
        };
        return doStep({ does, again: () => put(draft.to), back: () => put(before) });
      }
      const drawing = "add" in draft ? draft.add : newOf(draft.erase);
      let seen = shapeOf(drawing);
      let number = "erase" in draft ? (draft.erase.ImageDrawNum ?? 0) : 0;
      const appear = async (): Promise<Outcome> => {
        const saved = await create(drawing);
        if (!saved.ok) return refused(saved.error);
        const made = saved.data.ImageDrawNum ?? 0;
        seen = shapeOf(saved.data);
        if (number) renamed.current.set(numberNow(number), made);
        else number = made;
        return "done";
      };
      const vanish = () => erase(number, seen);
      return doStep("add" in draft ? { does, again: appear, back: vanish } : { does, again: vanish, back: appear });
    },
    [create, doStep, erase, numberNow, refused, rewrite],
  );

  /** "Delete annotations": all that the image analysis has found on the image. There is no way back, as the service would have to be asked again. */
  const deleteFindings = useCallback(
    (docNum: number) =>
      inTurn(async () => {
        // The version asked for is that of the analysis, which the page never reads, and not the document's. Who agreed means all that was found.
        const saved = await saveNoFindings({ Path: { DocNum: docNum } }, { etag: "*", screens: [view] });
        if (!saved.ok) {
          refused(saved.error);
          return false;
        }
        forget();
        return true;
      }),
    [forget, inTurn, refused, saveNoFindings, view],
  );

  /**
   * Who measures the first time on an image without a scale of its own stores the practice's usual one with it, so that the image is measured the
   * same when that changes. It isn't a step that one takes back. A second scale would take the place of the first, so what the image has now is
   * read before, and one that somebody has set stays.
   */
  const keepUsualScale = useCallback(
    (docNum: number, scale: string) =>
      inTurn(async (): Promise<KeptScale> => {
        if (scaleIn(memory.drawings())) return "another";
        try {
          const { data } = await ask("getDocumentView", { Path: { DocNum: docNum } });
          if (hasScale(data)) {
            memory.putDrawings(() => [...data.Drawings]);
            return "another";
          }
        } catch {
          return "refused";
        }
        const saved = await addScale({ Body: { DocNum: docNum, DrawType: "ScaleValue", DrawingSegment: scale } });
        if (saved.ok) {
          memory.putDrawings((all) => [...all.filter((one) => one.DrawType !== "ScaleValue"), saved.data]);
          return "kept";
        }
        // Somebody may have been faster, or the answer was lost: what is stored now counts.
        await memory.readAgain();
        return scaleIn(memory.drawings()) ? "another" : "refused";
      }),
    [addScale, inTurn, memory],
  );

  return { draw, deleteFindings, keepUsualScale };
}

const hasScale = ({ Drawings }: Schemas["DocumentView"]) => scaleIn(Drawings) !== undefined;

/** What is compared, and sent for a drawing that comes back. */
const shapeOf = ({ DrawingSegment, DrawText, ColorDraw }: Partial<Drawing>): Partial<Drawing> => ({
  ...(DrawingSegment !== undefined && { DrawingSegment }),
  ...(DrawText !== undefined && { DrawText }),
  ...(ColorDraw !== undefined && { ColorDraw }),
});
const newOf = (drawing: Drawing): NewDrawing => {
  const { ImageDrawNum: _number, Finding: _finding, DocNum, MountNum, DrawType = "Line", ...rest } = drawing;
  return { ...rest, DrawType, ...(MountNum ? { MountNum } : { DocNum: DocNum ?? 0 }) };
};
