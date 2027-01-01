// SPDX-License-Identifier: AGPL-3.0-or-later
// The pictures themselves. The small ones that the API keeps come from the API, all others from the web server, which makes them
// (docs/web-server.md, "Pictures"). None is kept, and none of these requests counts as somebody's use of the page.
import { ApiError, ask, currentSession, readPicture } from "../../api/client";
import type { ViewerImage } from "../../ui/image-viewer/image";
import { readPixelForm } from "../../ui/image-viewer/pixelForm";
import type { ImageRow } from "./answers";
import type { MountPicture } from "./MountLayout";

export async function loadSmallOf(row: ImageRow, signal: AbortSignal): Promise<Blob | null> {
  const options = { signal, background: true };
  try {
    const answer =
      row.MountNum === undefined
        ? await ask("getDocumentThumbnail", { Path: { DocNum: row.DocNum ?? 0 } }, options)
        : await ask("getMountThumbnail", { Path: { MountNum: row.MountNum } }, options);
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

/** The whole image made smaller, with its brightness, contrast and filters, neither turned nor flipped nor cropped. */
export async function loadSmaller(docNum: number, signal: AbortSignal, longest = SMALL): Promise<MountPicture> {
  const began = currentSession();
  for (let tries = 1; ; tries++) {
    try {
      return await getSmaller(docNum, signal, longest);
    } catch (error) {
      if (!(error instanceof ApiError && error.code === "busy" && tries <= PATIENT)) throw error;
      await new Promise((go) => setTimeout(go, (error.after ?? 1) * 1000));
      signal.throwIfAborted();
      // Never in the name of somebody else, who may have signed in meanwhile.
      if (currentSession() !== began) throw error;
    }
  }
}

async function getSmaller(docNum: number, signal: AbortSignal, longest: number): Promise<MountPicture> {
  const headers = new Headers({ "Openpms-Background": "true" });
  const session = currentSession();
  if (session) headers.set("Openpms-Session", session.SessionId);
  const answer = await fetch(`/app/images/${docNum}/Small?Longest=${longest}`, {
    headers,
    signal,
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!answer.ok) {
    const problem = await answer.json().catch(() => null);
    throw new ApiError(
      typeof problem?.code === "string"
        ? problem
        : { type: "about:blank", title: "The image can't be read.", status: answer.status, code: "no_problem" },
      answer.headers.get("Openpms-Request"),
      Number(answer.headers.get("Retry-After")) || null,
    );
  }
  const [width, height] = ["Width", "Height"].map((side) => Number(answer.headers.get(`Openpms-Image-${side}`)));
  if (!width || !height) throw new Error("The web server didn't say how large the image is.");
  return { file: await answer.blob(), width, height };
}

/** As large as it comes. A gray image as its samples, one in color as a picture that is ready to be shown. */
export type FullPicture = { is: "gray"; image: ViewerImage } | { is: "color"; picture: MountPicture };

export async function loadFull(docNum: number, signal: AbortSignal): Promise<FullPicture> {
  try {
    const { data } = await readPicture(docNum, {}, { signal, background: true });
    return { is: "gray", image: readPixelForm(data ?? new ArrayBuffer(0)) };
  } catch (error) {
    if (!(error instanceof ApiError && error.code === "not_gray")) throw error;
    // Not the file itself: it lacks the brightness, contrast and filters of the record, and the browser would turn it as the camera says,
    // which the record does already.
    return { is: "color", picture: await loadSmaller(docNum, signal, LARGEST) };
  }
}
