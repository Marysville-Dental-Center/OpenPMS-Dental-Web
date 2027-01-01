// SPDX-License-Identifier: AGPL-3.0-or-later
// What each control makes of an image, and what of it is saved.
import { expect, test } from "vitest";
import { type Session, setSession } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { missingIn, type Rights } from "../../../app/rights";
import { madeUpMount } from "../testing";
import * as drawings from "./drawings";
import * as layers from "./layers";
import * as lie from "./lie";
import * as look from "./look";
import * as mounts from "./mounts";
import { toEdit, toEditMount, toRetake } from "./rights";
import { go, inRow, NO_STEPS, type Outcome, withStep } from "./steps";

const untouched = look.lookOf({ Document: {}, Adjustments: null });

test("sliders: an image that was never changed stands in the middle, and back there nothing is saved", () => {
  expect(look.levelsOf(untouched)).toEqual({ brightness: 0, contrast: 0 });
  const brighter = look.withLevels(untouched, { brightness: 20 });
  expect(brighter.window).toEqual({ min: 0, max: 230 });
  expect(look.adjustmentOf(61, untouched, brighter)).toEqual({ DocNum: 61, WindowingMin: 0, WindowingMax: 230 });
  expect(look.adjustmentOf(61, untouched, look.withLevels(untouched, { brightness: 0 }))).toBeNull();
  expect([look.brightnessWords(12), look.brightnessWords(-4), look.gammaWords(1)]).toEqual(["+12", "-4", "1.00"]);
});

test("a filter alone sends no window, so a colleague's brightness stays", () => {
  const inverted = look.withFilters(untouched, { IsInverted: true });
  expect(look.adjustmentOf(61, untouched, inverted)).toEqual({
    DocNum: 61,
    Filters: { ...look.NO_FILTERS, IsInverted: true },
  });
});

test("presets: the supplied ones first, hidden ones not, and the window of a DICOM image stays", () => {
  const own = [
    { ImageAdjustPresetNum: 2, Description: "Late", ItemOrder: 5, WindowingMin: 0, WindowingMax: 0, Gamma: 1.2 },
    { ImageAdjustPresetNum: 1, Description: "Early", ItemOrder: 1, WindowingMin: 10, WindowingMax: 200, Gamma: 1 },
    { ImageAdjustPresetNum: 3, Description: "Hidden", ItemOrder: 0, IsHidden: true },
  ];
  const all = look.presetsOf(own);
  expect(all.map((one) => one.Description)).toEqual(["Original", "Caries", "Endo", "Perio", "Early", "Late"]);
  const [original, caries, , , , late] = all;
  if (!original || !caries || !late) throw new Error("no preset");
  expect([look.isOwn(caries), look.isOwn(late)]).toEqual([false, true]);

  const sharp = look.withPreset(untouched, caries, "a.png");
  expect(sharp).toMatchObject({ window: { min: 25, max: 230 }, filters: { Gamma: 0.9, Sharpen: 40 } });
  expect(look.presetOfLook(sharp, all, "a.png")).toBe(caries);
  expect(look.presetOfLook(untouched, all, "a.png")).toBe(original);
  expect(look.withPreset(sharp, late, "a.png").window).toEqual(sharp.window);

  const raw = { ...untouched, window: { min: 40, max: 90 } };
  expect(look.withPreset(raw, caries, "a.DCM").window).toEqual(raw.window);
  expect(look.asTaken(sharp, "a.png")).toEqual({ window: { min: 0, max: 255 }, filters: look.NO_FILTERS });
  expect(look.asTaken(raw, "a.dicom").window).toEqual(raw.window);
  expect(look.presetOf(raw, "a.dcm")).toMatchObject({ WindowingMin: 0, WindowingMax: 0 });
  expect(look.presetOf(untouched, "a.png")).toMatchObject({ WindowingMin: 0, WindowingMax: 255 });
});

