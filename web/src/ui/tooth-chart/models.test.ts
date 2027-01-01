// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { groupsOfSurface } from "./arrange";
import { surfaces } from "./content";
import { cornerPoint, readModels, vertexSize } from "./models";
import { rootCanalsOf } from "./rootCanals";
import { hasSurface, shapeOf, teethInDrawingOrder } from "./teeth";
import { modelFile, testModels } from "./testModels";

test("the file has all models, and every triangle has its vertices", () => {
  expect(testModels.shapes.size).toBe(26);
  const count = testModels.vertices.byteLength / vertexSize;
  expect(testModels.corners.every((vertex) => vertex < count)).toBe(true);
  const first = testModels.shapes.get("1");
  // As many triangles as tools/tooth_models.py says that it made.
  expect(first?.groups.reduce((sum, group) => sum + group.count / 3, 0)).toBe(9484);
});

test("every tooth has a model with a crown, a root, a build-up, its surfaces and its canals", () => {
  for (const tooth of teethInDrawingOrder) {
    const names = testModels.shapes.get(shapeOf(tooth).shape)?.groups.map((group) => group.name) ?? [];
    expect(names, tooth).toEqual(expect.arrayContaining(["enamel", "root", "buildup"]));
    for (const surface of surfaces) {
      // On some teeth all of L lies within the band at the gum line.
      const own = groupsOfSurface[surface].slice(0, surface === "L" ? 2 : 1);
      expect(
        names.some((one) => own.includes(one)),
        `${tooth} ${surface}`,
      ).toBe(hasSurface(tooth, surface));
    }
    expect(rootCanalsOf(tooth).length, tooth).toBeGreaterThan(0);
  }
});

/** The middle of a part, in mm of the model. */
function middleOf(shape: string, name: string) {
  const group = testModels.shapes.get(shape)?.groups.find((one) => one.name === name);
  if (!group) return null;
  const sum = { x: 0, y: 0, z: 0 };
  for (let i = group.start; i < group.start + group.count; i++) {
    const point = cornerPoint(testModels, i);
    for (const axis of ["x", "y", "z"] as const) sum[axis] += point[axis] / group.count;
  }
  return sum;
}

test("after refining, the triangles of each surface still lie where that surface is", () => {
  for (const [shape] of testModels.shapes) {
    if (shape === "implant" || shape === "box") continue;
    const at = (name: string) => middleOf(shape, name) ?? { x: Number.NaN, y: Number.NaN, z: Number.NaN };
    // All models are teeth of the right side: mesial is toward the middle, which is to the right, and the cheek toward the eye.
    expect(at("M").x, `${shape} M, D`).toBeGreaterThan(at("D").x + 2);
    const lingual = middleOf(shape, "L") ?? at("LLV");
    expect(at("V").z, `${shape} V, L`).toBeGreaterThan(lingual.z + 2);
    expect(at("V").z, `${shape} V, LV`).toBeGreaterThan(at("LV").z + 2);
    const isAbove = shape in { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1, A: 1, B: 1, C: 1, D: 1, E: 1 };
    const fromNeck = (name: string) => (isAbove ? -at(name).y : at(name).y);
    const biting = middleOf(shape, "O") ? "O" : "I";
    for (const name of ["V", "LV"]) {
      expect(fromNeck(name), `${shape} ${biting}, ${name}`).toBeLessThan(fromNeck(biting));
    }
    expect(fromNeck("LV"), `${shape} LV`).toBeLessThan(3.5);
    expect(fromNeck("root"), `${shape} root`).toBeLessThan(0);
  }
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
