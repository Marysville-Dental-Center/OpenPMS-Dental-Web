// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { listsOf } from "../testing";
import { allocate, unearnedOf } from "./allocate";
import { countOf, filtered, firstOf, grouped, invoicesFor, nextOrder, noFilter, sorted } from "./rows";
import { type Charge, chargeRows, propose } from "./splits";
import { owed, payer, work } from "./testing";

const lists = listsOf({ prefs: { PrepaymentUnearnedType: "41" } });
const rows = chargeRows(owed, [], lists);
const keys = (of: readonly { key: string }[]) => of.map(({ key }) => key);

test("the filter: days, people, codes and amounts; what this payment is on stays", () => {
  const show = (more: object, of = rows) => keys(filtered(of, { ...noFilter, ...more }));
  expect(show({})).toHaveLength(4);
  expect(show({ from: "2026-11-01", to: "2026-11-30" })).toEqual(["adjustment 12"]);
  expect(show({ patients: new Set([2]) })).toEqual(["procedure 13"]);
  expect(show({ codes: "adj" })).toEqual(["adjustment 12"]);
  expect(show({ codes: "ZZ, EX0" })).toHaveLength(3);
  expect(show({ least: 1300, most: 4000 })).toEqual(["procedure 11", "adjustment 12"]);
  const paid = chargeRows(owed, propose({ amount: 3880, payer, charges: owed }, lists), lists);
  expect(show({ patients: new Set([2]) }, paid)).toEqual(["procedure 11", "procedure 13"]);
  expect(show({ types: new Set(["Adjustment"]) })).toEqual(["adjustment 12"]);
  expect(show({ isOwn: true }, paid)).toEqual(["procedure 11"]);
  expect(countOf(noFilter)).toBe(0);
  expect(countOf({ ...noFilter, patients: new Set([2]), codes: "EX" })).toBe(2);
});

test("Group By: each patient and provider with the sum of what is left", () => {
  const name = (PatNum: number) => (PatNum === 1 ? "Sample, Anna" : "Sample, Ben");
  expect(grouped(rows, "None", lists, name)).toMatchObject([{ name: "", open: 26600 }]);
  expect(grouped(rows, "Provider", lists, name).map((one) => [one.name, one.open, one.rows.length])).toEqual([
    ["GRAY \u00b7 Sample, Anna", 25315, 3],
    ["GRAY \u00b7 Sample, Ben", 1285, 1],
  ]);
  expect(grouped(rows, "ClinicAndProvider", lists, name)[0]?.name).toBe("GRAY \u00b7 Unassigned \u00b7 Sample, Anna");
});

test("a long list: the first ones and what is paid, and a group still has all of its charges", () => {
  const paid = rows.map((one, at) => (at === 3 ? { ...one, here: 100 } : one));
  const { groups, hidden } = firstOf(grouped(paid, "None", lists, String), 2);
  expect(keys(groups[0]?.shown ?? [])).toEqual([0, 1, 3].map((at) => rows[at]?.key));
  expect(groups[0]?.rows).toHaveLength(4);
  expect(keys(hidden)).toEqual([rows[2]?.key]);
});

const ahead = (SplitNum: number, amount: number, more: Partial<Charge> = {}): Charge => ({
  ...work(0, -amount),
  Type: "PaySplit",
  SplitNum,
  UnearnedType: 41,
  Left: null,
  ...more,
});
const short = (splits: ReturnType<typeof allocate>) =>
  splits.map((one) => [one.ProcNum || one.AdjNum || `unearned ${one.UnearnedType}`, one.ProvNum, one.amount]);

test("Unearned goes to what was chosen: from the same provider first, two splits for each part, together nothing", () => {
  const charges = [ahead(1, 10, { ProvNum: 92 }), ahead(2, 20), ...owed];
  const splits = allocate(charges, new Map([["procedure 11", 2500]]), 3000, lists);
  expect(short(splits)).toEqual([
    ["unearned 41", 91, -2000],
    [11, 91, 2000],
    ["unearned 41", 92, -500],
    [11, 91, 500],
  ]);
  expect(splits.every(({ ProcNum, UnearnedType }) => !ProcNum !== !UnearnedType)).toBe(true);
});

test("what no entry of Unearned covers comes from the usual type without a provider, and never more than there is", () => {
  const chosen = new Map([
    ["procedure 11", 9999],
    ["adjustment 12", 9999],
  ]);
  expect(short(allocate(owed, chosen, 4000, lists))).toEqual([
    ["unearned 41", 0, -3880],
    [11, 91, 3880],
    ["unearned 41", 0, -120],
    [12, 91, 120],
  ]);
  expect(allocate(owed, new Map(), 4000, lists)).toEqual([]);
});

test("Unearned is what the account shows of it", () => {
  const Unearned = [
    { UnearnedType: 41, IsHidden: false, Amount: 25 },
    { UnearnedType: 42, IsHidden: true, Amount: 100 },
  ];
  expect(unearnedOf({ Unearned })).toBe(2500);
});

test("the invoices that something is still owed on, and what is on one", () => {
  const invoice = (StatementNum: number, ProcNums: number[], AdjNums: number[] = []) => ({
    StatementNum,
    PatNum: 1,
    DateSent: "2026-12-01",
    Total: 320,
    ProcNums,
    AdjNums,
    PayPlanChargeNums: [],
  });
  const all = [invoice(5, [11], [12]), invoice(4, [99])];
  expect(invoicesFor(all, rows, 0).map((one) => one.StatementNum)).toEqual([5]);
  expect(invoicesFor(all, rows, 4)).toHaveLength(2);
  expect(keys(filtered(rows, { ...noFilter, StatementNum: 5 }, all))).toEqual(["procedure 11", "adjustment 12"]);
});

test("a column sorts one way, the other way, and then the oldest stand first again", () => {
  const texts = ({ charge }: { charge: Charge }) => ({ Patient: String(charge.PatNum), Clinic: "", Type: "" });
  const up = nextOrder(null, "AmtEnd");
  const down = nextOrder(up, "AmtEnd");
  expect(sorted(rows, up, texts).map((one) => one.open)).toEqual([1285, 1435, 3880, 20000]);
  expect(sorted(rows, down, texts).map((one) => one.open)).toEqual([20000, 3880, 1435, 1285]);
  expect(nextOrder(down, "AmtEnd")).toBe(null);
  expect(nextOrder(down, "Patient")).toEqual({ by: "Patient", isDown: false });
  expect(keys(sorted(rows, { by: "Patient", isDown: true }, texts))[0]).toBe("procedure 13");
});