test("all in the mount: a DICOM image gives no window and takes none, and who was refused is counted", () => {
  const images = [
    { DocNum: 1, FileName: "a.png" },
    { DocNum: 2, FileName: "b.dcm" },
  ];
  const [first, second] = look.adjustmentsOfAll(untouched, "c.png", images);
  expect(first).toMatchObject({ DocNum: 1, WindowingMin: 0, WindowingMax: 255 });
  expect(second).toEqual({ DocNum: 2, Filters: look.NO_FILTERS });
  expect(look.adjustmentsOfAll(untouched, "c.dcm", images)[0]).not.toHaveProperty("WindowingMax");
  const saved = (Refused: "signed" | "date_locked" | null) => ({ DocNum: 1, Saved: Refused === null, Refused });
  expect(look.refusedWords({ Items: [saved(null)] })).toBe("");
  expect(look.refusedWords({ Items: [saved(null), saved("signed"), saved("signed"), saved("date_locked")] })).toBe(
    'Not changed: 3 of 4. Older than the permission "Image Edit" reaches: 1. Signed, which needs the permission "Signed Image Edit": 2',
  );
});

const plain = lie.lieOf({});
const made = (one: lie.Made): lie.Lie => {
  if ("why" in one) throw new Error(one.why);
  return one.to;
};

test("flip and rotate: on the screen left becomes right, also of a turned image", () => {
  expect(made(lie.flip({ ...plain, DegreesRotated: 90 }))).toMatchObject({ IsFlipped: true, DegreesRotated: 270 });
  expect(made(lie.flip({ ...plain, DegreesRotated: 180 }))).toMatchObject({ IsFlipped: true, DegreesRotated: 180 });
  expect(made(lie.rotate(plain, "RotateLeft", false)).DegreesRotated).toBe(270);
  expect(made(lie.rotate({ ...plain, DegreesRotated: 270 }, "RotateRight", false)).DegreesRotated).toBe(0);
  const cropped = { ...plain, CropW: 40, CropH: 30 };
  expect(made(lie.rotate(cropped, "RotateRight", true))).toMatchObject({ CropW: 30, CropH: 40 });
  expect(made(lie.rotate(cropped, "Rotate180", true))).toMatchObject({ CropW: 40, CropH: 30 });
  expect(made(lie.rotate(cropped, "RotateRight", false))).toMatchObject({ CropW: 40, CropH: 30 });
  for (const aside of [
    { CropX: 5, CropY: -3 },
    { CropX: 5, CropY: 0 },
    { CropX: 0, CropY: -3 },
  ])
    for (const how of ["RotateLeft", "RotateRight", "Rotate180"] as const)
      expect(lie.rotate({ ...cropped, ...aside }, how, false)).toEqual({ why: lie.CROP_FIRST });
  expect(lie.flip({ ...cropped, CropX: 5 })).toHaveProperty("to");
});

test("crop: its place is its center, to the right and up", () => {
  const to = made(lie.crop(plain, { x: -50, y: 30 }, { x: 10, y: -10 }));
  expect(to).toMatchObject({ CropX: -20, CropY: -10, CropW: 60, CropH: 40 });
  expect(lie.crop(plain, { x: 3, y: 4 }, { x: 3, y: 40 })).toHaveProperty("why");
  expect(lie.lieChange(plain, to, "Crop")).toEqual({ CropX: -20, CropY: -10, CropW: 60, CropH: 40, Reason: "Crop" });
  expect(lie.lieChange(plain, plain, "Crop")).toBeNull();
});

test("the way back from a reset turns first and crops then, as an image that is cropped aside isn't turned", () => {
  const before = { IsFlipped: true, DegreesRotated: 90, CropX: 5, CropY: 6, CropW: 40, CropH: 30 };
  expect(lie.wayBack(before, made(lie.resetAll()), "Size")).toEqual([
    { IsFlipped: true, DegreesRotated: 90, Reason: "Size" },
    { CropX: 5, CropY: 6, CropW: 40, CropH: 30, Reason: "Size" },
  ]);
  const turned = made(lie.rotate(plain, "RotateRight", false));
  expect(lie.wayBack(plain, turned, "RotateRight")).toEqual([{ DegreesRotated: 0, Reason: "RotateLeft" }]);
});

