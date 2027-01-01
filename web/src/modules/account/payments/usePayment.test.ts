// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Entry } from "../entry-words";
import { paidFirst } from "./usePayment";

const entry = (Type: Entry["Type"], more: object): Entry => ({ Type, PatNum: 1, Date: "2026-12-16", ...more }) as Entry;

test("selected in the account, paid first: work, plan charges, and adjustments above 0 on no procedure", () => {
  const first = paidFirst([
    entry("Procedure", { Charge: 320, Procedure: { ProcNum: 11 } }),
    entry("Adjustment", { Charge: 15, Adjustment: { AdjNum: 12 } }),
    entry("Adjustment", { Charge: 15, ProcNums: [11], Adjustment: { AdjNum: 13 } }),
    entry("Adjustment", { Credit: 15, Adjustment: { AdjNum: 14 } }),
    entry("PayPlanCharge", { Charge: 70, PayPlan: { PayPlanNum: 15, PayPlanChargeNum: 16 } }),
    entry("PayPlanCredit", { Credit: 70, PayPlan: { PayPlanNum: 15, PayPlanChargeNum: 17 } }),
    entry("Payment", { Credit: 70, Payment: { PayNum: 18 } }),
  ]);
  expect([...first]).toEqual(["procedure 11", "adjustment 12", "plan 16 ", "plan 16 Principal", "plan 16 Interest"]);
});
