// SPDX-License-Identifier: AGPL-3.0-or-later
// Derived from the Windows program: SparksToothChart/Wpf3D/ChartLayer2D.cs (see NOTICE).

import type { Rgb } from "./arrange";
import type { FlatItem } from "./flat";
import { fontFamily } from "./font";

/** Draws the lines, fields and letters over the teeth, in their order. */
export function drawOverlay(context: CanvasRenderingContext2D, items: readonly FlatItem[]) {
  const { width, height } = context.canvas;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, width, height);
  for (const item of items) {
    context.fillStyle = cssColor(item.color);
    if (item.kind === "shape") {
      context.beginPath();
      for (const polygon of item.polygons) {
        polygon.forEach((point, index) => {
          if (index === 0) context.moveTo(point.x, point.y);
          else context.lineTo(point.x, point.y);
        });
        context.closePath();
      }
      context.fill("nonzero");
      continue;
    }
    context.font = `${item.font.size}px ${fontFamily}`;
    context.textBaseline = "alphabetic";
    const natural = context.measureText(item.text).width;
    // The letters are made as wide as Windows makes them, so that the text fits its place whatever font the computer has.
    const across = natural > 0 ? item.width / natural : 1;
    context.setTransform(across, 0, 0, 1, item.x, item.y + item.font.ascent);
    context.fillText(item.text, 0, 0);
    context.setTransform(1, 0, 0, 1, 0, 0);
  }
}

function cssColor({ r, g, b }: Rgb): string {
  return `rgb(${r} ${g} ${b})`;
}