test("degrees as they are typed", () => {
  expect(["", " 2.5 ", "-90", "a", "1e3"].map((one) => lie.degreesOf(one, false))).toEqual([0, 2.5, -90, null, null]);
  expect(lie.degreesOf("2.5", true)).toBeNull();
});

const slot = { width: 400, height: 300 };
const image = { width: 1000, height: 500 };
const asIs = { IsFlipped: false, DegreesRotated: 0 };

test("size in a slot: fit, 100%, fill, and a zoom", () => {
  const size = (shown: lie.Shown, how = asIs, from = plain) => made(lie.sizeInSlot(from, how, shown, slot, image));
  expect(size("Fit", asIs, { ...plain, CropW: 9, CropH: 9 })).toMatchObject({ CropW: 0, CropH: 0 });
  expect(size("100%")).toMatchObject({ CropW: 400, CropH: 300 });
  expect(size("100%", { ...asIs, DegreesRotated: 90 })).toMatchObject({ CropW: 300, CropH: 400 });
  expect(size("Fill")).toMatchObject({ CropW: 667, CropH: 500 });
  expect(size({ zoom: 200 })).toMatchObject({ CropW: 500, CropH: 375 });
  expect(lie.zoomOf({ ...plain, CropW: 500, CropH: 375 }, slot, image)).toBe(200);
  expect(lie.zoomOf(plain, slot, image)).toBe(100);
  const percent = (from: lie.Lie) => lie.zoomOfPixels(from, slot, image);
  expect(percent({ ...plain, CropW: slot.width / 2, CropH: 1 })).toBe(200);
  expect(percent(plain)).toBe(Math.round(Math.min(slot.width / image.width, slot.height / image.height) * 1000) / 10);
  expect(percent({ ...plain, DegreesRotated: 90, CropW: slot.height, CropH: 1 })).toBe(100);
  expect(lie.sizeInSlot(plain, asIs, { zoom: 0 }, slot, image)).toHaveProperty("why");
});

test("adjust: the image follows the pointer, and can't be dragged out of its slot", () => {
  // All of it shows at 0.4, so 40 in the mount are 100 in the image.
  expect(made(lie.adjust(plain, { x: 40, y: -20 }, slot, image))).toMatchObject({
    CropX: -100,
    CropY: -50,
    CropW: 1000,
    CropH: 750,
  });
  expect(made(lie.adjust(plain, { x: 900, y: 0 }, slot, image))).toMatchObject({ CropX: 0, CropY: 0, CropW: 1000 });
});

const size = { width: 100, height: 80 };
const sheet = { on: { DocNum: 61 }, size, color: -1, ground: drawings.CLEAR };
const line = (ImageDrawNum: number, DrawingSegment: string, more = {}): drawings.Drawing => ({
  ImageDrawNum,
  DocNum: 61,
  DrawType: "Line",
  DrawingSegment,
  ColorDraw: -1,
  ...more,
});
const textSize = () => ({ width: 30, height: 10 });

test("drawings are stored with one place behind the point, within the picture, no point twice", () => {
  const points = [
    { x: 1.04, y: 2 },
    { x: 1, y: 2.04 },
    { x: 130, y: -5 },
  ];
  expect(drawings.drawn("Pen", points, sheet)).toEqual({
    add: { DocNum: 61, DrawType: "Pen", ColorDraw: -1, DrawingSegment: "1,2;100,0" },
  });
  expect(drawings.drawn("Line", points.slice(0, 2), sheet)).toBeNull();
  expect(drawings.pointsOf({ DrawingSegment: "45.2,68.1;48,70" })).toEqual([
    { x: 45.2, y: 68.1 },
    { x: 48, y: 70 },
  ]);
  expect(drawings.pointsOf({ DrawingSegment: "45.2,68.1;48" })).toEqual([]);
  expect(drawings.toArgb("#a9c6ff")).toBe(-5_650_689);
});

