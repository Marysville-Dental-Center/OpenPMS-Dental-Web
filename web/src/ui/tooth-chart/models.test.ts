// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { groupsOfSurface, shapesWithBandFromL } from "./arrange";
import { surfaces } from "./content";
import { cornerPoint, readModels } from "./models";
import { rootCanalsOf } from "./rootCanals";
import { hasSurface, shapeOf, teethInDrawingOrder } from "./teeth";
import { modelFile, testModels } from "./testModels";

test("the file has all models, and every triangle has its vertices", () => {
  expect(testModels.shapes.size).toBe(26);
  const count = testModels.vertices.length / 6;
  expect(testModels.corners.every((vertex) => vertex < count)).toBe(true);
  const first = testModels.shapes.get("1");
  // As many triangles as tools/tooth_models.py counted in the .obj file.
  expect(first?.groups.reduce((sum, group) => sum + group.count / 3, 0)).toBe(821);
});

test("every tooth has a model with a crown, a root, a build-up, its surfaces and its canals", () => {
  for (const tooth of teethInDrawingOrder) {
    const names = testModels.shapes.get(shapeOf(tooth).shape)?.groups.map((group) => group.name) ?? [];
    expect(names, tooth).toEqual(expect.arrayContaining(["enamel", "root", "buildup"]));
    for (const surface of surfaces) {
      const [name] = groupsOfSurface[surface];
      expect(
        names.some((one) => one === name),
        `${tooth} ${surface}`,
      ).toBe(hasSurface(tooth, surface));
    }
    expect(rootCanalsOf(tooth).length, tooth).toBeGreaterThan(0);
  }
});

test("the rules know on which teeth the lingual band belongs to L", () => {
  const found = [...testModels.shapes.values()].filter((shape) => shape.isBandFromL).map((shape) => shape.name);
  expect(new Set(found)).toEqual(shapesWithBandFromL);
});

test("triangles run counter-clockwise as seen from where they face", () => {
  const group = testModels.shapes.get("box")?.groups[0];
  expect(group?.count).toBe(36);
  for (let i = group?.start ?? 0; i < (group?.start ?? 0) + 36; i += 3) {
    const [a, b, c] = [i, i + 1, i + 2].map((corner) => cornerPoint(testModels, corner));
    if (!a || !b || !c) throw new Error("no triangle");
    const across = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    // Seen from the front only the side at z = 0.5 faces the eye.
    if (Math.abs(across) > 0.5) expect(Math.sign(across)).toBe(Math.sign(a.z));
  }
});

test("a file that is none, or is cut off, is refused", () => {
  const file = modelFile();
  expect(() => readModels(new ArrayBuffer(100))).toThrow("no file of tooth models");
  expect(() => readModels(file.slice(0, file.byteLength - 2))).toThrow("cut off");
});
