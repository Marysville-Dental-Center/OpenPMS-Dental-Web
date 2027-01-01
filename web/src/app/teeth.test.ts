// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { areaShown, placeOfTooth, rangeShown, toothShown } from "./teeth";

test("a tooth in the practice's numbers", () => {
  const all = (tooth: string) =>
    (["universal", "fdi", "haderup", "palmer"] as const).map((numbering) => toothShown(tooth, numbering));
  expect(all("3")).toEqual(["3", "16", "6+", "UR6"]);
  expect(all("24")).toEqual(["24", "31", "-1", "LL1"]);
  expect(all("A")).toEqual(["A", "55", "A", "URE"]);
  expect(all("")).toEqual(["", "", "", ""]);
  // Supernumerary teeth have a number only in the American way; Canada writes 99.
  expect(all("51")).toEqual(["51", "99", "-", "-"]);
});

test("where a tooth stands: primary and extra teeth beside the ones they belong to, nothing first", () => {
  expect(["", "x", "1", "A", "AS", "51", "32"].map(placeOfTooth)).toEqual([-1, -1, 1, 4, 4, 1, 32]);
});

test("three teeth in a row make a dash, but not from one jaw into the other", () => {
  expect(rangeShown("3", "universal")).toBe("3");
  expect(rangeShown("3,2", "universal")).toBe("3,2");
  expect(rangeShown("5, 2,4,3,9", "universal")).toBe("2-5,9");
  expect(rangeShown("14,15,16,17,18", "universal")).toBe("14-16,17,18");
  expect(rangeShown("A,B,C", "universal")).toBe("A-C");
  expect(rangeShown("2,3,4", "fdi")).toBe("17-15");
  expect(rangeShown("2,old", "universal")).toBe("2,old");
  expect(rangeShown("", "universal")).toBe("");
});

test("surfaces, and what stands in their column for other codes", () => {
  const american = { numbering: "universal", isCanada: false } as const;
  const show = (Surf: string, ToothNum: string, IsLingualClassV = false) => ({ Surf, ToothNum, IsLingualClassV });
  expect(areaShown(show("MOV", "3"), "Surf", american)).toBe("MOB5");
  expect(areaShown(show("V", "8"), "Surf", american)).toBe("F5");
  expect(areaShown(show("DL", "3", true), "Surf", american)).toBe("DL5");
  expect(areaShown(show("FV", "8"), "Surf", { numbering: "fdi", isCanada: true })).toBe("V5");
  expect(areaShown(show("2", ""), "Sextant", american)).toBe("2");
  expect(areaShown(show("2", ""), "Sextant", { numbering: "fdi", isCanada: false })).toBe("04");
  expect(areaShown(show("UR", ""), "Quad", american)).toBe("UR");
});