test("texts: one line, all behind the first semicolon, and not too long with its place", () => {
  const words = { x: 25.7, y: 123, text: "Look;\nhere" };
  expect(drawings.drawTextOf(words)).toBe("25,123;Look; here");
  expect(drawings.wordsOf({ DrawText: "25,123;Look; here" })).toEqual({ x: 25, y: 123, text: "Look; here" });
  expect(drawings.whyNoText({ ...words, text: " " })).toBe("Text is required.");
  expect(drawings.whyNoText({ ...words, text: "a".repeat(250) })).toBe("This text is too long.");
  expect(drawings.whyNoText({ ...words, text: "a".repeat(248) })).toBeNull();
});

test("the scale: from a known length, one for each image", () => {
  const points = [
    { x: 0, y: 0 },
    { x: 30, y: 40 },
    { x: 30, y: 50 },
  ];
  expect(drawings.pixelsPerUnit(points, 10)).toBe(6);
  expect(drawings.pixelsPerUnit(points, 0)).toHaveProperty("why");
  expect(drawings.pixelsPerUnit([], 10)).toHaveProperty("why");
  const scale = { pixels: 123.4, decimals: 0, unit: "mm" };
  expect(drawings.scaled(scale, [], sheet)).toEqual({
    add: { DocNum: 61, DrawType: "ScaleValue", DrawingSegment: "123.4 0 mm" },
  });
  const old = line(9, "5 1 mm", { DrawType: "ScaleValue" });
  expect(drawings.scaled(scale, [old], sheet)).toEqual({ change: old, to: { DrawingSegment: "123.4 0 mm" } });
});

test("points of a line: dragged, added, taken out; the last but one takes the line along", () => {
  const long = line(1, "10,10;50,10;50,60");
  const grip = drawings.gripAt([long], { x: 30, y: 11 }, 2);
  expect(grip?.at).toBe(1);
  expect(grip && drawings.pointMoved(grip, { x: 30, y: 20 }, size)).toEqual({
    change: long,
    to: { DrawingSegment: "10,10;30,20;50,10;50,60" },
  });
  expect(drawings.gripAt([long], { x: 30, y: 30 }, 2)).toBeNull();
  expect(drawings.pointRemoved([long], { x: 50, y: 11 }, 2, size)).toEqual({
    change: long,
    to: { DrawingSegment: "10,10;50,60" },
  });
  const short = line(2, "10,10;50,10");
  expect(drawings.pointRemoved([short], { x: 50, y: 10 }, 2, size)).toEqual({ erase: short });
  const found = line(3, "10,10;50,10", { Finding: { Service: "Pearl", Layer: 11 } });
  expect(drawings.pointRemoved([found], { x: 50, y: 10 }, 2, size)).toEqual({ why: drawings.FINDING });
  expect(drawings.lineToExtend([found, short], { x: 50, y: 11 }, 2)).toBe(short);
  expect(drawings.lineToExtend([short], { x: 10, y: 10 }, 2)).toBeUndefined();
  expect(drawings.extended(short, [{ x: 60, y: 20 }], size)).toMatchObject({
    to: { DrawingSegment: "10,10;50,10;60,20" },
  });
});

