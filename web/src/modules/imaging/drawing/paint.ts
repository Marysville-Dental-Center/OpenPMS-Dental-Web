// SPDX-License-Identifier: AGPL-3.0-or-later
// What is drawn, on a sheet that leaves the program: the same as Drawings.tsx shows.
import type { Orientation, Size } from "../../../ui/image-viewer/geometry";
import { isClear, pointsOf, wordsOf } from "../changes/drawings";
import { AS_TAKEN, inkOf, LEAST, WIDE } from "./ink";
import type { ShownDrawing } from "./shownHere";
import { BASE, FAMILY, lettersOf } from "./texts";

/** The pen is at pixels of the image or mount already. `zoom`: so many points of the sheet are one of them. */
export function paintDrawings(
  pen: CanvasRenderingContext2D,
  drawings: readonly ShownDrawing[],
  size: Size,
  zoom: number,
  lie: Pick<Orientation, "turn" | "flipped"> = AS_TAKEN,
): void {
  for (const { drawing, slot, matrix } of drawings) {
    const { x, y, width, height } = slot ?? { x: 0, y: 0, ...size };
    const { color, opacity } = inkOf(drawing.ColorDraw);
    pen.save();
    pen.beginPath();
    pen.rect(x, y, width, height);
    pen.clip();
    if (matrix) pen.transform(...matrix);
    if (drawing.DrawType === "Text") {
      const at = wordsOf(drawing);
      const { text, pixels, beside, ...box } = lettersOf(drawing);
      const { turn, flipped } = matrix ? AS_TAKEN : lie;
      pen.translate(at.x, at.y);
      if (flipped) pen.scale(-1, 1);
      pen.rotate((-turn * Math.PI) / 180);
      if (flipped) pen.translate(-box.width, 0);
      const ground = drawing.ColorBack ?? 0;
      if (!isClear(ground)) {
        pen.fillStyle = inkOf(ground).color;
        pen.fillRect(0, 0, box.width, box.height);
      }
      pen.globalAlpha = opacity;
      pen.fillStyle = color;
      pen.font = `${pixels}px ${FAMILY}`;
      pen.textBaseline = "alphabetic";
      pen.fillText(text, beside, BASE * pixels);
    } else {
      pen.globalAlpha = opacity;
      pen.beginPath();
      for (const point of pointsOf(drawing)) pen.lineTo(point.x, point.y);
      if (drawing.DrawType === "Polygon") {
        pen.fillStyle = color;
        pen.fill("evenodd");
      } else {
        const scale = zoom * (matrix ? Math.hypot(matrix[0], matrix[1]) : 1);
        pen.strokeStyle = color;
        pen.lineWidth = Math.max(WIDE, LEAST / scale);
        pen.lineCap = "round";
        pen.lineJoin = "round";
        pen.stroke();
      }
    }
    pen.restore();
  }
}
