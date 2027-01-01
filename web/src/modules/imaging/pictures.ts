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

const NO_SIZE = "The web server didn't say how large the image is.";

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
  const answer = await whenThereIsRoom(asking, () =>
    getPicture(docNum, "Small", longest, asking, before?.etag ?? null),
  );
  if (answer.status === 304 && before) return before;
  const [width, height] = sizeIn(answer);
  if (!width || !height) throw new Error(NO_SIZE);
  return { file: await answer.blob(), width, height, etag: answer.headers.get("ETag") };
}

/** Every point of it, with its brightness, contrast and filters, for a file that leaves the program. `width` is null where it is the stored file itself. */
export async function loadWhole(
  docNum: number,
  asking: Asking,
): Promise<{ file: Blob; width: number | null; height: number | null }> {
  const answer = await whenThereIsRoom(asking, () => getPicture(docNum, "Whole", null, asking, null));
  const [width, height] = sizeIn(answer);
  return { file: await answer.blob(), width, height };
}

/** What the web server says of the real image. */
const sizeIn = (answer: Response) =>
  (["Width", "Height"] as const).map((side) => Number(answer.headers.get(`Openpms-Image-${side}`)) || null) as [
    number | null,
    number | null,
  ];

/** Asks again while the web server has no place for it. */
async function whenThereIsRoom<T>(asking: Asking, ask: () => Promise<T>): Promise<T> {
  const began = currentSession();
  for (let tries = 1; ; tries++) {
    try {
      return await ask();
    } catch (error) {
      if (!(error instanceof ApiError && error.code === "busy" && tries <= PATIENT)) throw error;
      await new Promise((go) => setTimeout(go, (error.after ?? 1) * 1000));
      asking.signal?.throwIfAborted();
      // Never in the name of somebody else, who may have signed in meanwhile.
      if (currentSession() !== began) throw error;
    }
  }
}

async function getPicture(
  docNum: number,
  which: "Small" | "Whole",
  longest: number | null,
  { signal, background, reason }: Asking,
  etag: string | null,
) {
  const headers = new Headers();
  const session = currentSession();
  if (session) headers.set("Openpms-Session", session.SessionId);
  if (background) headers.set("Openpms-Background", "true");
  if (etag) headers.set("If-None-Match", etag);
  const query = new URLSearchParams(longest === null ? {} : { Longest: String(longest) });
  for (const [name, value] of Object.entries(reason ?? {})) if (value !== undefined) query.set(name, String(value));
  const answer = await fetch(`/app/images/${docNum}/${which}?${query}`, {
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
  const had = before?.is === "color" ? before.picture.etag : before?.etag;
  const answer = await readPicture(docNum, { Colors: LARGEST }, { ...asking, ...(had && { ifNoneMatch: had }) });
  if (answer.notModified && before) return before;
  const { data = new ArrayBuffer(0), type, width, height, etag } = answer;
  // In color it isn't the file itself: that lacks the brightness, contrast and filters of the record, and the browser would turn it as the
  // camera says, which the record does already.
  if (type.startsWith("image/")) {
    if (!width || !height) throw new Error(NO_SIZE);
    return { is: "color", picture: { file: new Blob([data], { type }), width, height, etag } };
  }
  return { is: "gray", image: readPixelForm(data), etag };
}
