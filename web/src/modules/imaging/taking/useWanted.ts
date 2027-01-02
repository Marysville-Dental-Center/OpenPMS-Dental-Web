// SPDX-License-Identifier: AGPL-3.0-or-later
// The mount that the address names: the one that was open in Imaging. It is the choice to begin with, or one line says why not, and never another.
// With `slot` only that one is taken, also when it has an image: a retake (ControlImages.cs, RetakeInMount).
import { ApiError } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { imageAt } from "../changes/mounts";
import { emptyOf, isPhotoMount, picturesOf } from "./slots";

export type WantedMount = Schemas["MountView"]["Mount"];

/** A slot that is taken once more. */
export interface Retake {
  slot: number;
  /** Its number in the mount, from 1. */
  order: number;
  /** What lies in it now. Null: it is beside the mount already. */
  image: Schemas["DocumentShown"] | null;
}

interface Wanted {
  mount: WantedMount | null;
  retake?: Retake;
  whyNot: string | null;
}

const numberIn = (text: string | undefined) => (text && /^[1-9]\d{0,15}$/.test(text) ? Number(text) : null);

export function useWanted(patNum: number): Wanted {
  const [{ mount: text, slot: slotText }] = useAddress();
  const number = numberIn(text);
  const { data, error } = useApi(
    "getMountView",
    { Path: { MountNum: number ?? 0 } },
    { shown: { PatNums: [patNum] }, isOn: number !== null },
  );
  const view = data?.data;
  const not = (whyNot: string) => ({ mount: null, whyNot: `${whyNot} Choose one here.` });
  if (number === null) return { mount: null, whyNot: null };
  if (error instanceof ApiError && error.status === 404) return not("The mount that was open isn't there any more.");
  if (!view) return error ? not("The mount that was open couldn't be read.") : { mount: null, whyNot: null };
  // Not a word about whose it is.
  if (view.Mount.PatNum !== patNum) return not("The mount that was asked for is another patient's.");
  const name = view.Mount.Description || "The mount that was open";
  if (isPhotoMount(view)) return not(`${name} is for photos, and not for X-rays.`);
  const slot = numberIn(slotText);
  const item = picturesOf(view).find((one) => one.MountItemNum === slot);
  if (slot !== null && !item) return not(`The slot that was to be taken again isn't in ${name} any more.`);
  if (slot !== null && item)
    return {
      mount: view.Mount,
      retake: { slot, order: item.ItemOrder ?? 0, image: imageAt(view, slot) ?? null },
      whyNot: null,
    };
  if (emptyOf(view).length === 0) return not(`${name} has no empty slot for an X-ray.`);
  return { mount: view.Mount, whyNot: null };
}
