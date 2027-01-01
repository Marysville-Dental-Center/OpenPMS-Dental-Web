// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { paymentRow } from "./invented";
import { countPartial, firstFilter, queryOf, shownOf, sumOf, withOlder } from "./list";

const first = firstFilter("2026-12-31");

test("it opens with the last ten days of all clinics and groups", () => {
  expect(queryOf(first)).toEqual({ DateFrom: "2026-12-21", DateTo: "2026-12-31" });
  expect(queryOf({ ...first, clinic: 0, group: 71 }, "2026-12-01")).toEqual({
    DateFrom: "2026-12-21",
    DateTo: "2026-12-31",
    ClinicNum: 0,
    PayGroup: 71,
    ItemsBefore: "2026-12-01",
  });
});

test("those that don't add up can be shown alone, and a carrier looked for", () => {
  const rows = [paymentRow(1, { IsPartial: true }), paymentRow(2, { CarrierName: "Sample Insurance", CheckAmt: 0.1 })];
  expect(countPartial(rows)).toBe(1);
  expect(sumOf(rows)).toBe(54_010);
  expect(shownOf(rows, { ...first, partialOnly: true })).toHaveLength(1);
  expect(shownOf(rows, { ...first, carrier: "sample " })).toEqual([rows[1]]);
  expect(withOlder([paymentRow(2)], [paymentRow(1), paymentRow(2)]).map((row) => row.ClaimPaymentNum)).toEqual([1, 2]);
});
