// SPDX-License-Identifier: AGPL-3.0-or-later
// The image that was just taken lay wrong and somebody has turned it: then each later one for this slot can come turned so by itself. After
// ImagingCapture/Session/CaptureSessionController.Retake.cs (CanAlwaysRotateSlot, SetSlotRotation).
import { useQueryClient } from "@tanstack/react-query";
import { order } from "../../../api/helper";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import type { SlotNow } from "./slots";

/** The layout that the mount of this series was made of. A mount doesn't keep it, so only the page that has made it knows. */
export interface MadeOf {
  number: number;
  name: string;
}

const TURNS = [0, 90, 180, 270] as const;
const turnOf = (degrees = 0) => TURNS.find((one) => one === ((degrees % 360) + 360) % 360);

/** The turn that the slot could have from now on. Undefined: there is nothing to offer. */
export function newTurn({ image, item }: Pick<SlotNow, "image" | "item">): (typeof TURNS)[number] | undefined {
  const turn = image ? turnOf(image.Document.DegreesRotated) : undefined;
  return turn === turnOf(item.RotateOnAcquire) ? undefined : turn;
}

interface AlwaysRotateProps {
  series: string;
  slot: SlotNow;
  madeOf: MadeOf;
  mountNum: number;
}

export function AlwaysRotate({ series, slot, madeOf, mountNum }: AlwaysRotateProps) {
  const memory = useQueryClient();
  const tell = useTell();
  const { missing } = useRights();
  const { save, isSaving } = useSave("setSlotRotation");
  const turn = newTurn(slot);
  if (turn === undefined) return null;
  const onPress = async () => {
    const saved = await save(
      { Path: { MountItemNum: slot.number }, Body: { MountDefNum: madeOf.number, DegreesRotated: turn } },
      { screens: [{ name: "getMountView", inputs: { Path: { MountNum: mountNum } } }] },
    );
    if (!saved.ok) {
      const { title, text } = troubleOf(saved.error);
      return tell({ kind: "warning", text: `Always rotate this slot: ${title}. ${text}` });
    }
    void memory.invalidateQueries({ queryKey: ["getReferenceData", "MountItemDefs"] });
    try {
      // Else a retake of it in this series would say in its file that it lies as before.
      await order(series, { does: "mount" });
    } catch {
      const text = `Slot ${slot.order} of "${madeOf.name}" now turns ${turn} degrees on acquire, but this series wasn't told. End it before you take this slot again.`;
      return tell({ kind: "warning", text });
    }
    tell({ kind: "done", text: `Slot ${slot.order} of "${madeOf.name}" now turns ${turn} degrees on acquire.` });
  };
  return (
    <Button busy={isSaving} {...missing("Setup")} onPress={() => void onPress()}>
      Always rotate this slot
    </Button>
  );
}
