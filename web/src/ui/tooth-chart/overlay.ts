// SPDX-License-Identifier: AGPL-3.0-or-later
// Derived from the Windows program: SparksToothChart/Wpf3D/ChartLayer2D.cs (see NOTICE).

import type { Rgb } from "./arrange";
import type { FlatItem } from "./flat";
import { fontFamily, fontWeight } from "./font";
import type { Scene } from "./scene";

/** The ground in its color, and on it what lies under the teeth. */
export function drawGround(context: CanvasRenderingContext2D, scene: Scene) {
  drawOverlay(context, scene.under);
  context.globalCompositeOperation = "destination-over";
  context.fillStyle = cssColor(scene.background);
  context.fillRect(0, 0, context.canvas.width, context.canvas.height);
  context.globalCompositeOperation = "source-over";
}

/** Draws the lines, fields and letters of one of the flat layers, in their order. */
export function drawOverlay(context: CanvasRenderingContext2D, items: readonly FlatItem[]) {
  const { width, height } = context.canvas;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.globalAlpha = 1;
  context.clearRect(0, 0, width, height);
  context.lineJoin = "round";
  for (const item of items) {
    context.globalAlpha = item.opacity ?? 1;
    context.fillStyle = cssColor(item.color);
    if (item.halo) {
      context.strokeStyle = cssColor(item.halo.color, 0.85);
      context.lineWidth = 2 * item.halo.width;
    }
    if (item.kind === "field") {
      context.beginPath();
      context.roundRect(item.x, item.y, item.width, item.height, item.radius);
      context.fill();
      if (item.line) {
        context.globalAlpha = 1;
        context.strokeStyle = cssColor(item.line.color, item.line.opacity);
        context.lineWidth = item.line.width;
        context.stroke();
      }
      continue;
    }
    if (item.kind === "shape") {
      context.beginPath();
      for (const polygon of item.polygons) {
        polygon.forEach((point, index) => {
          if (index === 0) context.moveTo(point.x, point.y);
          else context.lineTo(point.x, point.y);
        });
        context.closePath();
      }
      if (item.halo) context.stroke();
      context.fill("nonzero");
      continue;
    }
    context.font = `${fontWeight} ${item.font.size}px ${fontFamily}`;
    context.textBaseline = "alphabetic";
    const natural = context.measureText(item.text).width;
    // The text takes the room that was reckoned for it, whatever font the computer has.
    const across = natural > 0 ? item.width / natural : 1;
    context.setTransform(across, 0, 0, 1, item.x, item.y + item.font.ascent);
    if (item.halo) context.strokeText(item.text, 0, 0);
    context.fillText(item.text, 0, 0);
    context.setTransform(1, 0, 0, 1, 0, 0);
  }
  context.globalAlpha = 1;
}

function cssColor({ r, g, b }: Rgb, opacity = 1): string {
  return `rgb(${r} ${g} ${b} / ${opacity})`;
}
