// SPDX-License-Identifier: AGPL-3.0-or-later
// Paste of an image or a mount that was copied in this program: a copy with all its details but the signature, for the same or another patient.
// After ControlImageDisplay.cs (ToolBarPasteTypeAndKey).
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { useSave } from "../../app/saving";
import type { Definition } from "./categories";
import { listOf, viewOf } from "./changes/shown";
import type { Copied } from "./out/copied";
import type { MountPlace } from "./useListDrag";

/** What was made of it. `slot`: it went into the mount that is open. */
export type Made = { mountNum: number } | { docNum: number; slot?: { mountItemNum: number; order: number } };

const NO_FINDINGS =
  "The findings of the analysis service aren't in the copy, as the size of the image isn't known. The image that was copied keeps them.";

/** Null: nothing was made, and it was said why. */
export function useCopies(
  patNum: number,
): (item: Copied, into: { mount: MountPlace } | { category: Definition | undefined }) => Promise<Made | null> {
  const tell = useTell();
  const { save } = useSave("copyImages");
  return async (item, into) => {
    const mount = "mount" in into && "docNum" in item ? into.mount : undefined;
    const slot = mount?.isChosen ? mount.slots[0] : undefined;
    const no = (text: string) => {
      tell({ kind: "warning", text });
      return null;
    };
    if (mount && !slot) return no("Choose an empty slot in the mount first.");
    const category = "mount" in into ? into.mount.category : into.category?.DefNum;
    if (!category) return no("There is no category for images.");
    const answer = await save(
      {
        Body: {
          ...("docNum" in item ? { DocNum: item.docNum } : { MountNum: item.mountNum }),
          PatNum: patNum,
          DocCategory: category,
          WithDrawings: !item.isWithoutDrawings,
          ...(slot && { MountItemNum: slot.mountItemNum }),
        },
      },
      // Each Paste makes one more.
      {
        act: crypto.randomUUID(),
        screens: [listOf(patNum), ...(mount ? [viewOf({ patNum, mountNum: mount.mountNum })] : [])],
      },
    );
    if (!answer.ok) {
      const { title, text } = troubleOf(answer.error);
      tell({ kind: "danger", text: `Not pasted. ${title}. ${text}`.trim() });
      return null;
    }
    const { MountNum, DocNums, DocNumsWithoutFindings } = answer.data;
    if (DocNumsWithoutFindings?.length) tell({ kind: "warning", text: NO_FINDINGS });
    if (MountNum) return { mountNum: MountNum };
    return { docNum: DocNums[0] ?? 0, ...(slot && { slot }) };
  };
}
