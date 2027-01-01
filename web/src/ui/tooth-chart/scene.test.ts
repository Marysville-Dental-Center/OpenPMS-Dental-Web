// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { arrangeTeeth } from "./arrange";
import type { ChartContent, Treatment } from "./content";
import { materialOf } from "./light";
import { buildScene, type Scene } from "./scene";
import { type ToothId, teethInDrawingOrder } from "./teeth";
import { testModels } from "./testModels";
import { fillingsAndCanals, likeWindowsPicture, mixedTeeth, mouths, selectedInWindowsPicture } from "./try/mouths";
import { viewOf } from "./view";

type Options = {
  readonly selected?: readonly ToothId[];
  readonly before?: Scene;
  readonly width?: number;
  readonly height?: number;
  readonly focused?: ToothId;
};

function sceneOf(content: ChartContent, options: Options = {}): Scene {
  const input = {
    content,
    teeth: arrangeTeeth(content),
    view: viewOf(options.width ?? 410, options.height ?? 307),
    selected: new Set(options.selected),
    focused: options.focused ?? null,
  };
  return buildScene(input, testModels, options.before ?? null);
}

function flatNames(scene: Scene): string[] {
  return scene.flat.map((item) => item.what);
}

test("a change touches only the tooth it is about", () => {
  const before = sceneOf(fillingsAndCanals.content);
  expect(before.rebuilt).toEqual(teethInDrawingOrder);
  const added: Treatment = { kind: "filling", tooth: "12", surfaces: "DO", color: "#c60000" };
  const treatments = [...(fillingsAndCanals.content.treatments ?? []), added];
  const after = sceneOf({ ...fillingsAndCanals.content, treatments }, { before });
  expect(after.rebuilt).toEqual(["12"]);
  expect(after.hasNewSolid).toBe(true);
  for (const tooth of teethInDrawingOrder) {
    if (tooth !== "12") expect(after.parts.get(tooth), tooth).toBe(before.parts.get(tooth));
  }
});

test("a selection draws no tooth anew", () => {
  const before = sceneOf(mixedTeeth.content);
  const after = sceneOf(mixedTeeth.content, { before, selected: ["A"] });
  expect([after.rebuilt, after.hasNewSolid]).toEqual([[], false]);
  expect(flatNames(after)).toContain("field of A");
});

test("a primary tooth that goes away uncovers the permanent one under it", () => {
  const primary = { kind: "primary", tooth: "4" } as const;
  const before = sceneOf({ teeth: [primary] });
  const after = sceneOf({ teeth: [primary, { kind: "missing", tooth: "A" }] }, { before });
  expect(after.rebuilt).toEqual(["4", "A"]);
  const isOcclusal4 = (scene: Scene) => scene.pale.some((item) => item.what === "4 occlusal");
  expect([isOcclusal4(before), isOcclusal4(after)]).toEqual([false, true]);
});

test("another size builds all teeth anew", () => {
  const before = sceneOf({});
  expect(sceneOf({}, { before, width: 820, height: 614 }).rebuilt).toHaveLength(52);
});

test("lines and numbers lie over each other in the order of the Windows program", () => {
  const color = "#c60000";
  const names = flatNames(
    sceneOf(
      {
        treatments: [
          { kind: "buildup", tooth: "3", color },
          { kind: "rootCanal", tooth: "3", color },
          { kind: "extraction", tooth: "3", color },
          { kind: "sealant", tooth: "3", color },
          { kind: "watch", tooth: "3", color },
          { kind: "text", tooth: "4", text: "abc", color },
        ],
        drawings: [
          {
            color,
            points: [
              { x: 1, y: 1 },
              { x: 9, y: 9 },
            ],
          },
        ],
        labels: [{ text: "note", color, at: { x: 5, y: 5 } }],
      },
      { selected: ["1"] },
    ),
  );
  const firsts = [...new Set(names)].filter((name) => !/^number (?!1$)/.test(name));
  expect(firsts).toEqual([
    "big X of 3",
    "root canal of 3",
    "build-up of 3",
    "sealant of 3",
    "watch of 3",
    "text of 4",
    "drawing 0",
    "center line",
    "field of 1",
    "number 1",
    "label 0",
  ]);
});

