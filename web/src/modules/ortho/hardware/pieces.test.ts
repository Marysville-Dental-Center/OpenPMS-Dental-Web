// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, test } from "vitest";
import { additionWords, examsOf, type Item, itemsOn, piecesOf, readTeeth, teethText } from "./pieces";

const item = (
  OrthoHardwareNum: number,
  kind: NonNullable<Item["OrthoHardwareType"]>,
  ToothRange: string,
  more: Partial<Item> = {},
) => ({
  OrthoHardwareNum,
  OrthoHardwareType: kind,
  ToothRange,
  DateExam: "2026-12-10T00:00:00",
  OrthoHardwareSpecNum: 21,
  Note: "",
  IsHidden: false,
  ...more,
});
const all = [
  item(1, "Bracket", "3"),
  item(2, "Bracket", "4"),
  item(3, "Bracket", "5"),
  item(4, "Bracket", "6", { Note: "New" }),
  item(5, "Wire", "3-14"),
  item(6, "Elastic", "6,27,28", { IsHidden: true }),
  item(7, "Wire", "3-14", { DateExam: "2026-03-12" }),
];

test("one day at a time, the newest first, what is hidden only when asked for", () => {
  expect(examsOf(all)).toEqual(["2026-12-10", "2026-03-12"]);
  expect(itemsOn(all, "2026-12-10", false).map(({ OrthoHardwareNum }) => OrthoHardwareNum)).toEqual([1, 2, 3, 4, 5]);
  expect(itemsOn(all, "2026-12-10", true)).toHaveLength(6);
});

test("the teeth as they are written for ortho, and like brackets in one row", () => {
  expect(teethText(all[4] as Item, "palmer")).toBe("UR6-UL6");
  expect(teethText(all[5] as Item, "palmer")).toBe("UR3,LR3,LR4");
  expect(teethText(all[5] as Item, "fdi")).toBe("13,43,44");
  const pieces = piecesOf(itemsOn(all, "2026-12-10", true), "palmer", false);
  expect(pieces.map(({ kind, teeth, note, items }) => [kind, teeth, note, items.length])).toEqual([
    ["Bracket", "UR6-UR4", "", 3],
    ["Bracket", "UR3", "New", 1],
    ["Wire", "UR6-UL6", "", 1],
    ["Elastic", "UR3,LR3,LR4", "(Hidden)", 1],
  ]);
  expect(piecesOf(itemsOn(all, "2026-12-10", false), "palmer", true)).toHaveLength(5);
});

describe("teeth as somebody types them", () => {
  test("come back as they are stored", () => {
    expect(readTeeth("ur6", "Bracket", "palmer").value).toBe("3");
    expect(readTeeth("UR6 - UL6", "Wire", "palmer").value).toBe("3-14");
    expect(readTeeth("13, 43,44", "Elastic", "fdi").value).toBe("6,27,28");
  });
  test("and what can't be read says why", () => {
    expect(readTeeth("", "Bracket", "palmer").fault).toBe("Please enter a tooth.");
    expect(readTeeth("UR9", "Bracket", "palmer").fault).toBe("UR9 is not a valid tooth number.");
    expect(readTeeth("UR6-LR6", "Wire", "palmer").fault).toBe("Teeth must be in the same arch.");
    expect(readTeeth("UR6", "Wire", "palmer").fault).toBe("Only two teeth, separated with a hyphen.");
  });
});

test("what an addition would be", () => {
  expect(additionWords("Bracket", ["14", "3"], "palmer")).toBe("one on each of 2 teeth");
  expect(additionWords("Wire", ["14", "3", "30", "19"], "palmer")).toBe("UR6-UL6 and LL6-LR6");
  expect(additionWords("Wire", ["3"], "palmer")).toContain("nothing");
  expect(additionWords("Elastic", ["28", "6"], "palmer")).toBe("over UR3, LR4");
});
