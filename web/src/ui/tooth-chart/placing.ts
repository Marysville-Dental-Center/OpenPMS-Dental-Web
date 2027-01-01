// SPDX-License-Identifier: AGPL-3.0-or-later AND GPL-2.0-or-later
// Derived from Open Dental and the Windows program: the movements in SparksToothChart/Wpf3D/ToothSceneBuilder.cs (see NOTICE).

import type { ArrangedTooth } from "./arrange";
import type { Angle } from "./look";
import { inOrder, type Matrix, shift, stretch, turnX, turnY, turnZ, unmoved } from "./matrix";
import { cornerPoint, type GroupName, type Models } from "./models";
import { facialY, isFront, isRightSide, isUpper, occlusalY, shapeOf, type ToothId, xOf } from "./teeth";

/** ToothSceneBuilder.OrthoFacialShiftMm: for ortho both rows stand that much closer to the middle, in mm. */
export const orthoShift = 14.6;

/** GetUserTranslation: to the front is to the right on the left half of the chart; out of the gum is down for upper teeth. */
function ownShift(tooth: ArrangedTooth): Matrix {
  const toFront = isRightSide(tooth.id) ? tooth.shiftM : -tooth.shiftM;
  return shift(toFront, isUpper(tooth.id) ? -tooth.shiftO : tooth.shiftO, tooth.shiftB);
}

/** GetUserRotation: around the tooth's own axis, then to the cheek, then to the front. The signs follow the quarter of the mouth. */
function ownTurn(tooth: ArrangedTooth): Matrix {
  const up = isUpper(tooth.id) ? 1 : -1;
  const side = isRightSide(tooth.id) ? up : -up;
  return inOrder(turnY(up * tooth.rotate), turnX(-up * tooth.tipB), turnZ(side * tooth.tipM));
}

/** GetTransYfacial. */
export function facialRow(id: ToothId, isOrtho: boolean): number {
  const closer = isOrtho ? orthoShift : 0;
  return facialY(id) + (isUpper(id) ? -closer : closer);
}

/** How the two outer rows stand, and from where they are seen. */
export type Rows = Angle & { readonly isOrtho: boolean };

const toTongue = stretch(1, 1, -1);

/** GetFacialWorld: from the model to its place in the row seen from the cheek. */
export function facialPlace(tooth: ArrangedTooth, rows: Rows): Matrix {
  const side = inOrder(rows.isFromTongue ? toTongue : unmoved, turnY(rows.turn), tiltOf(isUpper(tooth.id), rows));
  return inOrder(ownTurn(tooth), ownShift(tooth), side, shift(xOf(tooth.id), facialRow(tooth.id, rows.isOrtho), 0));
}

/** ToothChartView.GetRotationRow: for what belongs to a row and to no tooth. */
export const tiltOf = (isAbove: boolean, { tilt }: Rows): Matrix => turnX(isAbove ? -tilt : tilt);

/** A sign over a tooth goes along with the tilt and stays as wide as it is: turned, it would be seen from its edge. */
export function signPlace(tooth: ArrangedTooth, rows: Rows): Matrix {
  return facialPlace(tooth, { ...rows, turn: 0, isFromTongue: false });
}

/** GetOcclusalRotation: the chewing side is turned to the front, but not quite, so that the tooth is seen a little from the side. */
function occlusalTurn(id: ToothId): Matrix {
  if (isUpper(id)) return turnX(-110);
  return turnX(isFront(id) ? 110 : 120);
}

/** AddOcclusalView: from the model to its place in the row seen from the chewing side. */
export function occlusalPlace(tooth: ArrangedTooth, { turn, isFromTongue }: Rows): Matrix {
  // It turns around its own length as in the outer row. It doesn't tilt: it is tilted already, and would run into the numbers.
  const side = turnY(isFromTongue ? -turn : turn);
  return inOrder(ownTurn(tooth), ownShift(tooth), side, occlusalTurn(tooth.id), rowOfChewing(tooth.id));
}

const rowOfChewing = (id: ToothId) => shift(xOf(id), occlusalY(id), 0);

/** The same without the tooth's own turning, as the letter of a sealant stays upright. */
export function sealantPlace(tooth: ArrangedTooth): Matrix {
  return inOrder(ownShift(tooth), occlusalTurn(tooth.id), rowOfChewing(tooth.id));
}

/** The middle of the tooth's column with its shift to the front: there stand its number, its watch mark and its text. */
export function columnOf(tooth: ArrangedTooth): number {
  return xOf(tooth.id) + (isRightSide(tooth.id) ? tooth.shiftM : -tooth.shiftM);
}

/** Sizes of a bracket in mm (ToothSceneBuilder.Bracket...). */
export const bracket = {
  width: 2.8,
  height: 2.2,
  /** From the biting edge to its middle. */
  fromEdge: 4,
  baseBack: 0.4,
  baseFront: 0.3,
  wingWidth: 0.65,
  wingHeight: 0.8,
  wingInset: 0.3,
  wingDepth: 0.4,
  slotHeight: 0.6,
  /** The wings are darker than the base by this. */
  wingShade: 0.7,
} as const;

const crownless: ReadonlySet<GroupName> = new Set(["root", "buildup", "implant", "box"]);

/** GetBracketPlacement: on the front of the crown, a fixed distance from its edge. In the space of the model. */
function bracketOnModel(models: Models, id: ToothId): { readonly y: number; readonly z: number } {
  const corners: number[] = [];
  for (const group of models.shapes.get(shapeOf(id).shape)?.groups ?? []) {
    if (crownless.has(group.name)) continue;
    for (let i = group.start; i < group.start + group.count; i++) corners.push(i);
  }
  const points = corners.map((corner) => cornerPoint(models, corner));
  if (points.length === 0) return { y: 0, z: 0 };
  const heights = points.map((point) => point.y);
  const y = isUpper(id) ? Math.min(...heights) + bracket.fromEdge : Math.max(...heights) - bracket.fromEdge;
  const under = points.filter(
    (point) => Math.abs(point.x) <= bracket.width / 2 && Math.abs(point.y - y) <= bracket.height / 2,
  );
  return { y, z: Math.max(...(under.length > 0 ? under : points).map((point) => point.z)) };
}

/** GetBracketWorld: the bracket goes along with all movements of its tooth. */
export function bracketPlace(tooth: ArrangedTooth, models: Models, rows: Rows): Matrix {
  const { y, z } = bracketOnModel(models, tooth.id);
  return inOrder(shift(0, y, z), facialPlace(tooth, rows));
}
