// SPDX-License-Identifier: AGPL-3.0-or-later
// Which photos are to be taken, one after the other: the same as last time, those of a layout for photos, or the usual five.
import type { Lists } from "../../../app/lists";
import { type Lists as Categories, categoryForNew } from "../categories";
import { isPhotoMount } from "../taking/slots";
import { type Lie, mirrored, type Photo } from "./jpeg";
import type { ViewToTake } from "./server";

/** What is drawn faintly as a help where there is no earlier picture. */
export type Guide = "front" | "left" | "right" | "upper" | "lower";

export interface Shot {
  label: string;
  /** What lies faintly over the live picture. `turn`: to the right, as its record has it. */
  earlier: { docNum: number; turn: number; day: string } | null;
  guide: Guide | null;
  /** It is taken in a mirror: it shows flipped while it is taken, and is filed so. */
  isMirror: boolean;
  /** The layout flips whatever is taken into it, also what is sent unflipped. */
  isAlwaysFlipped: boolean;
  /** How far its slot turns what is taken into it. */
  turn: Lie["turn"];
  category: number;
  teeth: string;
  /** The slot of a new mount of this layout. */
  slot: { layout: number; order: number } | null;
}
/** How its photo lies in the chart: as the camera was held, then the mirror, then the turn of its slot. */
export function lieOf(shot: Pick<Shot, "isMirror" | "turn">, photo: Pick<Photo, "lie">): Lie {
  const { turn, isFlipped } = shot.isMirror ? mirrored(photo.lie) : photo.lie;
  return { turn: ((turn + shot.turn) % 360) as Lie["turn"], isFlipped };
}

export interface Plan {
  /** In the address: "last", "layout 3", "usual". */
  key: string;
  name: string;
  shots: readonly Shot[];
}

export type PhotoLists = Lists<"MountDefs" | "MountItemDefs" | "MountItemDefGuides">;

const turnOf = (degrees: number | undefined): Lie["turn"] => {
  const turn = (((degrees ?? 0) % 360) + 360) % 360;
  return turn === 90 || turn === 180 || turn === 270 ? turn : 0;
};

const words: readonly [Guide, RegExp][] = [
  ["upper", /\b(upper|maxill\w*|max)\b/i],
  ["lower", /\b(lower|mandib\w*|mand)\b/i],
  ["left", /\bleft\b/i],
  ["right", /\bright\b/i],
  ["front", /\b(front\w*|smile|anterior|center|centre)\b/i],
];
/** By what the practice has called the slot. A face has no outline: the one of teeth would mislead. */
export const guideOf = (label: string): Guide | null =>
  /\b(face|facial|profile|portrait)\b/i.test(label) ? null : (words.find(([, word]) => word.test(label))?.[0] ?? null);

const usual: readonly [string, Guide][] = [
  ["Front", "front"],
  ["Left", "left"],
  ["Right", "right"],
  ["Upper", "upper"],
  ["Lower", "lower"],
];

/** The plans that there are, the best first. None without a category to file into. */
export function plansOf(
  views: readonly ViewToTake[],
  { MountDefs, MountItemDefs, MountItemDefGuides }: PhotoLists,
  categories: Categories,
): Plan[] {
  const open = categories.categories.filter((one) => !one.IsHidden);
  const anywhere = categoryForNew(open.find((one) => /photo/i.test(one.ItemName))?.DefNum, categories)?.DefNum;
  if (anywhere === undefined) return [];
  /** One that is hidden by now takes nothing new: then where photos go. */
  const into = (category: number | null) => open.find((one) => one.DefNum === category)?.DefNum ?? anywhere;
  const slotsOf = (layout: number | undefined) =>
    MountItemDefs.filter((one) => one.MountDefNum === layout && one.ItemOrder > 0).sort(
      (one, other) => one.ItemOrder - other.ItemOrder,
    );
  const guideAt = (slot: number) => MountItemDefGuides.find((one) => one.MountItemDefNum === slot);

  const plans: Plan[] = [];
  if (views.length > 0)
    plans.push({
      key: "last",
      name: "Same views as last time",
      shots: views.map((view, at) => {
        const layout = MountDefs.find((one) => one.MountDefNum === view.MountDefNum);
        const slot = slotsOf(layout?.MountDefNum).find((one) => one.ItemOrder === view.ItemOrder);
        const isAlwaysFlipped = Boolean(layout && slot && layout.FlipOnAcquire);
        return {
          label: view.Label || `View ${at + 1}`,
          earlier: {
            docNum: view.DocNum,
            turn: turnOf(view.DegreesRotated),
            day: view.DateCreated?.slice(0, 10) ?? "",
          },
          guide: null,
          isMirror: view.IsFlipped || isAlwaysFlipped,
          isAlwaysFlipped,
          turn: turnOf(slot?.RotateOnAcquire),
          category: into(view.DocCategory),
          teeth: view.ToothNumbers ?? "",
          slot: layout && slot ? { layout: layout.MountDefNum, order: slot.ItemOrder } : null,
        };
      }),
    });
  for (const layout of [...MountDefs].sort((one, other) => one.ItemOrder - other.ItemOrder)) {
    const slots = slotsOf(layout.MountDefNum);
    const guides = slots.flatMap((one) => guideAt(one.MountItemDefNum) ?? []);
    if (slots.length === 0 || !isPhotoMount({ Guides: guides })) continue;
    plans.push({
      key: `layout ${layout.MountDefNum}`,
      name: layout.Description || "Photos",
      shots: slots.map((slot, at) => {
        const guide = guideAt(slot.MountItemDefNum);
        const label = guide?.GuideLabel || slot.TextShowing || slot.ToothNumbers || `View ${at + 1}`;
        return {
          label,
          earlier: null,
          guide: guide?.SlotKind === "Extraoral" ? null : guideOf(label),
          isMirror: Boolean(guide?.IsMirror) || layout.FlipOnAcquire,
          isAlwaysFlipped: layout.FlipOnAcquire,
          turn: turnOf(slot.RotateOnAcquire),
          category: into(layout.DefaultCat),
          teeth: slot.ToothNumbers,
          slot: { layout: layout.MountDefNum, order: slot.ItemOrder },
        };
      }),
    });
  }
  plans.push({
    key: "usual",
    name: "Front, left, right, upper, lower",
    shots: usual.map(([label, guide]) => ({
      label,
      earlier: null,
      guide,
      isMirror: false,
      isAlwaysFlipped: false,
      turn: 0,
      category: anywhere,
      teeth: "",
      slot: null,
    })),
  });
  return plans;
}
