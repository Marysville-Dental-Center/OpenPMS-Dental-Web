// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { madeRow, madeWindow, storedWindow } from "./payment-row";
import { dataOf, row } from "./testing";

const today = "2026-12-31";

test("a further payment begins as the received one, without its estimate, its check and its days", () => {
  const data = dataOf({
    ClaimProcs: [
      row(1, 11, { Status: "Supplemental", ProvNum: 90 }),
      row(2, 11, { Status: "Received", InsPayEst: 51.4, InsPayAmt: 40, DedEstOverride: 10, ClaimPaymentNum: 8 }),
    ],
  });
  const made = madeRow(data, { ClaimProcNum: 0, ProcNum: 11, Status: "Supplemental", InsPayAmt: 5 }, today);
  expect(made).toMatchObject({
    ClaimProcNum: 0,
    ProvNum: 91,
    Status: "Supplemental",
    InsPayAmt: 5,
    InsPayEst: 0,
    DedEstOverride: 10,
    ClaimPaymentNum: 0,
    DateCP: today,
    DateEntry: today,
  });
});

test("a total payment begins with what the claim has", () => {
  const data = dataOf({ claim: { ProvTreat: 92, ClinicNum: 3 } });
  const made = madeRow(data, { ClaimProcNum: 0, ProcNum: 0, InsPayAmt: 8 }, today);
  expect(made).toMatchObject({
    Status: "Received",
    ClaimNum: 14,
    PatNum: 1,
    PlanNum: 61,
    InsSubNum: 71,
    ProvNum: 92,
    ClinicNum: 3,
    ProcDate: "2026-12-16",
    DateCP: today,
  });
});

test("the window has the row as the payment has it", () => {
  const given = { ClaimProcNum: 1, ProcNum: 11, InsPayAmt: 30 };
  const stored = storedWindow({ ClaimProcNum: 1, ClaimProc: { ...row(1, 11), ETag: "1" } } as never, given);
  expect(stored.ClaimProc).toMatchObject({ InsPayAmt: 30, ProvNum: 91 });
  const made = madeWindow({ PatNum: 1, BlueBookText: "Blue book" } as never, row(0, 11, { InsEstTotal: 80 }));
  expect(made.NextInsBlueBookLog).toMatchObject({ AllowedFee: 80, Description: "Blue book" });
  expect(madeWindow({ PatNum: 1, BlueBookText: null } as never, row(0, 11)).NextInsBlueBookLog).toBeNull();
});
