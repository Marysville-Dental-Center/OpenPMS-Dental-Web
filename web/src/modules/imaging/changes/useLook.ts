// SPDX-License-Identifier: AGPL-3.0-or-later
// Saves brightness, contrast and filters.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { Schemas } from "../../../api/types";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import { adjustmentOf, adjustmentsOfAll, isSameLook, type Look, lookOf, refusedWords } from "./look";
import * as mounts from "./mounts";
import type { Outcome } from "./steps";
import type { Turns } from "./useTurns";

export function useLook({ memory, inTurn, refused, doStep, forget }: Turns) {
  const client = useQueryClient();
  const tell = useTell();
  const { save: saveLook } = useSave("saveImageAdjustments");
  const putLook = useCallback(
    async (docNum: number, from: Look, to: Look): Promise<Outcome> => {
      const image = memory.image(docNum);
      if (!image || !isSameLook(lookOf(image), from)) return "changed";
      const adjustment = adjustmentOf(docNum, from, to);
      if (!adjustment) return "done";
      const saved = await saveLook({ Body: { Items: [adjustment] } });
      if (!saved.ok) return refused(saved.error);
      const no = refusedWords(saved.data);
      if (no) {
        tell({ kind: "danger", text: no });
        await memory.readAgain();
        return "refused";
      }
      memory.putImage(docNum, ({ Document, Adjustments }) => ({
        Document: { ...Document, WindowingMin: to.window.min, WindowingMax: to.window.max },
        Adjustments: { ...Adjustments, ...to.filters },
      }));
      // The answer doesn't say the image's new version, and no screen comes with it.
      await memory.readAgain();
      return "done";
    },
    [memory, refused, saveLook, tell],
  );
  /** When a slider is let go, a box ticked, a preset chosen. */
  const look = useCallback(
    (docNum: number, to: Look, does = "Enhance") => {
      let from: Look | null = null;
      return doStep({
        does,
        again: async () => {
          const image = memory.image(docNum);
          from ??= image ? lookOf(image) : to;
          return putLook(docNum, from, to);
        },
        back: () => putLook(docNum, to, from ?? to),
      });
    },
    [doStep, memory, putLook],
  );
  /** "All in mount", after the question. There is no way back, as the images looked each another way. */
  const lookOfAll = useCallback(
    (to: Look, fileName: string | undefined, mount: Schemas["MountView"]) =>
      inTurn(async () => {
        const images = mounts.imagesInSlots(mount).map(({ Document }) => Document);
        const saved = await saveLook({ Body: { Items: adjustmentsOfAll(to, fileName, images) } });
        if (!saved.ok) {
          refused(saved.error);
          return false;
        }
        forget();
        const no = refusedWords(saved.data);
        tell(no ? { kind: "warning", text: no } : { kind: "done", text: `${images.length} images look like this one` });
        // Beside one of its images the mount is another read, which shows the next image too.
        void client.invalidateQueries({ queryKey: ["getMountView", { Path: { MountNum: mount.Mount.MountNum } }] });
        await memory.readAgain();
        return true;
      }),
    [client, inTurn, forget, memory, refused, saveLook, tell],
  );

  return { look, lookOfAll };
}
