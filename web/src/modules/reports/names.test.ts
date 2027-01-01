// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { type NameLists, namesOf } from "./names";

test("hidden definitions are offered only where the window offers them, and say so", () => {
  const def = (DefNum: number, ItemName: string, ItemValue: string, IsHidden = false) => ({
    DefNum,
    Category: "PaySplitUnearnedType",
    ItemName,
    ItemValue,
    ItemOrder: DefNum,
    IsHidden,
  });
  const lists = {
    Providers: [],
    Clinics: [],
    Userods: [],
    FeeScheds: [],
    Prefs: [],
    PayPeriods: [],
    Defs: [def(1, "Prepayment", ""), def(2, "Planned", "X"), def(3, "Old", "X", true)],
  } as unknown as NameLists;
  const words = (which?: Parameters<ReturnType<typeof namesOf>["definitions"]>[1]) =>
    namesOf(lists)
      .definitions("PaySplitUnearnedType", which)
      .map(({ name }) => name);
  expect(words()).toEqual(["Prepayment", "Planned"]);
  expect(words({ withHidden: true })).toEqual(["Prepayment", "Planned", "Old (hidden)"]);
  expect(words({ withHidden: true, isMarked: true })).toEqual(["Planned", "Old (hidden)"]);
});
