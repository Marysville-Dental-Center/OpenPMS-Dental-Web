// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { drawingNear, textPlace, withDraft } from "./tools";
import { toDrawing, viewOf } from "./view";

const line = {
  id: 1,
  color: "#000000" as const,
  points: [
    { x: 10, y: 10 },
    { x: 110, y: 10 },
  ],
};
const dot = { id: 2, color: "#000000" as const, points: [{ x: 200, y: 200 }] };

test("a drawing is near when its line is, not only its ends", () => {
  expect(drawingNear([line, dot], { x: 60, y: 15 }, 8)?.id).toBe(1);
  expect(drawingNear([line, dot], { x: 60, y: 19 }, 8)).toBeUndefined();
  expect(drawingNear([line, dot], { x: 120, y: 10 }, 8)).toBeUndefined();
  expect(drawingNear([line, dot], { x: 203, y: 204 }, 8)?.id).toBe(2);
});

test("a place on the screen is the same in the stored space at any size, and never outside", () => {
  expect(toDrawing(viewOf(820, 614), { x: 410, y: 307 })).toEqual({ x: 205, y: 153.5 });
  expect(toDrawing(viewOf(410, 307), { x: -5, y: 400 })).toEqual({ x: 0, y: 307 });
  expect(textPlace({ x: 12.5, y: -3 })).toEqual({ x: 13, y: 0 });
});

test("the chart shows a stroke and a text on its way before they are stored", () => {
  const content = {
    drawings: [line],
    labels: [{ id: 3, text: "here", color: "#000000" as const, at: { x: 1, y: 1 } }],
  };
  const shown = withDraft(content, { stroke: dot, label: { id: 3, at: { x: 9, y: 9 } } });
  expect(shown.drawings).toEqual([line, dot]);
  expect(shown.labels[0]?.at).toEqual({ x: 9, y: 9 });
});
