// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { claimsBeside, mayHaveEob, primaryPayments } from "./primary-eob";
import { dataOf, row } from "./testing";

test("the checks of the first insurance that have a scan, by their day, with who else they pay", () => {
  const payments = [
    { ClaimPaymentNum: 9, CarrierName: "Sample Insurance", CheckNum: "1077", CheckDate: "2026-12-20", CheckAmt: 76 },
    { ClaimPaymentNum: 8, CarrierName: "", CheckNum: "", CheckDate: "2026-12-10", CheckAmt: 20 },
    { ClaimPaymentNum: 7, CheckDate: "2026-12-01", CheckAmt: 5 },
  ];
  const scan = (EobAttachNum: number, ClaimPaymentNum: number, FileName: string, hour: number) => ({
    EobAttachNum,
    ClaimPaymentNum,
    FileName,
    DateTCreated: `2026-12-21T0${hour}:00:00-08:00`,
  });
  const scans = [scan(3, 9, "b.PDF", 9), scan(2, 9, "a.png", 8), scan(1, 8, "c.jpg", 8)];
  const found = primaryPayments(payments, scans, new Map([[9, [1, 1, 5, 6, 5]]]), 1);
  expect(found.map((one) => [one.title, one.others])).toEqual([
    ["12/10/2026, $20.00", 0],
    ["Sample Insurance, check 1077, 12/20/2026, $76.00", 2],
  ]);
  // The oldest scan first, and a name by which it is known as the EOB, without a patient in it.
  expect(found[1]?.scans).toEqual([
    { EobAttachNum: 2, name: "PrimaryEOB_2026-12-20_1.png", isPdf: false },
    { EobAttachNum: 3, name: "PrimaryEOB_2026-12-20_2.pdf", isPdf: true },
  ]);
});

test("only for a secondary claim whose files go with it", () => {
  const Sending = { ...dataOf().Sending, CommBridge: "OpenPmsApi" as const };
  const second = { ClaimType: "S" };
  expect(mayHaveEob(dataOf({ claim: second, Sending }))).toBe(true);
  expect(mayHaveEob(dataOf({ claim: second }))).toBe(false);
  expect(mayHaveEob(dataOf({ Sending }))).toBe(false);
  const beside = [row(5, 11, { ClaimNum: 13 }), row(6, 12, { ClaimNum: 13 }), row(7, 12, { ClaimNum: 0 })];
  expect(claimsBeside(dataOf({ OtherClaimProcs: beside }))).toEqual([13]);
});
