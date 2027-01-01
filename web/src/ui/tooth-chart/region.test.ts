// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { arrangeTeeth } from "./arrange";
import type { ChartContent, Treatment } from "./content";
import type { Group } from "./models";
import { changedRegion, regionOf, together } from "./region";
import { buildScene, type Scene } from "./scene";
import { xOf } from "./teeth";
import { testModels } from "./testModels";
import { fillingsAndCanals } from "./try/mouths";
import { viewOf } from "./view";

const view = viewOf(700, 524);

function sceneOf(content: ChartContent, before: Scene | null = null): Scene {
  const input = { content, teeth: arrangeTeeth(content), view, selected: new Set<never>(), focused: null };
  return buildScene(input, testModels, before);
}

const crown: Treatment = { kind: "crown", tooth: "12", color: "#c60000" };

test("a crown has the place of its tooth drawn anew, and nothing else", () => {
  const before = sceneOf({});
  const after = sceneOf({ treatments: [crown] }, before);
  const region = changedRegion(before, after, testModels);
  expect(region?.left).toBeGreaterThan(xOf("12") - 8);
  expect(region?.right).toBeLessThan(xOf("12") + 8);
  expect(region?.bottom).toBeGreaterThan(0);
  for (const item of after.solid.filter((one) => one.tooth === "12")) {
    const own = regionOf(item, testModels);
    expect(own.left > (region?.left ?? 0) && own.right < (region?.right ?? 0) && own.top < (region?.top ?? 0)).toBe(
      true,
    );
  }
  const missing = sceneOf({ teeth: [{ kind: "missing", tooth: "12" }] }, before);
  expect(changedRegion(before, missing, testModels)).toEqual(region);
  // What goes away leaves its place too.
  expect(changedRegion(after, sceneOf({}, after), testModels)).toEqual(region);
});

test("everything is drawn anew with another ground or size, and when nothing is known to have changed", () => {
  const before = sceneOf({});
  expect(changedRegion(before, sceneOf({ colors: { background: "#000000" } }, before), testModels)).toBeNull();
  expect(changedRegion(before, sceneOf({}, before), testModels)).toBeNull();
});

test("what is drawn at once leaves out nothing and mixes nothing", () => {
  const groups = new Map<string, Group>();
  for (const shape of testModels.shapes.values()) {
    for (const group of shape.groups) groups.set(`${shape.name} ${group.name}`, group);
  }
  const { solid } = sceneOf(fillingsAndCanals.content);
  const batches = together(solid, groups);
  const countOf = (items: typeof solid) =>
    items.reduce((sum, item) => sum + (groups.get(`${item.shape} ${item.group}`)?.count ?? 0), 0);
  expect(batches.reduce((sum, batch) => sum + batch.count, 0)).toBe(countOf(solid));
  expect(batches.length).toBeLessThan(solid.length / 2);
  const paintedAt = (color: string) => countOf(solid.filter((item) => JSON.stringify(item.color) === color));
  for (const color of new Set(solid.map((item) => JSON.stringify(item.color)))) {
    const inBatches = batches.filter((batch) => JSON.stringify(batch.item.color) === color);
    expect(
      inBatches.reduce((sum, batch) => sum + batch.count, 0),
      color,
    ).toBe(paintedAt(color));
  }
});
