// SPDX-License-Identifier: AGPL-3.0-or-later
// A new mount for photos from files, by one of the practice's layouts for photos (docs/pages/image-import.md). After PhotoStore.cs
// (GetPhotoMountDefs, CreateMount, GetCameraCategory), PhotoSessionModel.cs (BuildSlots) and ControlImages.cs (FillCameraMenu).
import { useRef } from "react";
import { ApiError, ask } from "../../api/client";
import type { ListRows } from "../../app/lists";
import { isInDoubt, useSave } from "../../app/saving";
import type { Definition, Lists } from "./categories";
import { freeSlots } from "./changes/mounts";
import { listOf } from "./changes/shown";
import type { MountPlace } from "./useListDrag";

/** One that has a slot for photos. */
export interface PhotoLayout {
  number: number;
  name: string;
  /** Its slots for photos, in their order, with what the photo should show. */
  slots: readonly { order: number; guide: string }[];
}

const isForPhoto = ({ SlotKind }: { SlotKind?: string | null }) => SlotKind === "Intraoral" || SlotKind === "Extraoral";

export function photoLayoutsOf(
  defs: readonly ListRows["MountDefs"][],
  items: readonly ListRows["MountItemDefs"][],
  guides: readonly ListRows["MountItemDefGuides"][],
): PhotoLayout[] {
  const guideOf = new Map(guides.filter(isForPhoto).map((one) => [one.MountItemDefNum, one]));
  return [...defs]
    .sort((one, other) => one.ItemOrder - other.ItemOrder)
    .map((def) => ({
      number: def.MountDefNum,
      name: def.Description,
      slots: items
        .filter((one) => one.MountDefNum === def.MountDefNum && one.ItemOrder > 0 && guideOf.has(one.MountItemDefNum))
        .sort((one, other) => one.ItemOrder - other.ItemOrder)
        .map((one) => ({
          order: one.ItemOrder,
          guide: [
            guideOf.get(one.MountItemDefNum)?.GuideLabel?.trim(),
            guideOf.get(one.MountItemDefNum)?.IsMirror && "mirror",
          ]
            .filter(Boolean)
            .join(", "),
        })),
    }))
    .filter(({ slots }) => slots.length > 0);
}

/** Each photo in a category for patients' pictures (P) becomes the picture of the patient, so none of these is offered (ImageCategoryRule.cs). */
export const categoriesForPhotos = ({ categories }: Lists): Definition[] =>
  categories.filter((one) => !one.IsHidden && !one.ItemValue.includes("P"));
/** The practice's, or none: then somebody chooses it. */
export const cameraCategory = ({ categories, forCamera }: Lists): Definition | undefined =>
  categories.find((one) => one.DefNum === forCamera && !one.IsHidden);

/** Makes the mount, once: after an answer that was lost the same press again comes to the same mount. */
export function useNewMount(patNum: number): (layout: PhotoLayout, category: number) => () => Promise<MountPlace> {
  const { save } = useSave("createMountFromDef", { hasOwnRule: true });
  const own = useRef(save);
  own.current = save;
  return ({ number, name }, category) => {
    const MountKey = crypto.randomUUID();
    return async () => {
      const Body = { PatNum: patNum, MountDefNum: number, DocCategory: category, MountKey };
      const made = await own.current({ Body }, { screens: [listOf(patNum)] });
      if (!made.ok) throw isInDoubt(made.error) ? inDoubt() : made.error;
      const mountNum = made.data.MountNum ?? 0;
      const view = (await ask("getMountView", { Path: { MountNum: mountNum } })).data;
      const photo = new Set(view.Guides.filter(isForPhoto).map((one) => one.MountItemNum));
      return {
        mountNum,
        name: view.Mount.Description || name,
        category: view.Mount.DocCategory ?? category,
        slots: freeSlots(view, null).filter((one) => photo.has(one.mountItemNum)),
        isChosen: false,
      };
    };
  };
}

const inDoubt = () =>
  new ApiError(
    {
      type: "",
      title: "It isn't known whether the mount was made",
      detail: "Trying again is safe: it is made only once.",
      status: 0,
      code: "mount_in_doubt",
    },
    null,
  );
