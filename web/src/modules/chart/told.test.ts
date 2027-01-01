// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { codes, makeLists } from "./testing";
import { toldOf } from "./told";

const lists = makeLists();
const at = (CodeNum: number, more: object = {}) => ({ CodeNum, ToothNum: "", ToothRange: "", Surf: "", ...more });

test("what was entered is told with its teeth and surfaces, one name for all that it is for", () => {
  const filling = (ToothNum: string, Surf: string) => at(codes.filling, { ToothNum, Surf });
  expect(toldOf([filling("14", "MOD")], lists)).toBe("#14 MOD Treatment 1");
  expect(toldOf([filling("3", "MO"), filling("14", "MO"), at(codes.cleaning)], lists)).toBe(
    "#3 MO, #14 MO Treatment 1; Treatment 5",
  );
  expect(toldOf([at(codes.denture, { ToothRange: "3,4,5" }), at(codes.quadrant, { Surf: "UR" })], lists)).toBe(
    "#3-5 Treatment 3; UR Treatment 7",
  );
});

test("the teeth are those of the practice's numbering", () => {
  const fdi = makeLists({ prefs: { UseInternationalToothNumbers: "1" } });
  expect(toldOf([at(codes.crown, { ToothNum: "14" })], fdi)).toBe("#26 Treatment 2");
});

test("with too many names no tooth is left out, and without a name it says how many", () => {
  const all = [codes.filling, codes.crown, codes.extraction, codes.bridge, codes.cleaning].map((code, index) =>
    at(code, index < 4 ? { ToothNum: String(index + 2) } : {}),
  );
  expect(toldOf(all, lists)).toBe("#2 Treatment 1; #3 Treatment 2; #4 Treatment 4; 2 more on #5");
  expect(toldOf([at(7001), at(7002)], lists)).toBe("2 procedures");
});
