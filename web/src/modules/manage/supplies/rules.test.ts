// SPDX-License-Identifier: AGPL-3.0-or-later
// The rules of Supply Inventory that the pages know: quantities, moving, orders, arrivals, the count, materials.
import { expect, test } from "vitest";
import { differenceOf, type Open, rowLike, rowScanned, rowsOf } from "./count";
import {
  implantsWithoutLot,
  lotQuestions,
  type Materials,
  rowsAtFirst,
  linesOf as usedLines,
  withMore,
  withOne,
  writtenText,
} from "./materials";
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

const day = "2027-01-01";
const old = { SupplyLotNum: 1, SupplyNum: 31, LotNumber: "OLD", DateExpiry: "2026-06-30", QtyOnHand: 3 };
const good = { SupplyLotNum: 2, SupplyNum: 31, LotNumber: "GOOD", DateExpiry: "2028-06-30", QtyOnHand: 3 };
const expects = (SupplyNum: number, Quantity: number, SupplyLotNum: number | null = null) => ({
  ...{ SupplyNum, SupplyLotNum, Quantity },
  Lot: SupplyLotNum ? null : "Auto",
});
/** 31 is tracked by lot, 41 is an implant, and 51 is neither. */
const materials = (Held: object[], Defaults: object[], Lots: object[] = []): Materials =>
  ({
    Procs: [{ ProcNum: 1, PatNum: 9, ProcDate: day, ToothNum: "", ProcCode: "EX001", AbbrDesc: "", Held, Defaults }],
    Supplies: [
      supply(31, 1, settings({ IsLotTracked: true })),
      supply(41, 1, settings({ IsImplant: true })),
      supply(51, 1, settings({})),
    ],
    Lots,
  }) as unknown as Materials;
const nameOf = (number: number) => `Supply ${number}`;
const plannedIn = (of: Materials) => rowsAtFirst(of).map((one) => [one.SupplyNum, one.quantity, one.lot]);
const questions = (of: Materials, rows = rowsAtFirst(of)) => lotQuestions(rows, of, nameOf);

test("materials: the lot that expires first and isn't expired on the day of the procedure", () => {
  const both = materials([], [expects(31, 1)], [old, good]);
  expect(plannedIn(both)).toEqual([[31, 1, { number: 2 }]]);
  expect(questions(both)).toEqual([]);
  // A lot may be used through the day that stands on it, and one without a day comes last.
  const today = { ...old, DateExpiry: day };
  expect(plannedIn(materials([], [expects(31, 1)], [{ ...good, DateExpiry: null }, today]))).toEqual([
    [31, 1, { number: 1 }],
  ]);
  // More than it has is taken from the next, and a row stands for each.
  expect(plannedIn(materials([], [expects(31, 4)], [{ ...old, DateExpiry: "2027-06-30" }, good]))).toEqual([
    [31, 3, { number: 1 }],
    [31, 1, { number: 2 }],
  ]);
});

test("materials: all lots are expired, or none is there: none is taken by itself, and somebody is asked", () => {
  const without = "Supply 31: no lot is chosen, so the patient's record will have no lot number.";
  for (const Lots of [[old], []]) {
    const of = materials([], [expects(31, 1)], Lots);
    expect(plannedIn(of)).toEqual([[31, 1, "none"]]);
    expect(questions(of)).toEqual([without]);
  }
  // Who chooses the expired one all the same reads its day.
  const of = materials([], [], [old]);
  const chosen = withMore([], { ProcNum: 1, SupplyNum: 31, quantity: 1, lot: { number: 1 } });
  const expired = "Supply 31: lot OLD expired on 06/30/2026, before this procedure of 01/01/2027.";
  expect(questions(of, chosen)).toEqual([expired]);
  const typed = withMore([], { ProcNum: 1, SupplyNum: 31, quantity: 1, lot: { typed: "OLD", expires: "2026-06-30" } });
  expect(questions(of, typed)).toEqual([expired]);
  // What isn't tracked by lot and has none needs none.
  expect(questions(materials([], [expects(51, 2)]))).toEqual([]);
});

