// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { arrangeTeeth, readColor } from "./arrange";
import type { ChartContent, Treatment } from "./content";
import { type Angle, normalLook } from "./look";
import { buildScene, type Scene } from "./scene";
import { type ToothId, teethInDrawingOrder, xOf } from "./teeth";
import { testModels } from "./testModels";
import { fillingsAndCanals, mixedTeeth, mouths } from "./try/mouths";
import { viewOf } from "./view";

type Options = {
  readonly selected?: readonly ToothId[];
  readonly before?: Scene;
  readonly width?: number;
  readonly height?: number;
  readonly density?: number;
  readonly focused?: ToothId;
  readonly angle?: Partial<Angle>;
};

function sceneOf(content: ChartContent, options: Options = {}): Scene {
  const input = {
    content,
    teeth: arrangeTeeth(content),
    view: viewOf(options.width ?? 410, options.height ?? 307, options.density),
    selected: new Set(options.selected),
    focused: options.focused ?? null,
    angle: { tilt: 0, turn: 0, isFromTongue: false, ...options.angle },
  };
  return buildScene(input, testModels, options.before ?? null);
}

const inputOf = (content: ChartContent) => ({
  ...{ content, teeth: arrangeTeeth(content), view: viewOf(410, 307), selected: new Set<never>(), focused: null },
});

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

test("lines and numbers lie over each other in this order, and what is in a tooth under them", () => {
  const color = "#c60000";
  const scene = sceneOf(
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
  );
  const names = flatNames(scene);
  const firsts = [...new Set(names)].filter((name) => !/^number (?!1$)/.test(name) && !/^ground of (?!2$)/.test(name));
  expect(firsts).toEqual([
    "big X of 3",
    "sealant of 3",
    "watch of 3",
    "text of 4",
    "ground of 2",
    "drawing 0",
    "center line",
    "field of 1",
    "number 1",
    "label 0",
  ]);
  expect(new Set(scene.canals.map((canal) => canal.what))).toEqual(new Set(["root canal of 3"]));
  expect(scene.posts.map((post) => post.what)).toEqual(["build-up of 3"]);
  expect(scene.under.map((item) => item.what)).toEqual(["column of 1"]);
});

test("numbers stand in the middle of their columns, near the line, and large enough to be read", () => {
  for (const [width, density] of [
    [272, 1],
    [336, 1],
    [672, 2],
    [1280, 1],
  ] as const) {
    const scene = sceneOf({ teeth: [{ kind: "primary", tooth: "4" }] }, { width, height: width * 0.75, density });
    const view = viewOf(width, width * 0.75, density);
    const inCss = view.scale / density;
    const numbers = scene.flat.flatMap((item) => (item.kind === "text" ? [item] : []));
    for (const [tooth, isPermanent] of [
      ["3", true],
      ["25", true],
      ["A", false],
    ] as const) {
      const number = numbers.find((item) => item.what === `number ${tooth}`);
      if (!number) throw new Error(`no number ${tooth}`);
      const middle = (number.x + number.width / 2 - width / 2) / view.scale;
      const shift = tooth === "A" ? -0.5 : tooth === "3" ? -1 : 0;
      expect(Math.abs(middle - xOf(tooth) - shift), tooth).toBeLessThan(0.05);
      // A click is for a primary tooth further out than 5.1 mm (selecting.ts).
      const line =
        Math.abs(number.y + number.font.ascent - (0.71 * number.font.size) / 2 - view.height / 2) / view.scale;
      if (isPermanent) expect(line, tooth).toBeLessThan(4.4);
      else expect(line, tooth).toBeGreaterThan(5.1);
      expect(number.font.size / density, `${tooth} at ${width}`).toBeGreaterThanOrEqual(11);
      // 25 and 26 stand in columns of 5 mm.
      if (tooth === "25") expect(number.width / density).toBeLessThan(4.5 * inCss);
    }
  }
});

