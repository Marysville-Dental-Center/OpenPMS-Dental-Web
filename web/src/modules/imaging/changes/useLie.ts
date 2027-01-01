// SPDX-License-Identifier: AGPL-3.0-or-later
// Saves how an image lies, and what else belongs to its document.
import { useCallback } from "react";
import type { Schemas } from "../../../api/types";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import type { ViewerImage } from "../../../ui/image-viewer/image";
import { giveWindow, needsWindow } from "../firstWindows";
import { cropOf, type Size } from "../layout";
import { isSameLie, type Lie, lieChange, lieOf, type Made, needsNewCrop, wayBack } from "./lie";
import { inRow, type Outcome } from "./steps";
import { goneImage, type Turns } from "./useTurns";

type Document = Schemas["Document"];
type DocumentChange = Schemas["DocumentChange"];
type Shown = Schemas["DocumentShown"];

export function useLie({ memory, view, list, inTurn, refused, addStep }: Turns) {
  const tell = useTell();
  const { save: saveDocument } = useSave("updateDocument");
  const { save: saveCrop } = useSave("prepareDocumentImage");
  const putDocument = useCallback(
    async (docNum: number, { data, etag }: { data: Document; etag: string | null }) => {
      const { Screen: _list, ...stored } = data as Document & { Screen?: unknown };
      memory.putImage(docNum, ({ Document, ETag }) => ({ Document: { ...Document, ...stored }, ETag: etag ?? ETag }));
      if (!etag) await memory.readAgain();
    },
    [memory],
  );
  const change = useCallback(
    async (docNum: number, body: DocumentChange): Promise<Outcome> => {
      const image = memory.image(docNum);
      if (!image) return refused(goneImage);
      const saved = await saveDocument(
        { Path: { DocNum: docNum }, Body: body },
        { etag: image.ETag, screens: [list, view] },
      );
      if (!saved.ok) return refused(saved.error);
      await putDocument(docNum, saved);
      return "done";
    },
    [list, memory, putDocument, refused, saveDocument, view],
  );
  /** Nobody changes the image with it, so it is no step: only the numbers of its crop are written as they are today. */
  const renewCrop = useCallback(
    async (image: Shown, size: Size): Promise<Outcome> => {
      const crop = needsNewCrop(image.Document) && cropOf(image.Document, size);
      if (!crop) return "done";
      const docNum = image.Document.DocNum ?? 0;
      const Crop = { CropX: crop.x, CropY: crop.y, CropW: crop.width, CropH: crop.height };
      const saved = await saveCrop({ Path: { DocNum: docNum }, Body: { Crop } });
      if (!saved.ok) return refused(saved.error);
      await putDocument(docNum, saved);
      return "done";
    },
    [putDocument, refused, saveCrop],
  );
  /** That of a DICOM image without one, from whoever opens it first. It is no step either, and what goes wrong is told to nobody. */
  const prepareWindow = useCallback(
    (docNum: number, pixels: ViewerImage) =>
      inTurn(async () => {
        const image = memory.image(docNum);
        if (!image || !needsWindow(image.Document)) return;
        const given = await giveWindow(docNum, pixels).catch(() => null);
        if (given) await putDocument(docNum, given);
      }),
    [inTurn, memory, putDocument],
  );
  const lie = useCallback(
    (docNum: number, make: (from: Lie) => Made, does: string, size: Size) => {
      const walkTo = async (start: Lie, changes: readonly DocumentChange[]): Promise<Outcome> => {
        const image = memory.image(docNum);
        if (!image || !isSameLie(lieOf(image.Document), start)) return "changed";
        return inRow(changes.map((one) => () => change(docNum, one)));
      };
      return inTurn(async () => {
        const image = memory.image(docNum);
        if (!image || (await renewCrop(image, size)) !== "done") return false;
        const from = lieOf(memory.image(docNum)?.Document ?? image.Document);
        const made = make(from);
        if ("why" in made) {
          tell({ kind: "warning", text: made.why });
          return false;
        }
        const { to, reason } = made;
        const there = lieChange(from, to, reason);
        if (!there) return true;
        if ((await walkTo(from, [there])) !== "done") return false;
        const back = wayBack(from, to, reason);
        addStep({ does, back: () => walkTo(to, back), again: () => walkTo(from, [there]) });
        return true;
      });
    },
    [change, inTurn, addStep, memory, renewCrop, tell],
  );

  return { change, lie, prepareWindow };
}
