// SPDX-License-Identifier: AGPL-3.0-or-later
// The rules of Supply Inventory that the pages know: quantities, moving, orders, arrivals, the count, materials.
import { expect, test } from "vitest";
import { differenceOf, type Open, rowLike, rowScanned, rowsOf } from "./count";
import { implantsWithoutLot, type Materials, rowsAtFirst, linesOf as usedLines, withMore } from "./materials";
import { arrivalsOf, inOrder, linesOf, bodyOf as orderBody, fieldsOf as orderFields, scanned, withLot } from "./order";
import { bodyOf, faultsOf, fieldsOf, newFields, wayOf } from "./supply";
import { isLow, levelText, type Order, type OrderLine, qtyText, readQty, type Supply } from "./words";

test("quantities: two decimals, and what was typed", () => {
  expect([2, 1.5, 0.129, 1.005].map(qtyText)).toEqual(["2", "1.5", "0.13", "1.01"]);
  expect(levelText(0)).toBe("");
  expect(["3", "1.25", " .5 ", "", "-2", "x", "1,200"].map((one) => readQty(one))).toEqual([
    3,
    1.25,
    0.5,
    null,
    undefined,
    undefined,
    1200,
  ]);
  expect(readQty("-2", { mayBeLess: true })).toBe(-2);
  expect(readQty("1.5", { isWhole: true })).toBeUndefined();
});

const supply = (SupplyNum: number, Category: number, more: object = {}): Supply => ({
  SupplyNum,
  Category,
  SupplierNum: 1,
  Descript: `Supply ${SupplyNum}`,
  LevelOnHand: 2,
  ETag: '"1"',
  Settings: null,
  ...more,
});
const settings = (more: object) => ({ Settings: { ReorderLevel: 0, IsLotTracked: false, IsImplant: false, ...more } });

test("what is low stands at or below its reorder level, and one without a level never is", () => {
  expect(isLow(supply(1, 1))).toBe(false);
  expect(isLow(supply(1, 1, settings({ ReorderLevel: 2 })))).toBe(true);
  expect(isLow(supply(1, 1, settings({ ReorderLevel: 1 })))).toBe(false);
});

test("moving supplies: why it can't be done, in the words of the Windows app", () => {
  const rows = [supply(1, 1), supply(2, 1), supply(3, 1), supply(4, 2)];
  const plain = { isSearched: false, isAllSuppliers: true };
  const way = (numbers: number[], direction: "Up" | "Down", how = plain) =>
    wayOf(
      rows,
      numbers.map((one) => rows[one - 1] as Supply),
      direction,
      how,
    );
  expect(way([2, 3], "Up")).toEqual({ past: 1 });
  expect(way([1], "Down")).toEqual({ past: 2 });
  expect(way([1], "Up")).toEqual({ why: "Already at top of category." });
  expect(way([3], "Down")).toEqual({ why: "Already at bottom of category." });
  expect(way([1, 3], "Down")).toEqual({ why: "Selection must not have gaps." });
  expect(way([3, 4], "Up")).toEqual({ why: "All selected supplies must be in the same category." });
  expect(way([], "Up")).toEqual({ why: "Please select at least one supply, first." });
  expect(way([2], "Up", { ...plain, isSearched: true })).toEqual({ why: "Not allowed unless search text is empty." });
  expect(way([2], "Up", { ...plain, isAllSuppliers: false })).toEqual({
    why: "Not allowed unless All suppliers are selected.",
  });
});

test("a supply: only what is different is sent, and the stock only when it was typed", () => {
  const before = fieldsOf(supply(1, 1, settings({ ReorderLevel: 2 })));
  const of = { SupplyNum: 1, InsertBefore: null };
  expect(bodyOf(before, before, of)).toEqual({ SupplyNum: 1 });
  expect(bodyOf({ ...before, price: 1250, reorder: "", isImplant: true, isLotTracked: true }, before, of)).toEqual({
    SupplyNum: 1,
    Price: 12.5,
    Settings: { ReorderLevel: 0, IsLotTracked: true, IsImplant: true },
  });
  const fresh = { ...newFields(3, 8701), description: "Masks" };
  const made = bodyOf(fresh, null, { SupplyNum: null, InsertBefore: 7 });
  expect(made).toMatchObject({ SupplierNum: 3, Category: 8701, Descript: "Masks", InsertBefore: 7 });
  expect(made).not.toHaveProperty("LevelOnHand");
  expect(bodyOf({ ...fresh, onHand: "4" }, null, { SupplyNum: null, InsertBefore: null }).LevelOnHand).toBe(4);
  expect(faultsOf(newFields(null, 1))).toMatchObject({
    supplier: "Please select a supplier.",
    description: "Please enter a description.",
  });
});