test("the eraser passes by the findings, and a color goes to what is under the pointer", () => {
  const found = line(3, "10,10;50,10", { Finding: { Service: "Pearl", Layer: 5 } });
  const own = line(4, "10,10;50,10");
  const at = { x: 20, y: 10 };
  expect(drawings.erasedAt([found, own], at, 2, textSize)).toEqual({ erase: own });
  expect(drawings.erasedAt([own], { x: 20, y: 20 }, 2, textSize)).toBeNull();
  const shape = line(5, "0,0;40,0;40,40;0,40", { DrawType: "Polygon" });
  expect(drawings.isUnder(shape, { x: 20, y: 20 }, 1, textSize)).toBe(true);
  expect(drawings.isUnder({ ...shape, DrawType: "Line" }, { x: 20, y: 20 }, 1, textSize)).toBe(false);
  const text = line(6, "", { DrawType: "Text", DrawText: "10,10;Hi", ColorBack: drawings.CLEAR });
  expect(drawings.coloredAt([text], at, 1, textSize, { color: -256, ground: -1 })).toEqual({
    change: text,
    to: { ColorDraw: -256, ColorBack: -1 },
  });
  expect(drawings.coloredAt([own], at, 1, textSize, { color: -1, ground: -1 })).toBeNull();
});

test("layers: at first all but the tooth parts; on a mount only what is in a slot", () => {
  const found = (DocNum: number, Layer: number) =>
    line(Layer, "1,1;2,2", { DocNum, Finding: { Service: "Pearl", Layer } });
  const own = line(50, "1,1;2,2", { DocNum: null, MountNum: 7 });
  const mount = {
    Items: madeUpMount.Items,
    Documents: madeUpMount.Documents as Schemas["DocumentShown"][],
    Drawings: [found(61, 5), found(61, 15), found(65, 5), own, line(51, "9 1 mm", { DrawType: "ScaleValue" })],
  };
  const shown = (how: layers.ShownLayers) =>
    layers.shownOnMount(mount, how).map(({ drawing, slot: at }) => [drawing.ImageDrawNum, at?.ItemOrder ?? null]);
  expect(shown(layers.AT_FIRST)).toEqual([
    [5, 1],
    [50, null],
  ]);
  const withParts = layers.switched(layers.AT_FIRST, layers.TOOTH_PARTS, true);
  expect(layers.isOn(withParts, layers.TOOTH_PARTS)).toBe(true);
  expect(shown(withParts)).toHaveLength(3);
  expect(shown({ ...withParts, hasFindings: false })).toEqual([[50, null]]);
  expect(layers.shownOnImage(mount.Drawings, { ...withParts, hasDrawings: false })).toHaveLength(3);
});

test("the program link of the image analysis: found by its settings, whatever it is called", () => {
  const programs = [
    { ProgramNum: 7, ProgName: "Another", Enabled: true },
    { ProgramNum: 8, ProgName: "Made up", Enabled: true },
  ];
  const settings = (atFirst: string, size: string) => [
    { ProgramNum: 7, PropertyDesc: "Path", PropertyValue: "" },
    { ProgramNum: 8, PropertyDesc: "Text font size", PropertyValue: size },
    { ProgramNum: 8, PropertyDesc: "Show Made up annotations by default", PropertyValue: atFirst },
  ];
  const on = { isOn: true, service: "Made up", fontSize: 18, isShownAtFirst: true };
  expect(layers.analysisLinkOf(programs, settings("true", "18"))).toEqual(on);
  expect(layers.analysisLinkOf(programs, settings("false", "no size"))).toEqual({
    ...on,
    fontSize: null,
    isShownAtFirst: false,
  });
  expect(layers.analysisLinkOf(programs, [])).toBeNull();

  const text = line(1, "", { DrawType: "Text", DrawText: "1,1;Hi", FontSize: 9 });
  const found = line(2, "1,1;2,2", { Finding: { Service: "Made up", Layer: 5 } });
  const other = line(3, "1,1;2,2", { Finding: { Service: "Another service", Layer: 5 } });
  const shown = (link: layers.AnalysisLink | null) =>
    layers
      .shownOnImage([text, found, other], { ...layers.AT_FIRST, ...layers.ofLink(link) })
      .map(({ ImageDrawNum, FontSize }) => [ImageDrawNum, FontSize]);
  expect(shown(on)).toEqual([
    [1, 18],
    [2, undefined],
    [3, undefined],
  ]);
  // Turned off, its size counts no more.
  const isOff = layers.analysisLinkOf(
    programs.map((one) => ({ ...one, Enabled: false })),
    settings("true", "18"),
  );
  expect(shown(isOff)).toEqual([
    [1, 9],
    [3, undefined],
  ]);
  expect(shown(null)).toHaveLength(3);
});

