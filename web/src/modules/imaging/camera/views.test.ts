// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Lists } from "../categories";
import type { ViewToTake } from "./server";
import { guideOf, lieOf, type PhotoLists, plansOf } from "./views";

const category = (DefNum: number, ItemName: string, IsHidden = false) => ({
  DefNum,
  ItemName,
  ItemValue: "",
  IsHidden,
});
const categories = {
  categories: [category(101, "Forms"), category(103, "Photos"), category(104, "Old photos", true)],
  usual: 0,
} as unknown as Lists;
const layout = (MountDefNum: number, Description: string, more = {}) => ({
  ...{ MountDefNum, Description, ItemOrder: MountDefNum, DefaultCat: 103, FlipOnAcquire: false, ...more },
});
const slot = (MountDefNum: number, ItemOrder: number, more = {}) => ({
  ...{ MountItemDefNum: MountDefNum * 100 + ItemOrder, MountDefNum, ItemOrder },
  ...{ RotateOnAcquire: 0, ToothNumbers: "", TextShowing: "", ...more },
});
const guide = (MountItemDefNum: number, GuideLabel: string, IsMirror = false, SlotKind = "Intraoral") => ({
  ...{ MountItemDefGuideNum: MountItemDefNum, MountItemDefNum, GuideLabel, IsMirror, SlotKind },
});
const lists = {
  MountDefs: [layout(1, "Bitewings"), layout(2, "Recall photos"), layout(3, "Mirrors", { FlipOnAcquire: true })],
  MountItemDefs: [
    ...[slot(1, 1), slot(2, 2, { RotateOnAcquire: 180 }), slot(2, 1), slot(2, 0), slot(3, 1, { ToothNumbers: "3" })],
  ],
  MountItemDefGuides: [
    guide(201, "Smile", false, "Extraoral"),
    guide(202, "Upper occlusal", true),
    guide(301, "Left"),
    guide(101, "", false, "Radiograph"),
  ],
} as unknown as PhotoLists;
const view = (more: Partial<ViewToTake>): ViewToTake => ({
  ...{ DocNum: 7, Label: "Front", DocCategory: 103, DateCreated: "2026-06-01T09:00:00-07:00", IsFlipped: false },
  ...more,
});

test("the same views as last time come first, in the order of the server, each into the slot that it had", () => {
  const views = [
    view({ DocNum: 8, MountDefNum: 2, ItemOrder: 2, IsFlipped: true, DegreesRotated: 180, ToothNumbers: "1-16" }),
    view({ DocNum: 9, MountDefNum: 3, ItemOrder: 1 }),
    view({ DocNum: 10, Label: "", MountDefNum: 99, ItemOrder: 1, DocCategory: 104, DateCreated: null }),
  ];
  const [last] = plansOf(views, lists, categories);
  expect(last).toMatchObject({ key: "last", name: "Same views as last time" });
  expect(last?.shots).toMatchObject([
    {
      ...{ earlier: { docNum: 8, turn: 180, day: "2026-06-01" }, slot: { layout: 2, order: 2 } },
      ...{ isMirror: true, isAlwaysFlipped: false, turn: 180, teeth: "1-16" },
    },
    // Its layout flips, whatever its own record says.
    { isMirror: true, isAlwaysFlipped: true, slot: { layout: 3, order: 1 } },
    // The layout is gone, and the category is hidden.
    { label: "View 3", slot: null, category: 103, earlier: { day: "" } },
  ]);
});

test("without an earlier picture: the practice's layouts for photos, then the usual five", () => {
  const plans = plansOf([], lists, categories);
  expect(plans.map(({ key }) => key)).toEqual(["layout 2", "layout 3", "usual"]);
  expect(plans[0]?.shots).toMatchObject([
    { label: "Smile", guide: null, isMirror: false, turn: 0, slot: { layout: 2, order: 1 } },
    { label: "Upper occlusal", guide: "upper", isMirror: true, turn: 180, slot: { layout: 2, order: 2 } },
  ]);
  expect(plans[2]?.shots.map(({ guide, category: into }) => [guide, into])).toEqual(
    ["front", "left", "right", "upper", "lower"].map((one) => [one, 103]),
  );
  expect(plansOf([], lists, { ...categories, categories: [] } as unknown as Lists)).toEqual([]);
});

test("the outline goes by the practice's words", () => {
  const all = ["Front", "Upper left", "Left buccal", "RIGHT", "Mandibular arch", "Profile right", "Tongue"];
  expect(all.map(guideOf)).toEqual(["front", "upper", "left", "right", "lower", null, null]);
});

test("how the camera was held, the mirror and the slot come together", () => {
  const held = (turn: 0 | 90 | 180 | 270) => ({ lie: { turn, isFlipped: false } });
  expect(lieOf({ isMirror: false, turn: 0 }, held(90))).toEqual({ turn: 90, isFlipped: false });
  expect(lieOf({ isMirror: true, turn: 0 }, held(90))).toEqual({ turn: 270, isFlipped: true });
  expect(lieOf({ isMirror: true, turn: 180 }, held(90))).toEqual({ turn: 90, isFlipped: true });
});