const order = (SupplyOrderNum: number, DatePlaced: string | null, DateReceived: string | null = null): Order => ({
  SupplyOrderNum,
  DatePlaced,
  DateReceived,
  UserNum: DatePlaced ? 1 : null,
});

test("orders: received ones first, and what isn't placed yet at the end", () => {
  const all = [order(4, null), order(3, "2027-01-02"), order(1, "2027-01-05", "2027-01-08"), order(2, "2026-12-01")];
  expect(inOrder(all).map((one) => one.SupplyOrderNum)).toEqual([1, 2, 3, 4]);
});

test("an order whose day is taken away was placed by nobody", () => {
  const before = orderFields(order(1, "2027-01-02"));
  expect(orderBody({ ...before, placed: null }, before, false)).toEqual({ DatePlaced: null, UserNum: null });
  const pending = orderFields(order(1, null));
  expect(orderBody({ ...pending, placed: "2027-01-12", by: 3 }, pending, false)).toEqual({
    DatePlaced: "2027-01-12",
    UserNum: 3,
  });
  expect(orderBody({ ...before, received: "2027-01-12" }, before, true)).toEqual({
    DateReceived: "2027-01-12",
    MarkItemsReceived: true,
  });
});

const line = (SupplyOrderItemNum: number, SupplyNum: number, IsLotTracked = false): OrderLine => ({
  Item: { SupplyOrderItemNum, SupplyNum, Qty: 5, ETag: '"1"' },
  Supply: { SupplyNum, Descript: `Supply ${SupplyNum}` },
  IsShownOnOrder: true,
  IsLotTracked,
  QuantityReceived: 0,
});

test("arrivals: a scan adds one, to the marked lot of the same supply", () => {
  const first = arrivalsOf([line(1, 11), line(2, 12)]);
  const two = withLot(first, first[1] as (typeof first)[number]);
  expect(two.map((one) => [one.key, one.SupplyOrderItemNum])).toEqual([
    [0, 1],
    [1, 2],
    [2, 2],
  ]);
  const one = scanned(two, [12], null);
  expect(one?.key).toBe(1);
  const other = scanned(one?.arrivals ?? [], [12], 2);
  expect(other?.key).toBe(2);
  expect(scanned(other?.arrivals ?? [], [12], 2)?.arrivals.map(({ quantity }) => quantity)).toEqual(["", "1", "2"]);
  expect(scanned(two, [99], null)).toBeNull();
});

test("arrivals: what is missing before they can be posted", () => {
  const lines = [line(1, 11), line(2, 12, true)];
  const [plain, tracked] = arrivalsOf(lines);
  if (!plain || !tracked) throw new Error("two rows");
  expect(linesOf([plain, tracked], lines)).toEqual({ why: "Please enter or scan what arrived first." });
  expect(linesOf([plain, { ...tracked, quantity: "2" }], lines)).toMatchObject({
    why: "Please enter the lot number of Supply 12.",
  });
  expect(linesOf([{ ...plain, quantity: "123456789012" }], lines)).toMatchObject({
    why: expect.stringContaining("9999"),
  });
  const full = { ...tracked, quantity: "2", lot: " A1 ", expires: "2028-01-01" };
  expect(linesOf([{ ...plain, quantity: "1" }, full], lines)).toEqual({
    Lines: [
      { SupplyOrderItemNum: 1, Quantity: 1 },
      { SupplyOrderItemNum: 2, Quantity: 2, LotNumber: "A1", DateExpiry: "2028-01-01" },
    ],
  });
});

const inProgram = (SupplyLotNum: number | null, LotNumber: string, QtyProgram: number) => ({
  SupplyLotNum,
  LotNumber,
  DateExpiry: null,
  QtyProgram,
});
const counting = {
  Lines: [
    { SupplyCountLineNum: 81, SupplyNum: 31, SupplyLotNum: 2, LotNumber: "A101", QtyProgram: 2, QtyCounted: 5 },
    { SupplyCountLineNum: 82, SupplyNum: 99, SupplyLotNum: null, LotNumber: "", QtyProgram: 1, QtyCounted: 1 },
  ],
  Supplies: [
    { Supply: { SupplyNum: 31, Descript: "Composite" }, Rows: [inProgram(1, "A100", 1), inProgram(2, "A101", 4)] },
    { Supply: { SupplyNum: 12, Descript: "Needles" }, Rows: [inProgram(null, "", 5)] },
  ],
} as Pick<Open, "Lines" | "Supplies">;
const rowsIn = (more = {}) => rowsOf(counting, { order: [12], found: [], left: new Set<string>(), ...more });