test("what of the findings is hidden, but for what is so at first", () => {
  const found = [5, 5, 15].map((Layer, at) => line(at, "1,1;2,2", { Finding: { Service: "Made up", Layer } }));
  const words = (how: Partial<layers.ShownLayers>) =>
    layers.kindsOf(layers.hiddenFindings([...found, line(9, "1,1;2,2")], { ...layers.AT_FIRST, ...how }));
  expect(words({})).toBe("");
  expect(words({ hasFindings: false })).toBe("2 Caries - Progressed");
  expect(words({ hidden: new Set([5]) })).toBe("2 Caries - Progressed");
  expect(words({ hasFindings: false, off: ["Made up"] })).toBe("");
});

const mount = madeUpMount as Schemas["MountView"];
test("a mount: what is sent for a move, and the gesture that takes it back", () => {
  expect(mounts.placeOf(mount, { does: "move", docNum: 61, slot: 23 })).toEqual({
    Gesture: "MoveToSlot",
    Document: { DocNum: 61, ETag: "a" },
    MountItemNum: 23,
    InSlot: { DocNum: 63, ETag: "d" },
  });
  expect(mounts.placeOf(mount, { does: "move", docNum: 65, slot: 24 })).toMatchObject({
    Gesture: "Remount",
    InSlot: null,
  });
  // Its own slot, a text, and an image that is in no slot already.
  expect(mounts.placeOf(mount, { does: "move", docNum: 61, slot: 21 })).toBeNull();
  expect(mounts.placeOf(mount, { does: "move", docNum: 61, slot: 31 })).toBeNull();
  expect(mounts.placeOf(mount, { does: "unmount", docNum: 65 })).toBeNull();

  const before = mounts.placesOf(mount, [61, 62, 65]);
  expect([...before.values()]).toEqual([21, 22, null]);
  expect(mounts.wayBack(before, 61, 62)).toEqual({ does: "move", docNum: 61, slot: 21 });
  expect(mounts.wayBack(before, 65, 62)).toEqual({ does: "move", docNum: 62, slot: 22 });
  expect(mounts.wayBack(before, 65, null)).toEqual({ does: "unmount", docNum: 65 });
  expect(mounts.areSamePlaces(before, mounts.placesOf(mount, [61, 62]))).toBe(false);
  expect(mounts.placeWords(mount, 23)).toBe("slot 3");
});

test("what a move will do, in words, and where an unmounted image goes", () => {
  const says = (gesture: mounts.Gesture) => [mounts.willDo(mount, gesture), mounts.wasDone(mount, gesture)];
  expect(says({ does: "move", docNum: 61, slot: 24 })).toEqual(["To slot 4", "Moved from slot 1 to slot 4"]);
  expect(says({ does: "move", docNum: 61, slot: 22 })).toEqual([
    "Changes places with slot 2",
    "Slot 1 and slot 2 changed places",
  ]);
  expect(says({ does: "move", docNum: 65, slot: 22 })).toEqual([
    "To slot 2; the image there goes to the unmounted images",
    "Moved from the unmounted images to slot 2. The image that was there is unmounted",
  ]);
  expect(mounts.wasDone(mount, { does: "unmount", docNum: 61 })).toBe("Unmounted from slot 1");
  expect(mounts.willDo(mount, { does: "move", docNum: 61, slot: 21 })).toBeNull();
  expect(mounts.willDo(mount, { does: "unmount", docNum: 65 })).toBeNull();
  expect(mounts.firstFree(mount)).toBe(24);
  // Files begin at the chosen slot, and go on from the first after the last one.
  const empty = { ...mount, Documents: [] };
  const all = mounts.freeSlots(empty).map(({ order }) => order);
  expect(all).toEqual(all.toSorted((one, other) => one - other));
  const from = empty.Items.find(({ ItemOrder }) => ItemOrder === all[1])?.MountItemNum;
  expect(mounts.freeSlots(empty, from).map(({ order }) => order)).toEqual([...all.slice(1), all[0]]);
  const full = [...mount.Documents, { ...mount.Documents[0], Document: { DocNum: 66, MountItemNum: 24 } }];
  expect(mounts.firstFree({ ...mount, Documents: full as typeof mount.Documents })).toBeNull();
});