test("materials: an implant gets no expired lot either, and a reason is asked for in place of the question", () => {
  const ofImplant = (one: object) => ({ ...one, SupplyNum: 41 });
  const both = materials([], [expects(41, 1, 1)], [ofImplant(old), ofImplant(good)]);
  expect(plannedIn(both)).toEqual([[41, 1, { number: 2 }]]);
  const none = materials([], [expects(41, 1, 1)], [ofImplant(old)]);
  expect(plannedIn(none)).toEqual([[41, 1, "none"]]);
  expect(implantsWithoutLot(rowsAtFirst(none), none)).toHaveLength(1);
  expect(questions(none)).toEqual([]);
});

test("materials: the larger of what is held and what the code expects; what is held keeps its lots, and isn't asked about", () => {
  const held = [
    { SupplyNum: 31, SupplyLotNum: 1, Quantity: 1 },
    { SupplyNum: 31, SupplyLotNum: 2, Quantity: 0.5 },
  ];
  const now = (expected: number) => materials(held, [expects(31, expected)], [old, good]);
  expect(plannedIn(now(1))).toEqual([
    [31, 1, { number: 1 }],
    [31, 0.5, { number: 2 }],
  ]);
  expect(plannedIn(now(2))).toEqual([
    [31, 1, { number: 1 }],
    [31, 1, { number: 2 }],
  ]);
  expect(questions(now(2))).toEqual([]);
  // One more of the expired one is new.
  const more = rowsAtFirst(now(1)).map((one) => ({ ...one, quantity: one.quantity + 1 }));
  expect(questions(now(1), more)).toHaveLength(1);
});

test("materials: one more takes the next lot when the first has nothing left", () => {
  const of = materials(
    [],
    [],
    [{ ...good, QtyOnHand: 1 }, { ...good, SupplyLotNum: 3, DateExpiry: "2029-06-30" }, old],
  );
  let rows: ReturnType<typeof rowsAtFirst> = [];
  for (let count = 0; count < 2; count++) rows = withOne(rows, of, 1, 31);
  expect(rows.map((one) => one.lot)).toEqual([{ number: 2 }, { number: 3 }]);
});

test("materials: what goes out, and an implant without its lot", () => {
  const of = materials([], []);
  const plain = { ProcNum: 1, quantity: 1 };
  let rows = withMore([], { ...plain, SupplyNum: 31, lot: { number: 2 } });
  rows = withMore(rows, { ...plain, SupplyNum: 31, lot: { number: 2 } });
  rows = withMore(rows, { ...plain, SupplyNum: 41, lot: "none" });
  expect(implantsWithoutLot(rows, of)).toHaveLength(1);
  rows = withMore(rows, { ...plain, SupplyNum: 41, lot: { typed: "IMP-9", expires: null } });
  // Never that the server may choose: it would take an expired one.
  expect(usedLines(rows)).toEqual([
    { ProcNum: 1, SupplyNum: 31, Quantity: 2, SupplyLotNum: 2 },
    { ProcNum: 1, SupplyNum: 41, Quantity: 1, Lot: "None" },
    { ProcNum: 1, SupplyNum: 41, Quantity: 1, LotNumber: "IMP-9", DateExpiry: null },
  ]);
});

test("materials: afterwards it says what the server has written down, and where that isn't what was shown", () => {
  const rows = withMore([], { ProcNum: 1, SupplyNum: 31, quantity: 1, lot: { number: 2 } });
  const Lots = [old, good] as Materials["Lots"];
  const moved = (SupplyLotNum: number | null, LedgerType: "Use" | "Restore" = "Use") => [
    { ProcNum: 1, SupplyNum: 31, SupplyLotNum, LedgerType, Quantity: LedgerType === "Use" ? -1 : 1 },
  ];
  const said = (of: ReturnType<typeof moved>, now = rows) => writtenText(of, now, { Lots }, nameOf);
  expect(said(moved(2))).toBe("Written down: Supply 31, 1, lot GOOD, exp 06/30/2028.");
  expect(said(moved(1))).toBe("Written down: Supply 31, 1, lot OLD, exp 06/30/2026 (not the one that was shown here).");
  const typed = withMore([], { ProcNum: 1, SupplyNum: 31, quantity: 1, lot: { typed: "NEW", expires: "2029-01-31" } });
  expect(said(moved(9), typed)).toBe("Written down: Supply 31, 1, lot NEW, exp 01/31/2029.");
  expect(said(moved(2, "Restore"), [])).toBe("Given back to the stock: Supply 31, 1, lot GOOD, exp 06/30/2028.");
  expect(said([])).toBe("Nothing new was written down: it was all there already.");
});
