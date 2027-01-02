// SPDX-License-Identifier: AGPL-3.0-or-later
// A filled slot is taken once more: first its image goes out of the slot and stays beside the mount, then the slot is ordered. Never the other way
// around, or an image could come for a slot that isn't free. Taken back in the opposite order.
import { useQueryClient } from "@tanstack/react-query";
import { type RefObject, useEffect, useState } from "react";
import { ask } from "../../../api/client";
import type { Order } from "../../../api/helper";
import type { Schemas } from "../../../api/types";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { useSave } from "../../../app/saving";
import { imageIn, placeOf, repairs, seen } from "../changes/mounts";
import { leaveOut, takeLast } from "./order";
import type { SlotNow, View } from "./slots";
import type { Told } from "./told";
import type { Series } from "./useSeries";

type Shown = Schemas["DocumentShown"];
const canOrder = new Set(["Opening", "Ready", "Receiving", "Storing", "AllTaken"]);

const named = ({ Description = "" }: Shown["Document"], now: Shown["Document"]) =>
  Description === (now.Description ?? "") ? [] : [{ Description, Reason: "ItemInfo" as const }];

interface Given {
  view: View | undefined;
  inputs: { Path: { MountNum: number } };
  slots: readonly SlotNow[];
  told: Told;
  /** The newest word, also after a save was waited for. */
  latest: RefObject<Told>;
  press: (...orders: Order[]) => ReturnType<Series["press"]>;
}

export function useRetakes({ view, inputs, slots, told, latest, press }: Given) {
  const memory = useQueryClient();
  const tell = useTell();
  const { save: saveRetake, isSaving: isMoving } = useSave("retakeMountImage");
  const { save, isSaving } = useSave("placeMountImage");
  const { save: saveDocument } = useSave("updateDocument");
  /** The image that was there, as it lay in its slot. */
  const [out, setOut] = useState<ReadonlyMap<number, Shown>>(new Map());
  /** Somebody wants the image back, and the helper hasn't said yet that the slot isn't taken. */
  const [wanted, setWanted] = useState<number | null>(null);
  const screens = [{ name: "getMountView" as const, inputs }];
  const refused = (error: unknown) => {
    const { title, text } = troubleOf(error);
    tell({ kind: "warning", text: `${title}. ${text}` });
    void memory.invalidateQueries({ queryKey: ["getMountView", inputs], exact: true });
  };
  const stateNow = () => {
    const { now, isNow } = latest.current;
    return isNow && now?.Is === "State" ? now : null;
  };

  const retake = async (slot: SlotNow, image: Shown) => {
    // It is called "Retake:" and its slot then, and that is in the audit trail (CaptureSessionController.Retake.cs, Retake).
    const moved = await saveRetake(
      { ...inputs, Body: { Document: seen(image), Session: "Xray" } },
      { screens, act: `retake ${image.ETag}` },
    );
    if (!moved.ok) return refused(moved.error);
    await memory.refetchQueries({ queryKey: ["getMountView", inputs], exact: true });
    setOut((before) => new Map(before).set(slot.number, image));
    const state = stateNow();
    // Else it says "not ordered", and the image can be put back.
    if (state && canOrder.has(state.State)) await press(takeLast(state, [slot.number]));
  };

  const putBack = async (slot: number) => {
    const image = out.get(slot);
    const now = (await ask("getMountView", inputs)).data;
    const body = image && placeOf(now, { does: "move", docNum: image.Document.DocNum ?? 0, slot });
    if (!body || body.InSlot) {
      tell({ kind: "warning", text: "The image is somewhere else by now, or the slot isn't empty. Look in Imaging." });
      return;
    }
    const moved = await save({ ...inputs, Body: body }, { screens });
    if (!moved.ok) return refused(moved.error);
    setOut((before) => new Map([...before].filter(([one]) => one !== slot)));
    // The way out and back takes the crop away, may change the teeth, and has changed the description.
    const there = moved.data.Documents.find(({ DocNum }) => DocNum === image.Document.DocNum);
    for (const Body of there ? [...repairs(image.Document, there), ...named(image.Document, there)] : []) {
      const fresh = imageIn((await ask("getMountView", inputs)).data, there?.DocNum ?? 0);
      if (!fresh) break;
      const saved = await saveDocument({ Path: { DocNum: there?.DocNum ?? 0 }, Body }, { etag: fresh.ETag, screens });
      if (!saved.ok) return refused(saved.error);
    }
    void memory.invalidateQueries({ queryKey: ["getMountView", inputs], exact: true });
  };

  const isOrdered = (slot: SlotNow) => slot.isNext || slot.after !== null;
  const takeBack = async (slot: SlotNow) => {
    const state = stateNow();
    if (isOrdered(slot) && state && (await press(leaveOut(state, slot.number))) !== "told") return;
    setWanted(slot.number);
  };
  const wantedSlot = slots.find(({ number }) => number === wanted);
  const isFree = wantedSlot !== undefined && told.isNow && !isOrdered(wantedSlot);
  const isLate = wantedSlot?.isNext === true || (wantedSlot !== undefined && wantedSlot.is !== "empty");
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the helper's word allows it
  useEffect(() => {
    if (wanted === null || !(isFree || isLate)) return;
    setWanted(null);
    if (isLate) tell({ kind: "warning", text: `Slot ${wantedSlot?.order} is being taken already.` });
    else putBack(wanted).catch(refused);
  }, [wanted, isFree, isLate]);

  const open = slots
    .filter(({ number, is }) => out.has(number) && is === "empty")
    .map((slot) => ({ slot, isOrdered: isOrdered(slot) }));
  return {
    retake,
    takeBack,
    isSaving: isMoving || isSaving || wanted !== null,
    open: view ? open : [],
    slots: new Set(open.map(({ slot }) => slot.number)) as ReadonlySet<number>,
  };
}