test("numbers, fields and the middle line stand where the picture of the Windows program has them", () => {
  // Read from docs/screenshots/tooth-chart.png of its repository, 926 by 858 pixels.
  const scene = sceneOf(likeWindowsPicture, { selected: selectedInWindowsPicture, width: 926, height: 858 });
  const corners = (what: string) => {
    const item = scene.flat.find((one) => one.what === what);
    const points = item?.kind === "shape" ? item.polygons.flat() : [];
    const across = points.map((point) => point.x);
    const down = points.map((point) => point.y);
    return [Math.min(...across), Math.min(...down), Math.max(...across), Math.max(...down)];
  };
  expect(corners("field of 3")).toEqual([162, 407, 174, 424]);
  expect(corners("field of 19")).toEqual([711, 435, 736, 452]);
  expect(corners("center line")).toEqual([0, 428, 926, 431]);
});

test("what shines how much", () => {
  const scene = sceneOf({ treatments: [{ kind: "crown", tooth: "3", color: "#c60000" }] });
  const shine = (tooth: ToothId, group: string) =>
    scene.solid.find((item) => item.tooth === tooth && item.group === group)?.shine;
  expect([shine("3", "enamel"), shine("3", "root"), shine("2", "enamel"), shine("2", "root")]).toEqual([
    1, 0.1, 0.4, 0.1,
  ]);
  // Light from the front gives back the whole color: 0.4 without a lamp and 0.6 from it.
  const { ambient, diffuse } = materialOf({ r: 250, g: 0, b: 0 }, 0.4, true);
  expect(ambient[0] + diffuse[0]).toBeCloseTo(250 / 255, 2);
  expect(materialOf({ r: 198, g: 0, b: 0 }, 1, false)).toEqual({
    ambient: [198 / 255, 0, 0],
    diffuse: [0, 0, 0],
    specular: 0,
  });
});

test("a space maintainer spans the empty places side by side, and never a tooth", () => {
  const color = "#c60000";
  const names = (content: ChartContent) =>
    sceneOf(content)
      .solid.map((item) => item.what)
      .filter((what) => what.startsWith("space"));
  const treatments = (["18", "19", "20", "21"] as const).map(
    (tooth) => ({ kind: "spaceMaintainer", tooth, color }) as const,
  );
  const teeth = (["19", "20"] as const).map((tooth) => ({ kind: "missing", tooth }) as const);
  expect(names({ teeth, treatments })).toEqual(["space maintainer 19,20"]);
  expect(names({ treatments })).toEqual([]);
});

test("for ortho only the teeth seen from the cheek are drawn, with brackets and wires", () => {
  const color = "#b4b4b4";
  const content: ChartContent = {
    isOrtho: true,
    treatments: [
      { kind: "bracket", tooth: "8", color },
      { kind: "bracket", tooth: "9", color },
      { kind: "sealant", tooth: "3", color },
    ],
    wires: [
      { kind: "wire", from: "8", to: "9", color },
      { kind: "inBracket", tooth: "8", color },
    ],
  };
  const scene = sceneOf(content);
  expect(scene.solid.some((item) => item.what.endsWith("occlusal"))).toBe(false);
  expect(scene.solid.filter((item) => item.what.startsWith("bracket of 8"))).toHaveLength(5);
  expect(flatNames(scene)).toEqual(expect.arrayContaining(["wire 8-9", "wire in bracket of 8"]));
  expect(flatNames(scene)).not.toContain("sealant of 3");
});

test("the tooth of the keyboard is framed", () => {
  expect(flatNames(sceneOf({}, { focused: "3" }))).toContain("frame of 3");
});

test("all made-up mouths can be built, in all sizes", () => {
  for (const { name, content } of mouths) {
    for (const [width, height] of [
      [1, 1],
      [410, 307],
      [300, 900],
      [1600, 500],
    ] as const) {
      const scene = sceneOf(content, { width, height });
      const numbers = scene.flat.flatMap((item) =>
        item.kind === "text" ? { x: item.x, y: item.y } : item.polygons.flat(),
      );
      expect(JSON.stringify(numbers), name).not.toContain("null"); // what NaN and infinity become
    }
  }
});