test("what a move took from an image is given back, and nothing else", () => {
  expect(mounts.repairs({ CropW: 5, CropH: 4, ToothNumbers: "3" }, { ToothNumbers: "3" })).toEqual([
    { CropX: 0, CropY: 0, CropW: 5, CropH: 4, Reason: "Adjust" },
  ]);
  expect(mounts.repairs({ ToothNumbers: "" }, { ToothNumbers: "1,2" })).toEqual([
    { ToothNumbers: "", Reason: "Teeth" },
  ]);
});

test("rights: the image's day by itself, the mount's day in a mount, and the signature", () => {
  const granted = [{ PermType: "ImageEdit", DateLimit: "2027-01-05" }, { PermType: "ImageCreate" }];
  const missing: Rights["missing"] = (permission, about) => missingIn(granted, permission, about);
  const old = { DateCreated: "2027-01-04T09:00:00" };
  const today = { DateCreated: "2027-01-12T09:00:00" };
  expect(toEdit(missing, old).why).toContain("after 01/05/2027");
  expect(toEdit(missing, today)).toEqual({});
  expect(toEditMount(missing, today, [old])).toEqual({});
  expect(toEdit(missing, { ...today, Signature: "x" })).toEqual({ needs: "Signed Image Edit" });
  expect(toEdit(missing, { ...today, Signature: "x", ChartLetterStatus: 1 })).toEqual({});
  expect(toRetake((permission) => missingIn([], permission), today, today)).toEqual({ needs: "Image Create" });
});

test("undo and redo: refused leaves all as it is, another's change ends them", async () => {
  let outcome: Outcome = "done";
  const step = (does: string) => ({ does, back: async () => outcome, again: async () => outcome });
  const two = withStep(withStep(NO_STEPS, step("one")), step("two"));
  const back = await go(two, "back");
  expect([back.steps.done.map((one) => one.does), back.steps.undone.map((one) => one.does)]).toEqual([
    ["one"],
    ["two"],
  ]);
  expect((await go(back.steps, "again")).steps.done).toHaveLength(2);
  expect(withStep(back.steps, step("three")).undone).toEqual([]);
  outcome = "refused";
  expect((await go(two, "back")).steps).toBe(two);
  outcome = "changed";
  expect((await go(two, "back")).steps).toEqual(NO_STEPS);
  outcome = "half";
  expect((await go(two, "back")).steps).toEqual(NO_STEPS);
  expect((await go(NO_STEPS, "back")).outcome).toBeNull();
});

test("saves that belong together: half when one is refused after another is done", async () => {
  const done = async (): Promise<Outcome> => "done";
  const refused = async (): Promise<Outcome> => "refused";
  expect(await inRow([])).toBe("done");
  expect(await inRow([done, done])).toBe("done");
  expect(await inRow([refused, done])).toBe("refused");
  expect(await inRow([done, refused, done])).toBe("half");
  // Somebody else has signed in meanwhile: the third isn't sent in that person's name.
  const sent: number[] = [];
  const another = async (): Promise<Outcome> => {
    setSession({ SessionId: "two" } as Session);
    return "done";
  };
  const third = async (): Promise<Outcome> => {
    sent.push(3);
    return "done";
  };
  expect([await inRow([done, another, third]), sent]).toEqual(["half", []]);
  setSession(null);
});
