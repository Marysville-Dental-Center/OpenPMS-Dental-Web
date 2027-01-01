// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { findIDs } from "./payer-ids";

const ids = [
  { PayorID: "SMPL1", CarrierName: "Sample Dental Insurance" },
  { PayorID: "TEST2", CarrierName: "Test Mutual" },
  { PayorID: "", CarrierName: "Sample without an ID" },
];
const payers = [{ Name: "Sample Dental Insurance", PayerIds: ["SMPL1", "SMPL9"] }];

test("a payer is found by any words of the name or by the beginning of the ID, and stands there once", () => {
  expect(findIDs("insurance sample", ids, payers).map((one) => one.id)).toEqual(["SMPL1", "SMPL9"]);
  expect(findIDs("test2", ids, payers)).toEqual([{ id: "TEST2", name: "Test Mutual" }]);
  expect(findIDs("nobody", ids, payers)).toEqual([]);
  expect(findIDs("", ids, payers)).toHaveLength(3);
});
