// SPDX-License-Identifier: AGPL-3.0-or-later
// The full picture of an image while a part of the page needs it.
import { type QueryClient, queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import type { Schemas } from "../../api/types";
import type { Size } from "./layout";
import { type FullPicture, loadFull } from "./pictures";
import { useLoaded } from "./useLoaded";

/** An image as `getDocumentView` and `getMountView` give it. */
export type Shown = Pick<Schemas["DocumentShown"], "Document" | "ETag" | "Adjustments" | "IsNoteFile">;

/** So long a picture stays after the last part of the page that needs it, in milliseconds: the step from one image to the next. */
const STEP = 5_000;

const versionOf = ({ ETag, Adjustments }: Shown) => `${ETag} ${JSON.stringify(Adjustments)}`;

/** For one that is fetched ahead, and its place in memory: by the number and the version of its document, so that it can't show as another's. */
export function fullPicture(shown: Shown) {
  const docNum = shown.Document.DocNum ?? 0;
  return queryOptions({
    queryKey: ["full picture", docNum, versionOf(shown)],
    // It isn't given up when the page changes, as the next page mostly is the one that wants it.
    queryFn: () => loadFull(docNum, { background: true }),
    gcTime: STEP,
    retry: false,
    // Comparing millions of points would only take time.
    structuralSharing: false,
  });
}

/**
 * Somebody opens an image. The server is asked each time, as it enters who opens what and may say no. A picture that is still in memory shows
 * only once the server has said that it is the one.
 */
async function open(memory: QueryClient, shown: Shown, signal: AbortSignal, background: boolean, before?: FullPicture) {
  const { queryKey } = fullPicture(shown);
  const isAhead = memory.getQueryCache().find({ queryKey, exact: true, fetchStatus: "fetching" });
  await isAhead?.promise?.catch(() => {});
  signal.throwIfAborted();
  const have = memory.getQueryData<FullPicture>(queryKey) ?? before;
  const picture = await loadFull(shown.Document.DocNum ?? 0, { signal, background }, have);
  memory.setQueryData(queryKey, picture);
  return picture;
}

const sizeOf = (picture: FullPicture): Size => (picture.is === "gray" ? picture.image : picture.picture);

/** How many pixels the open image has, as it was taken. Null until it is there. Nothing is asked for here. */
export function useOpenSize(shown: Shown): Size | null {
  // stays: its key has the version of its document.
  const { data } = useQuery({ ...fullPicture(shown), enabled: false });
  // Another look is read anew, and has as many.
  const [last, setLast] = useState<Size | null>(null);
  const size = data ? sizeOf(data) : last;
  if (size && (size.width !== last?.width || size.height !== last.height))
    setLast({ width: size.width, height: size.height });
  return last;
}

/** For the one part of a page that shows the image. It gets a `key` for each image. */
export function useOpened(shown: Shown) {
  const memory = useQueryClient();
  // stays: as long as it shows; its key has the version of its document.
  useQuery({ ...fullPicture(shown), enabled: false });
  /** The one that shows. Another look is another version of the image, but its samples are the same, so they aren't sent again. */
  const last = useRef<FullPicture>(undefined);
  // A colleague who writes a note makes another version of it too. The image stays meanwhile, and so does the place one looks at.
  return useLoaded(
    async (signal) => {
      const picture = await open(memory, shown, signal, last.current !== undefined, last.current);
      last.current = picture;
      return picture;
    },
    versionOf(shown),
    { keepsLast: true },
  );
}
