// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  arrangeTeeth,
  hasNumber,
  isOnlyRoot,
  isSeenFromAbove,
  isSeenFromCheek,
  isUnerupted,
  readColor,
  readSurfaces,
} from "./arrange";
import type { ChartContent } from "./content";
import type { ToothId } from "./teeth";

const red = "#c60000";
const blue = "#0000b5";

function toothIn(content: ChartContent, id: ToothId) {
  const tooth = arrangeTeeth(content).get(id);
  if (!tooth) throw new Error(`no tooth ${id}`);
  return tooth;
}

test("without anything said, the permanent teeth are there and the primary ones aren't", () => {
  expect(toothIn({}, "8").isVisible).toBe(true);
  expect(toothIn({}, "E").isVisible).toBe(false);
  expect(hasNumber(arrangeTeeth({}), "E")).toBe(false);
});

test("a primary tooth shows, and the permanent one waits in the bone", () => {
  const teeth = arrangeTeeth({ teeth: [{ kind: "primary", tooth: "4" }] });
  expect(teeth.get("A")).toMatchObject({ isVisible: true, shiftM: -0.5 });
  expect(teeth.get("4")).toMatchObject({ shiftO: -12, hasPrimaryLetter: true });
  expect(teeth.get("2")?.shiftM).toBe(-1);
  expect(teeth.get("14")?.shiftM).toBe(0);
  const waiting = teeth.get("4");
  expect(waiting && isUnerupted(waiting)).toBe(true);
  expect(waiting && isSeenFromAbove(waiting, true)).toBe(false);
  expect(hasNumber(teeth, "A")).toBe(true);
});

test("primary teeth are set first, so that one can be missing whatever the order", () => {
  const content: ChartContent = {
    teeth: [
      { kind: "missing", tooth: "A" },
      { kind: "primary", tooth: "4" },
    ],
  };
  expect(toothIn(content, "A").isVisible).toBe(false);
});

test("21 moves L, the primary tooth in its place", () => {
  const content: ChartContent = { teeth: [{ kind: "primary", tooth: "21" }] };
  expect([toothIn(content, "J").shiftM, toothIn(content, "L").shiftM]).toEqual([0, 0.5]);
});

test("movements add up", () => {
  const content: ChartContent = {
    teeth: [
      { kind: "moved", tooth: "3", shiftM: 2, tipB: 5 },
      { kind: "moved", tooth: "3", shiftM: -0.5, rotate: 10 },
    ],
  };
  expect(toothIn(content, "3")).toMatchObject({ shiftM: 1.5, tipB: 5, rotate: 10, tipM: 0 });
});

test("a filling paints its surfaces, and a later one paints over it", () => {
  const tooth = toothIn(
    {
      treatments: [
        { kind: "filling", tooth: "8", surfaces: "MIL", color: red },
        { kind: "filling", tooth: "8", surfaces: "M", color: blue },
      ],
    },
    "8",
  );
  expect(tooth.paint).toEqual({
    M: readColor(blue),
    MF: readColor(blue),
    I: readColor(red),
    IF: readColor(red),
    L: readColor(red),
  });
});

test("L5 is the band at the gum line; only on lower first premolars does L paint it too", () => {
  const painted = (tooth: ToothId, surfaces: string) =>
    Object.keys(toothIn({ treatments: [{ kind: "filling", tooth, surfaces, color: red }] }, tooth).paint);
  expect(painted("30", "L5")).toEqual(["LV"]);
  expect(painted("30", "L")).toEqual(["L"]);
  expect(painted("28", "L")).toEqual(["L", "LV"]);
  expect(painted("21", "L")).toEqual(["L", "LV"]);
  expect(readSurfaces("ML5?D")).toEqual(["M", "L5", "D"]);
});

test("a part of a bridge is a pontic only where the tooth is gone", () => {
  const content: ChartContent = {
    teeth: [{ kind: "missing", tooth: "4" }],
    treatments: [
      { kind: "bridge", tooth: "3", color: red },
      { kind: "bridge", tooth: "4", color: red },
    ],
  };
  expect(toothIn(content, "3")).toMatchObject({ isCrown: true, isPontic: false, isRootHidden: false });
  const pontic = toothIn(content, "4");
  expect(pontic).toMatchObject({ isCrown: false, isPontic: true, isRootHidden: true });
  expect([isSeenFromCheek(pontic), isSeenFromAbove(pontic, false)]).toEqual([true, false]);
});

test("a crown on a missing tooth shows only with an implant", () => {
  const teeth = [{ kind: "missing", tooth: "3" }] as const;
  const crown = { kind: "crown", tooth: "3", color: red } as const;
  const implant = { kind: "implant", tooth: "3", color: blue } as const;
  expect(isSeenFromCheek(toothIn({ teeth, treatments: [crown] }, "3"))).toBe(false);
  const both = toothIn({ teeth, treatments: [crown, implant] }, "3");
  expect([isSeenFromCheek(both), isSeenFromAbove(both, false), both.isRootHidden]).toEqual([true, true, true]);
});

test("a retained root is gone with its tooth", () => {
  const treatments = [{ kind: "retainedRoot", tooth: "5", color: red }] as const;
  expect(isOnlyRoot(toothIn({ treatments }, "5"))).toBe(true);
  expect(isOnlyRoot(toothIn({ treatments, teeth: [{ kind: "missing", tooth: "5" }] }, "5"))).toBe(false);
});

test("the text W is a watch", () => {
  const tooth = toothIn({ treatments: [{ kind: "text", tooth: "5", text: "W", color: red }] }, "5");
  expect([tooth.watch, tooth.text]).toEqual([readColor(red), null]);
});

test("a color has to be one", () => {
  expect(readColor("#0a10ff")).toEqual({ r: 10, g: 16, b: 255 });
  expect(() => readColor("#fff")).toThrow("#fff");
});
