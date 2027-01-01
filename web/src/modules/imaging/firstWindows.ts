// SPDX-License-Identifier: AGPL-3.0-or-later
// A DICOM image gets its first brightness and contrast once, from whoever has it first: as it comes in, or else as somebody opens it. After
// ImageStore.cs (GetFirstWindow, SetDicomImportFields) and DocumentSaves.cs (PrepareWindow, Adopt).
import { type Answer, ask, currentSession } from "../../api/client";
import type { Schemas } from "../../api/types";
import { firstWindow } from "../../ui/image-viewer/firstWindow";
import type { ViewerImage } from "../../ui/image-viewer/image";
import { isDicom } from "./changes/look";
import { loadFull } from "./pictures";

/** An upper end of 0 was never set. */
export const needsWindow = ({ FileName, WindowingMax }: Pick<Schemas["Document"], "FileName" | "WindowingMax">) =>
  isDicom(FileName) && !WindowingMax;

/** The server writes it only where there is none yet, so a colleague's stays. */
export function giveWindow(docNum: number, image: ViewerImage): Promise<Answer<Schemas["Document"]>> {
  const { min, max } = firstWindow(image);
  return ask(
    "prepareDocumentImage",
    { Path: { DocNum: docNum }, Body: { Window: { WindowingMin: min, WindowingMax: max } } },
    { background: true, idempotencyKey: crypto.randomUUID() },
  );
}

/**
 * For those that have just come in, one after another. Nobody waits for it. One that fails shows all its grays, and who opens it tries again.
 * True when any of them has got one.
 */
export async function giveWindows(docNums: readonly number[]): Promise<boolean> {
  const began = currentSession();
  let isAny = false;
  for (const docNum of docNums) {
    try {
      const picture = await loadFull(docNum, { background: true });
      // Never in the name of somebody who has signed in meanwhile.
      if (currentSession() !== began) return isAny;
      if (picture.is !== "gray") continue;
      await giveWindow(docNum, picture.image);
      isAny = true;
    } catch {
      if (currentSession() !== began) return isAny;
    }
  }
  return isAny;
}
