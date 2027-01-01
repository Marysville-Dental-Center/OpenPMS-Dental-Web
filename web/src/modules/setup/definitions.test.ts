// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { type Category, categories } from "./categories";
import {
  addressOf,
  alsoUsedBy,
  categoryAt,
  changesOf,
  choicesOf,
  chosenIn,
  type Def,
  draftOf,
  faultOf,
  flagWords,
  hideFault,
  imageFlags,
  newBody,
  offeredIn,
  parentsFor,
  rowsOf,
  withFlag,
} from "./definitions";

const def = (DefNum: number, more: Partial<Def> = {}): Def => ({
  DefNum,
  Category: "ApptConfirmed",
  ItemOrder: DefNum,
  ItemName: `Row ${DefNum}`,
  ItemValue: "",
  ItemColor: 0,
  IsHidden: false,
  Supp: "",
  ...more,
});
const of = (category: Def["Category"]): Category => {
  const found = categories.find((one) => one.category === category);
  if (!found) throw new Error(`No ${category}`);
  return found;
};

test("every category has an address of its own", () => {
  expect(new Set(categories.map(addressOf)).size).toBe(categories.length);
  for (const one of categories) expect(categoryAt(addressOf(one).split("/").at(-1))).toBe(one);
  expect(addressOf(of("RecallUnschedStatus"))).toBe("/setup/definitions/recall-unsched-status");
});

test("the rows of a category in their order, without those that nobody uses any more", () => {
  const rows = [def(3, { ItemOrder: 0 }), def(1, { ItemOrder: 2 }), def(2, { Category: "AdjTypes" })];
  expect(rowsOf(rows, "ApptConfirmed").map(({ DefNum }) => DefNum)).toEqual([3, 1]);
  expect(rowsOf([def(1, { Category: "AccountColors", ItemName: "Received Pre-Auth" })], "AccountColors")).toEqual([]);
});

test("a value from elsewhere stays to be seen", () => {
  expect(choicesOf("BillingTypes", "ce")).toHaveLength(4);
  expect(chosenIn("BillingTypes", "ce")).toBe("CE");
  expect(choicesOf("BillingTypes", "Q").at(-1)).toEqual({ value: "Q", text: "Q" });
});

test("what an image category is used for", () => {
  const flag = (value: string) => {
    const found = imageFlags.find((one) => one.value === value);
    if (!found) throw new Error(value);
    return found;
  };
  expect(withFlag("ImageCats", "XP", flag("S"), true)).toBe("XS");
  expect(withFlag("ImageCats", "S", flag("X"), true)).toBe("XS");
  expect(withFlag("ImageCats", "XS", flag("X"), false)).toBe("S");
  expect(withFlag("BlockoutTypes", "NS", { value: "DC", text: "" }, true)).toBe("DC,NS");
  expect(flagWords("ImageCats", "XS")).toBe("Show in Chart module, Statements");
  // The letter of older data: offered nowhere, and never lost by another change.
  expect(offeredIn("ImageCats").map(({ value }) => value)).not.toContain("L");
  expect(withFlag("ImageCats", "L", flag("X"), true)).toBe("XL");
  expect(withFlag("ImageCats", "XLP", flag("S"), true)).toBe("XLS");
  expect(flagWords("ImageCats", "XL")).toBe("Show in Chart module");
  const rows = [def(1, { ItemValue: "S" }), def(2, { ItemValue: "X" })];
  expect(alsoUsedBy(rows, 2, flag("S"))?.DefNum).toBe(1);
  expect(alsoUsedBy(rows, 1, flag("S"))).toBeUndefined();
  expect(alsoUsedBy(rows, 1, flag("X"))).toBeUndefined();
});

test.each([
  ["ApptConfirmed", { name: " " }, "Name required."],
  ["AdjTypes", { value: "" }, "Valid values are +, -, or dp."],
  ["AdjTypes", { value: "+", percent: "12.345" }, /^Default %/],
  ["AdjTypes", { value: "+", percent: "12.5" }, null],
  ["ClaimCustomTracking", { value: "-1" }, /^Days Suppressed/],
  ["ClaimCustomTracking", { value: "30" }, null],
  ["RecallUnschedStatus", { value: "12345678" }, "Maximum length is 7."],
  ["AccountQuickCharge", { value: "EX001, EX002" }, /^Enter procedure codes/],
  ["AccountQuickCharge", { value: "EX001#14" }, /^Enter procedure codes/],
  ["ApptProcsQuickAdd", { value: "EX001#14,EX002" }, null],
] as const)("%s with %o", (category, change, fault) => {
  const found = faultOf({ ...draftOf(undefined, category), name: "A", ...change }, of(category));
  if (fault === null) expect(found).toBeNull();
  else expect(found).toMatch(fault);
});

test("what is saved", () => {
  const row = def(1, { ItemValue: "LM", ItemColor: -65536 });
  const draft = draftOf(row, "ApptConfirmed");
  expect(changesOf(draft, row, of("ApptConfirmed"))).toEqual({});
  expect(changesOf({ ...draft, name: "New", value: "N", color: -1, isHidden: true }, row, of("ApptConfirmed"))).toEqual(
    {
      ItemName: "New",
      ItemValue: "N",
      ItemColor: -1,
      IsHidden: true,
    },
  );
  // The type of an adjustment never changes, and the name of the program's own rows neither.
  const type = def(2, { Category: "AdjTypes", ItemValue: "+" });
  expect(changesOf({ ...draftOf(type, "AdjTypes"), value: "-", percent: "10" }, type, of("AdjTypes"))).toEqual({
    Supp: "10",
  });
  const color = def(3, { Category: "MiscColors" });
  expect(changesOf({ ...draftOf(color, "MiscColors"), name: "x", color: -2 }, color, of("MiscColors"))).toEqual({
    ItemColor: -2,
  });
  expect(newBody({ ...draftOf(undefined, "InsurancePaymentType"), name: "Check" }, of("InsurancePaymentType"))).toEqual(
    {
      Category: "InsurancePaymentType",
      ItemName: "Check",
      ItemValue: "N",
    },
  );
});

test("what can't be hidden", () => {
  const one = [def(1), def(2, { IsHidden: true })];
  expect(hideFault(one[0] as Def, one, of("ApptConfirmed"))).toMatch(/last definition/);
  expect(hideFault(def(1), [def(1), def(2)], of("ApptConfirmed"))).toBeNull();
  expect(hideFault(def(1), [def(1), def(2)], of("Regions"))).toMatch(/cannot be hidden/);
  const types = [
    def(1, { Category: "PaySplitUnearnedType" }),
    def(2, { Category: "PaySplitUnearnedType", ItemValue: "X" }),
  ];
  expect(hideFault(types[0] as Def, types, of("PaySplitUnearnedType"))).toMatch(/shows in Account/);
});

test("a category can't be below itself", () => {
  const rows = [def(1), def(2, { ItemValue: "1" }), def(3, { ItemValue: "2" }), def(4)];
  expect(parentsFor(rows, 1).map(({ DefNum }) => DefNum)).toEqual([4]);
  expect(parentsFor(rows, 3).map(({ DefNum }) => DefNum)).toEqual([1, 2, 4]);
  // Two that are each other's parent are no endless way.
  expect(parentsFor([def(1, { ItemValue: "2" }), def(2, { ItemValue: "1" })], 9)).toHaveLength(2);
});
