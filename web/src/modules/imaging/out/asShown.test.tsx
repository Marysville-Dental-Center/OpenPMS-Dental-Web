// SPDX-License-Identifier: AGPL-3.0-or-later
import { beforeEach, expect, test, vi } from "vitest";
import type { MountedDocument } from "../answers";
import type { Drawing } from "../changes/drawings";
import { asShown } from "./asShown";

const { bitmap, done } = vi.hoisted(() => ({ bitmap: { width: 0, height: 0 }, done: [] as unknown[][] }));
/** There is no canvas here: what a pen would do is written down. */
vi.mock("./canvas", () => ({
  readPicture: async () => ({ ...bitmap, close: () => {} }),
  newSheet: (width: number, height: number) => {
    const pen = new Proxy(
      {},
      {
        get:
          (_, name) =>
          (...given: unknown[]) => {
            done.push([name, ...given]);
            return { width: 10 };
          },
        set: () => true,
      },
    );
    return { pen, width, height };
  },
}));

const asked: string[] = [];
beforeEach(() => {
  asked.length = 0;
  done.length = 0;
  vi.stubGlobal("fetch", async (address: string) => {
    asked.push(address);
    // The stored file itself, which says no size.
    return new Response(new Blob(["x"]), { headers: { "Content-Type": "image/jpeg" } });
  });
});

const document = { DocNum: 7, PatNum: 3 } as MountedDocument;
const line = { ImageDrawNum: 1, DocNum: 7, DrawType: "Line", DrawingSegment: "5000,100;5990,3990" } as Drawing;
const drawn = () => [{ drawing: line }];

test("an image of more than 4,096 points is exported with each of its points and with what is drawn on it", async () => {
  Object.assign(bitmap, { width: 6000, height: 4000 });
  const { sheet, notes } = await asShown({ is: "image", document }, 3, { isWhole: true, drawn });
  expect(asked).toEqual(["/app/images/7/Whole?"]);
  expect([sheet.width, sheet.height]).toEqual([6000, 4000]);
  expect(notes).toEqual([]);
  const names = done.map(([name]) => name);
  // Over the picture, at the same points of it.
  expect(done.find(([name]) => name === "setTransform")).toEqual(["setTransform", 1, 0, 0, 1, 0, 0]);
  expect(done.filter(([name]) => name === "lineTo")).toEqual([
    ["lineTo", 5000, 100],
    ["lineTo", 5990, 3990],
  ]);
  expect(names.indexOf("stroke")).toBeGreaterThan(names.indexOf("drawImage"));
});

test("one that no browser can draw so large gets smaller together with its drawings, and says so", async () => {
  Object.assign(bitmap, { width: 32_768, height: 4000 });
  const { sheet, notes } = await asShown({ is: "image", document }, 3, { isWhole: true, drawn });
  expect([sheet.width, sheet.height]).toEqual([16_384, 2000]);
  expect(notes).toEqual(["It was made smaller, to 16384 pixels on its longer side."]);
  expect(done.find(([name]) => name === "setTransform")).toEqual(["setTransform", 0.5, 0, 0, 0.5, 0, 0]);
  expect(done.filter(([name]) => name === "stroke")).toHaveLength(1);
});
