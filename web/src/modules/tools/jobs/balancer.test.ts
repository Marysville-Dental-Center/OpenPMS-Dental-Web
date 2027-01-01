// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { type Draft, faultOf, requestOf } from "./balancer";

const today = "2026-12-31";
const draft: Draft = {
  transferDate: today,
  asOf: today,
  deletes: true,
  changedSince: "2026-12-17",
  recreateAsOf: today,
  recreateDeletes: false,
  payDate: today,
  payType: null,
};

test("each tool asks for its own dates", () => {
  expect(faultOf("IncomeTransferFifo", draft, today)).toBeUndefined();
  expect(faultOf("IncomeTransferFifo", { ...draft, transferDate: "2027-01-01" }, today)).toMatch(
    /cannot be after today/,
  );
  expect(faultOf("IncomeTransferRigorous", { ...draft, asOf: null }, today)).toMatch(/As of Date/);
  expect(faultOf("RecreateSplits", { ...draft, recreateAsOf: null }, today)).toBe("Pick the As of Date.");
  expect(faultOf("InsuranceOverpayments", draft, today)).toBe("Select a valid Pay Type.");
});

test("only what a tool has is sent, and one family has no day since which it was changed", () => {
  expect(requestOf("IncomeTransferFifo", draft, null)).toEqual({
    Tool: "IncomeTransferFifo",
    DateIncomeTransfer: today,
    DateAsOf: today,
    DeleteTransfers: true,
    DateChangedSince: "2026-12-17",
  });
  expect(requestOf("IncomeTransferFifo", draft, 911)).not.toHaveProperty("DateChangedSince");
  expect(requestOf("RecreateSplits", draft, 911)).toEqual({
    Tool: "RecreateSplits",
    PatNum: 911,
    DateAsOf: today,
    DeleteTransfers: false,
  });
  expect(requestOf("InsuranceOverpayments", { ...draft, payType: 5 }, null)).toEqual({
    Tool: "InsuranceOverpayments",
    DatePay: today,
    PayTypeDefNum: 5,
  });
});
