// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { outsideOf } from "./rules";

test("operatories outside the view are named in the order of the book, and two of one name are told apart", () => {
  const op = (OperatoryNum: number, OpName: string, Abbrev: string) => ({
    OperatoryNum,
    OpName,
    Abbrev,
    ItemOrder: OperatoryNum,
  });
  const all = [op(1, "Room", "R-A"), op(2, "Hygiene", "H"), op(3, "Room", "R-B")] as unknown as Parameters<
    typeof outsideOf
  >[2];
  expect(outsideOf([{ OperatoryNums: [3, 2, 1] }], all.slice(0, 1), all)).toEqual(["Hygiene", "Room (R-B)"]);
});
