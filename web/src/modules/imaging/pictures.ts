// SPDX-License-Identifier: AGPL-3.0-or-later
// The pictures themselves. The small ones that the API keeps come from the API, all others from the web server, which makes them
// (docs/web-server.md, "Pictures"). None is kept, and none of these requests counts as somebody's use of the page.
import { ApiError, ask, currentSession, type ImageReason, readPicture } from "../../api/client";
import type { ViewerImage } from "../../ui/image-viewer/image";
import { readPixelForm } from "../../ui/image-viewer/pixelForm";
import type { ImageRow } from "./answers";
import type { MountPicture } from "./MountLayout";

/** `reason`: why somebody may see it who sees it outside of Imaging. */
export async function loadSmallOf(row: ImageRow, signal: AbortSignal, reason: ImageReason = {}): Promise<Blob | null> {
  const options = { signal, background: true };
  const { SheetDefNum: _, ...Query } = reason;
  try {
    const answer =
      row.MountNum === undefined
        ? await ask("getDocumentThumbnail", { Path: { DocNum: row.DocNum ?? 0 }, Query }, options)
        : await ask("getMountThumbnail", { Path: { MountNum: row.MountNum }, Query }, options);
    return answer.data;
  } catch (error) {
    if (error instanceof ApiError && error.code === "no_thumbnail") return null;
    throw error;
  }
}

/** Longest side, in points, of a picture in a mount and of the one that shows until the full image is there. */
const SMALL = 640;
/** The most that the web server gives of a picture with the look of its record. */
export const LARGEST = 4096;

/** So often a picture is asked for again while the web server has no place for it. */
const PATIENT = 5;

export interface Asking {
  signal?: AbortSignal;
  /** The page asks by itself, and nobody has opened the image. */
  background?: boolean;
  /** Why somebody may see it who isn't in Imaging: an image that is chosen for a sheet. */
  reason?: ImageReason | undefined;
}

/** A picture and the `ETag` with which the server says whether it still is the right one. */
export interface Smaller extends MountPicture {
  etag: string | null;
}

/** The whole image made smaller, with its brightness, contrast and filters, neither turned nor flipped nor cropped. */
export async function loadSmaller(
  docNum: number,
  asking: Asking,
  { longest = SMALL, before }: { longest?: number; before?: Smaller | undefined } = {},
): Promise<Smaller> {
  const began = currentSession();
  for (let tries = 1; ; tries++) {
    try {
      const answer = await getSmaller(docNum, longest, asking, before?.etag ?? null);
      if (answer.status === 304 && before) return before;
      const [width, height] = ["Width", "Height"].map((side) => Number(answer.headers.get(`Openpms-Image-${side}`)));
      if (!width || !height) throw new Error("The web server didn't say how large the image is.");
      return { file: await answer.blob(), width, height, etag: answer.headers.get("ETag") };
    } catch (error) {
      if (!(error instanceof ApiError && error.code === "busy" && tries <= PATIENT)) throw error;
      await new Promise((go) => setTimeout(go, (error.after ?? 1) * 1000));
      asking.signal?.throwIfAborted();
      // Never in the name of somebody else, who may have signed in meanwhile.
      if (currentSession() !== began) throw error;
    }
  }
}

async function getSmaller(
  docNum: number,
  longest: number,
  { signal, background, reason }: Asking,
  etag: string | null,
) {
  const headers = new Headers();
  const session = currentSession();
  if (session) headers.set("Openpms-Session", session.SessionId);
  if (background) headers.set("Openpms-Background", "true");
  if (etag) headers.set("If-None-Match", etag);
  const query = new URLSearchParams({ Longest: String(longest) });
  for (const [name, value] of Object.entries(reason ?? {})) if (value !== undefined) query.set(name, String(value));
  const answer = await fetch(`/app/images/${docNum}/Small?${query}`, {
    headers,
    ...(signal && { signal }),
    credentials: "same-origin",
    cache: "no-store",
  });
  if (answer.ok || answer.status === 304) return answer;
  const problem = await answer.json().catch(() => null);
  throw new ApiError(
    typeof problem?.code === "string"
      ? problem
      : { type: "about:blank", title: "The image can't be read.", status: answer.status, code: "no_problem" },
    answer.headers.get("Openpms-Request"),
    Number(answer.headers.get("Retry-After")) || null,
  );
}

/** As large as it comes. A gray image as its samples, one in color as a picture that is ready to be shown. */
export type FullPicture = { is: "gray"; image: ViewerImage; etag: string | null } | { is: "color"; picture: Smaller };

/** `before` is the picture that the page still has. It comes back when the server says that it is the right one. */
export async function loadFull(docNum: number, asking: Asking, before?: FullPicture): Promise<FullPicture> {
  try {
    const etag = before?.is === "gray" ? before.etag : null;
    const answer = await readPicture(docNum, {}, { ...asking, ...(etag && { ifNoneMatch: etag }) });
    if (answer.notModified && before) return before;
    return { is: "gray", image: readPixelForm(answer.data ?? new ArrayBuffer(0)), etag: answer.etag };
  } catch (error) {
    if (!(error instanceof ApiError && error.code === "not_gray")) throw error;
    // Not the file itself: it lacks the brightness, contrast and filters of the record, and the browser would turn it as the camera says,
    // which the record does already.
    const color = before?.is === "color" ? before.picture : undefined;
    return { is: "color", picture: await loadSmaller(docNum, asking, { longest: LARGEST, before: color }) };
  }
}
