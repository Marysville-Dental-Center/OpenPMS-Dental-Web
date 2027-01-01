// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { joinTeeth, readTeeth, splitTeeth, toothGroups, toothRows, withDrag, withGroup } from "./teeth";

test("typed teeth are stored in American numbers, permanent ones first, each once", () => {
  const read = (text: string) => readTeeth(text, "universal");
  expect(read("a, 5 ,3-4,4")).toEqual({ value: "3,4,5,A", fault: null });
  expect(read("A-C")).toEqual({ value: "A,B,C", fault: null });
  expect(read(" ")).toEqual({ value: "", fault: null });
  expect(read("33")).toEqual({ fault: "33 is not a valid tooth number." });
  expect(read("3-")).toEqual({ fault: "3- is not a valid tooth number." });
  expect(read("5-3")).toEqual({ fault: "Range specified is impossible." });
});

test("they are typed in the practice's numbering", () => {
  expect(readTeeth("18, 11-12", "fdi")).toEqual({ fault: "Range specified is impossible." });
  expect(readTeeth("18, 12-11, 55", "fdi")).toEqual({ value: "1,7,8,A", fault: null });
  expect(readTeeth("ur8", "palmer")).toEqual({ value: "1", fault: null });
});

test("a group is chosen as a whole, and goes when all of it is there", () => {
  const front = toothGroups.find(({ text }) => text === "UA")?.teeth ?? [];
  const some = withGroup(splitTeeth("6,A"), front);
  expect(joinTeeth(some)).toBe("6,7,8,9,10,11,A");
  expect(joinTeeth(withGroup(some, front))).toBe("A");
});

test("dragging along a row gives all in between what the first one got", () => {
  const lower = toothRows[3]?.teeth ?? [];
  expect(lower[0]).toBe("32");
  const chosen = withDrag(splitTeeth("30"), lower, "32", "29");
  expect(joinTeeth(chosen)).toBe("29,30,31,32");
  expect(joinTeeth(withDrag(chosen, lower, "29", "31"))).toBe("32");
  expect(toothRows.flatMap(({ teeth }) => teeth)).toHaveLength(52);
});
