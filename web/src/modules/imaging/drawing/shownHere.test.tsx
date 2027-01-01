// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Schemas } from "../../../api/types";
import { AT_FIRST } from "../changes/layers";
import { placeInSlot } from "../layout";
import { madeUpMount } from "../testing";
import { drawnWords } from "./Drawings";
import { drawnOnImage, drawnOnMount, hiddenByMount } from "./shownHere";
import { lettersOf } from "./texts";

type Drawing = Schemas["ImageDrawingShown"];
const line = (more: Partial<Drawing>): Drawing => ({ DrawType: "Line", DrawingSegment: "1,1;2,2", ...more });
const found = { Service: "Pearl", Layer: 5 } as const;
const mount = {
  Items: madeUpMount.Items,
  Documents: madeUpMount.Documents as Schemas["DocumentShown"][],
  Drawings: [
    line({ ImageDrawNum: 1, MountNum: 7 }),
    line({ ImageDrawNum: 2, MountNum: 7, DocNum: 61, Finding: found }),
    line({ ImageDrawNum: 3, MountNum: 7, DocNum: 62, Finding: found }),
  ],
};
const place = (MountItemNum: number, ItemOrder: number) => ({ MountNum: 7, Description: "", MountItemNum, ItemOrder });
const numbers = (all: readonly { drawing: Drawing }[]) => all.map(({ drawing }) => drawing.ImageDrawNum);

test("on a mount all of it shows, and a finding only within the slot of its image", () => {
  const all = drawnOnMount(mount, AT_FIRST);
  expect(numbers(all)).toEqual([1, 2, 3]);
  expect(all.map(({ slot }) => slot)).toEqual([
    undefined,
    { x: 0, y: 0, width: 400, height: 300 },
    { x: 500, y: 0, width: 400, height: 300 },
  ]);
});

test("an image of a mount shows what lies over its slot, where it lies in the mount", () => {
  const Document = mount.Documents[1]?.Document ?? {};
  const size = { width: 800, height: 600 };
  const view = { Document, Place: place(22, 2), Drawings: [line({ ImageDrawNum: 9, DocNum: 62 })] };
  const all = drawnOnImage(view, mount, size, AT_FIRST);
  // Not the finding on another image, and not what was drawn on this one before it came into the mount.
  expect(numbers(all)).toEqual([1, 3]);
  expect(hiddenByMount(view)).toBe(1);
  // From the mount to the image, and with the image back into its slot: the same point.
  const [a, b, c, d, e, f] = all[0]?.matrix ?? [1, 0, 0, 1, 0, 0];
  const on = { x: a * 600 + c * 120 + e, y: b * 600 + d * 120 + f };
  const [k, l, m, n, o, p] = placeInSlot({ width: 400, height: 300 }, size, Document);
  expect(500 + k * on.x + m * on.y + o).toBeCloseTo(600);
  expect(l * on.x + n * on.y + p).toBeCloseTo(120);
  // Until the mount is read, nothing.
  expect(drawnOnImage(view, undefined, size, AT_FIRST)).toEqual([]);
  // Beside the mount, or in none, it is an image like any other.
  for (const Place of [null, place(30, -1)]) {
    expect(numbers(drawnOnImage({ ...view, Place }, mount, size, AT_FIRST))).toEqual([9]);
    expect(hiddenByMount({ ...view, Place })).toBe(0);
  }
});

test("letters are as large as in the Windows app: points of 96 to the inch", () => {
  const text = line({ DrawType: "Text", DrawText: "5,5;Hi; there", FontSize: 15 });
  expect(lettersOf(text)).toMatchObject({ text: "Hi; there", pixels: 20, height: 23 });
  // Smaller than one point, or larger than a hundred, nobody draws it.
  expect(lettersOf({ ...text, FontSize: 0 }).pixels).toBeCloseTo(4 / 3);
  expect(
    drawnWords([{ drawing: text }, { drawing: line({}) }, { drawing: line({ Finding: found }) }], {
      birthdate: true,
      ssn: true,
    }),
  ).toBe('Drawn on it: 1 line, the text "Hi; there". Found by the image analysis: 1 Caries - Progressed.');
});
