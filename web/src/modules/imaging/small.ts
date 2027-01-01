// SPDX-License-Identifier: AGPL-3.0-or-later
// Small pictures that the API doesn't have yet. Whoever needs one first makes it, as the image looks now, and gives it to the API for everybody.
// After ImageFiles.cs (GetSmallPicture, MakeSmall, SendSmall), ImageHelper.cs (GetBitmapSquare) and ControlImageDisplay.cs (CreateMountThumbnail).
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { type Answer, ask, currentSession } from "../../api/client";
import type { Schemas } from "../../api/types";
import { fileKindOf, type ImageRow, keyOf } from "./answers";
import { listOf } from "./changes/shown";
import { asShown, type Item, isUnreadable } from "./out/asShown";
import { newSheet } from "./out/canvas";
import { type Asking, loadSmallOf } from "./pictures";

/** As large as the Windows app makes and shows them. */
export const SIDE = 100;
/** Drawn larger first, so that what is left of a cropped image is still sharp. */
const DRAWN = 4 * SIDE;

export const canBeMade = (row: ImageRow): boolean => row.MountNum !== undefined || fileKindOf(row) === "picture";

/** Of whose file no picture can be made. They aren't tried again until somebody signs in anew. */
const unreadable = new WeakMap<QueryClient, Set<string>>();

/** Asks for the small picture of a row, and makes one where there is none. */
export function useSmallPictures(patNum: number): (row: ImageRow, signal: AbortSignal) => Promise<Blob | null> {
  const memory = useQueryClient();
  return useCallback(
    async (row, signal) => {
      const there = row.HasSmallPicture === false ? null : await loadSmallOf(row, signal);
      if (there || !canBeMade(row)) return there;
      const given = unreadable.get(memory) ?? new Set();
      unreadable.set(memory, given);
      if (given.has(keyOf(row))) return null;
      try {
        return await inTurn(signal, async () => {
          // List and strip may both have waited for the same one. It comes anew then, as the list says that there is one.
          if (rowIn(memory, patNum, keyOf(row))?.HasSmallPicture && !row.HasSmallPicture) return null;
          const asking = { signal, background: true };
          const { item, etag } = await drawnFrom(row, asking);
          const file = await small(item, patNum, asking);
          signal.throwIfAborted();
          return (await keepSmall(memory, patNum, row, file, etag)) ? file : null;
        });
      } catch (error) {
        if (isUnreadable(error)) given.add(keyOf(row));
        // Nobody waits for it and nobody misses it: what kind it is stands there in words.
        return null;
      }
    },
    [memory, patNum],
  );
}

/** As the list has it now. */
export function rowIn(memory: QueryClient, patNum: number, key: string): ImageRow | undefined {
  const { name, inputs } = listOf(patNum);
  const list = memory.getQueryData<Answer<Schemas["ImagesModule"]>>([name, inputs])?.data;
  return list?.Images?.find((one) => keyOf(one) === key);
}

let last: Promise<unknown> = Promise.resolve();
/** One after another: a long list without small pictures shall not keep the image waiting that somebody has chosen. */
function inTurn<T>(signal: AbortSignal, does: () => Promise<T>): Promise<T> {
  const mine = last.then(() => {
    signal.throwIfAborted();
    return does();
  });
  last = mine.catch(() => {});
  return mine;
}

/** The record as it is now, with the version that the picture is made of. */
async function drawnFrom(row: ImageRow, asking: Asking): Promise<{ item: Item; etag: string }> {
  if (row.MountNum === undefined) {
    const { data } = await ask("getDocumentView", { Path: { DocNum: row.DocNum ?? 0 } }, asking);
    return { item: { is: "image", document: data.Document }, etag: data.ETag };
  }
  const { data } = await ask("getMountView", { Path: { MountNum: row.MountNum } }, asking);
  return { item: { is: "mount", mount: data }, etag: data.ETag };
}

/** In the middle of a black square. */
async function small(item: Item, patNum: number, asking: Asking): Promise<Blob> {
  const { sheet } = await asShown(item, patNum, { longest: DRAWN, asking });
  const scale = SIDE / Math.max(sheet.width, sheet.height);
  const [width, height] = [sheet.width * scale, sheet.height * scale];
  const square = newSheet(SIDE, SIDE);
  square.pen.fillStyle = "#000000";
  square.pen.fillRect(0, 0, SIDE, SIDE);
  square.pen.drawImage(sheet.pen.canvas, (SIDE - width) / 2, (SIDE - height) / 2, width, height);
  return square.toFile("image/jpeg");
}

const base64 = async (file: Blob): Promise<string> => {
  let text = "";
  for (const one of new Uint8Array(await file.arrayBuffer())) text += String.fromCharCode(one);
  return btoa(text);
};

/**
 * Gives it to the API, and the list learns that there is one now, since no event says so. False when it wasn't taken: the image may have
 * changed meanwhile, and a picture of how it looked before shows nowhere.
 */
export async function keepSmall(
  memory: QueryClient,
  patNum: number,
  row: ImageRow,
  file: Blob,
  ifMatch: string,
): Promise<boolean> {
  const began = currentSession();
  const Body = { Picture: await base64(file) };
  if (currentSession() !== began) return false;
  const options = { ifMatch, background: true };
  try {
    if (row.MountNum === undefined)
      await ask("saveDocumentThumbnail", { Path: { DocNum: row.DocNum ?? 0 }, Body }, options);
    else await ask("saveMountThumbnail", { Path: { MountNum: row.MountNum }, Body }, options);
  } catch {
    return false;
  }
  const { name, inputs } = listOf(patNum);
  const key = keyOf(row);
  const learned = { HasSmallPicture: true, SmallPictureVersion: `made of ${ifMatch}` };
  memory.setQueryData<Answer<Schemas["ImagesModule"]>>([name, inputs], (old) => {
    if (!old?.data.Images) return old;
    const Images = old.data.Images.map((one) => (keyOf(one) === key ? { ...one, ...learned } : one));
    // Without the version of the answer: no server has sent what is in memory now.
    return { ...old, etag: null, data: { ...old.data, Images } };
  });
  return true;
}