test("what each part is made of, and where a border is seen", () => {
  const scene = sceneOf({
    treatments: [
      { kind: "crown", tooth: "3", color: "#c60000" },
      { kind: "filling", tooth: "2", surfaces: "MO", color: "#c60000" },
      { kind: "rootCanal", tooth: "2", color: "#c60000" },
      { kind: "sealant", tooth: "5", color: "#c60000" },
    ],
  });
  const part = (tooth: ToothId, group: string) => {
    const item = scene.solid.find((one) => one.tooth === tooth && one.group === group);
    const next = testModels.shapes.get(tooth)?.groups.find((one) => one.name === group)?.next ?? [];
    return { ...item, seen: next.filter((_, place) => item?.borders[place] !== 0) };
  };
  expect([part("3", "enamel").material, part("3", "root").material]).toEqual(["ceramic", "root"]);
  expect([part("2", "M").material, part("2", "B").material]).toEqual(["filling", "enamel"]);
  expect([part("2", "root").isGlass, part("3", "root").isGlass]).toEqual([true, false]);
  expect([part("5", "O").film, part("2", "O").film]).toEqual([readColor("#c60000"), null]);
  // A filling on M and O is one piece, and a crown ends at the root.
  expect(part("2", "O").seen).toContain("enamel");
  expect(part("2", "O").seen).not.toContain("M");
  expect(part("3", "enamel").seen).toEqual(["root"]);
});

test("from the tongue each tooth keeps its place, the chewing side stays, and what was drawn by hand is left out", () => {
  const [front, back] = [false, true].map((isFromTongue) =>
    sceneOf(fillingsAndCanals.content, { angle: { isFromTongue } }),
  );
  if (!front || !back) throw new Error("no scene");
  const itemsOf = (scene: Scene, what: string) => scene.solid.filter((item) => item.what === what);
  for (const [index, item] of itemsOf(back, "3 facial").entries()) {
    const other = itemsOf(front, "3 facial")[index]?.matrix;
    // Mesial stays toward the middle: only near and far are exchanged.
    expect([item.matrix.xx, item.matrix.tx, item.matrix.ty]).toEqual([other?.xx, other?.tx, other?.ty]);
    expect(item.matrix.zz).toBe(-(other?.zz ?? 0));
  }
  expect(itemsOf(back, "3 occlusal")).toEqual(itemsOf(front, "3 occlusal"));
  expect(back.canals.map(({ what }) => what)).toEqual(front.canals.map(({ what }) => what));
  expect(flatNames(front)).toEqual(expect.arrayContaining(["drawing 0", "label 0", "watch of 15"]));
  expect(flatNames(back)).toContain("watch of 15");
  expect(flatNames(back).filter((name) => /^(drawing|label)/.test(name))).toEqual([]);
});

test("tilted and turned the outer rows go along, the chewing row only turns, and the normal view is as without an angle", () => {
  const { content } = fillingsAndCanals;
  const matrixOf = (scene: Scene, what: string) => scene.solid.find((item) => item.what === what)?.matrix;
  const normal = sceneOf(content);
  const tilted = sceneOf(content, { angle: { tilt: 40 } });
  const turned = sceneOf(content, { angle: { turn: 30 } });
  expect(matrixOf(tilted, "3 occlusal")).toEqual(matrixOf(normal, "3 occlusal"));
  expect(matrixOf(turned, "3 occlusal")).not.toEqual(matrixOf(normal, "3 occlusal"));
  // Each tooth stays at its place, and both jaws bring the chewing side to the front: what lies toward it comes nearer.
  for (const [tooth, toChewing] of [
    ["3", -1],
    ["30", 1],
  ] as const) {
    const [before, after] = [matrixOf(normal, `${tooth} facial`), matrixOf(tilted, `${tooth} facial`)];
    expect([after?.tx, after?.ty]).toEqual([before?.tx, before?.ty]);
    expect((after?.yz ?? 0) * toChewing).toBeGreaterThan(0.5);
  }
  expect(buildScene({ ...inputOf(content), angle: normalLook }, testModels, null).solid).toEqual(
    buildScene(inputOf(content), testModels, null).solid,
  );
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
        item.kind === "shape" ? item.polygons.flat() : { x: item.x, y: item.y },
      );
      expect(JSON.stringify(numbers), name).not.toContain("null"); // what NaN and infinity become
    }
  }
});