test("the rows of a count: lots in the program's order, counted ones with the quantity of when they were counted", () => {
  const rows = rowsIn();
  expect(rows.map((one) => [one.name, one.lot, one.program, one.counted])).toEqual([
    ["Needles", "", 5, null],
    ["Composite", "A100", 1, null],
    ["Composite", "A101", 2, 5],
    ["(deleted supply)", "", 1, 1],
  ]);
  expect(rows.map(differenceOf)).toEqual([0, 0, 3, 0]);
});

test("a lot that was found stands there until it is counted, and one that the program has isn't there twice", () => {
  const found = [
    { SupplyNum: 31, lot: "B7", expires: null },
    { SupplyNum: 31, lot: "a101", expires: null },
  ];
  expect(
    rowsIn({ found })
      .filter((one) => one.SupplyNum === 31)
      .map((one) => one.lot),
  ).toEqual(["A100", "A101", "B7"]);
  expect(rowsIn({ left: new Set(["supply 12 lot 0"]) }).some((one) => one.SupplyNum === 12)).toBe(false);
});

test("which row a scan counts", () => {
  const rows = rowsIn();
  const counted = rows[2];
  expect(rowScanned(rows, 31, null)?.lot).toBe("A100");
  expect(rowScanned(rows, 31, counted?.key ?? "")?.lot).toBe("A101");
  expect(rowScanned(rows, 7, null)).toBeUndefined();
  expect(rowLike(rows, counted && { ...counted, key: "another" })?.lot).toBe("A101");
});

const materials = (Held: object[], Defaults: object[]): Materials =>
  ({
    Procs: [{ ProcNum: 1, PatNum: 9, ProcDate: null, ToothNum: "", ProcCode: "EX001", AbbrDesc: "", Held, Defaults }],
    Supplies: [supply(31, 1, settings({ IsLotTracked: true })), supply(41, 1, settings({ IsImplant: true }))],
    Lots: [],
  }) as unknown as Materials;

test("materials: the larger of what is held and what the code expects", () => {
  const held = [
    { SupplyNum: 31, SupplyLotNum: 1, Quantity: 1 },
    { SupplyNum: 31, SupplyLotNum: 2, Quantity: 0.5 },
  ];
  const auto = (Quantity: number) => [{ SupplyNum: 31, SupplyLotNum: null, Lot: "Auto", Quantity }];
  const quantities = (of: Materials) => rowsAtFirst(of).map((one) => [one.SupplyNum, one.quantity, one.lot]);
  expect(quantities(materials([], auto(2)))).toEqual([[31, 2, "auto"]]);
  expect(quantities(materials(held, auto(2)))).toEqual([[31, 2, "auto"]]);
  expect(quantities(materials(held, auto(1)))).toEqual([[31, 1.5, "auto"]]);
  // An implant keeps its lot.
  expect(quantities(materials([{ SupplyNum: 41, SupplyLotNum: 3, Quantity: 1 }], []))).toEqual([
    [41, 1, { number: 3 }],
  ]);
});

test("materials: what goes out, and an implant without its lot", () => {
  const of = materials([], []);
  const plain = { ProcNum: 1, quantity: 1 };
  let rows = withMore([], { ...plain, SupplyNum: 31, lot: "auto" });
  rows = withMore(rows, { ...plain, SupplyNum: 31, lot: "auto" });
  rows = withMore(rows, { ...plain, SupplyNum: 41, lot: "none" });
  expect(implantsWithoutLot(rows, of)).toHaveLength(1);
  rows = withMore(rows, { ...plain, SupplyNum: 41, lot: { typed: "IMP-9", expires: null } });
  expect(usedLines(rows)).toEqual([
    { ProcNum: 1, SupplyNum: 31, Quantity: 2, Lot: "Auto" },
    { ProcNum: 1, SupplyNum: 41, Quantity: 1, Lot: "None" },
    { ProcNum: 1, SupplyNum: 41, Quantity: 1, LotNumber: "IMP-9", DateExpiry: null },
  ]);
});
