// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { listsOf } from "../testing";
import {
  allowedSchedule,
  capitationWriteOff,
  limited,
  partsOf,
  patientPortion,
  paymentRowPreview,
  readOwnPercent,
  rowBody,
  rowFaults,
  rowFields,
  rowHolds,
  statusFault,
  type Window,
  workedBody,
} from "./claim-procedure";

const windowOf = (row: object = {}, more: object = {}): Window =>
  ({
    ClaimProcNum: 1,
    PatNum: 912,
    ClaimProc: {
      ClaimProcNum: 1,
      ProcNum: 11,
      PatNum: 912,
      PlanNum: 61,
      InsSubNum: 71,
      Status: "Estimate",
      AllowedOverride: -1,
      CopayAmt: -1,
      CopayOverride: -1,
      DedEst: 50,
      DedEstOverride: -1,
      Percentage: 80,
      PercentOverride: -1,
      PaidOtherIns: -1,
      PaidOtherInsOverride: -1,
      BaseEst: 160,
      InsEstTotal: 120,
      InsEstTotalOverride: -1,
      WriteOffEst: -1,
      WriteOffEstOverride: -1,
      ETag: '"1"',
      ...row,
    },
    Claim: null,
    Procedure: { ProcNum: 11, ProcFee: 200, ProcStatus: "TP", ProcDate: "2026-12-01", DateEntryC: "2026-12-01" },
    OtherClaimProcsOfClaim: [],
    InsPlans: [{ PlanNum: 61, PlanType: "" }],
    PayPlans: [],
    InsBlueBookLogs: [],
    NextInsBlueBookLog: null,
    IsOrthoLinked: false,
    ...more,
  }) as never;
const onClaim = (row: object = {}, more: object = {}) =>
  windowOf({ ClaimNum: 14, Status: "NotReceived", ...row }, { Claim: { ClaimNum: 14, ClaimStatus: "S" }, ...more });
const only =
  (...lacks: readonly string[]) =>
  (name: string) =>
    lacks.includes(name) ? { needs: name } : {};
const rights = (...lacks: readonly string[]) => ({ missing: only(...lacks) }) as never;

test("-1 is nothing typed, and an emptied override goes out as -1 again", () => {
  const fields = rowFields(windowOf({ PercentOverride: 50, AllowedOverride: 0 }).ClaimProc);
  expect(fields).toMatchObject({ PercentOverride: "50", AllowedOverride: 0, CopayOverride: null });
  expect(rowBody({ PercentOverride: "", AllowedOverride: null, InsPayAmt: 1250 })).toEqual({
    PercentOverride: -1,
    AllowedOverride: -1,
    InsPayAmt: 12.5,
  });
  expect(["", "80", "80%", "101", "x"].map(readOwnPercent)).toEqual([-1, 80, 80, null, null]);
});

test("with what somebody typed goes only what was worked out otherwise than it is stored", () => {
  const stored = windowOf().ClaimProc;
  expect(workedBody(stored, { ...stored, InsEstTotal: 90, BaseEst: 160 })).toEqual({ InsEstTotal: 90 });
  expect(workedBody(stored, undefined)).toEqual({});
});

test("which status can be chosen, by the plan, the claim and the check", () => {
  expect(statusFault("Received", onClaim())).toBeUndefined();
  expect(statusFault("Estimate", onClaim())).toMatch(/doesn't become an estimate/);
  expect(statusFault("CapClaim", onClaim())).toMatch(/^A category percentage insurance plan/);
  const capitation = { InsPlans: [{ PlanNum: 61, PlanType: "c" }], Claim: { ClaimNum: 14, ClaimStatus: "S" } };
  expect(statusFault("Received", onClaim({ Status: "CapClaim" }, capitation))).toMatch(/CapClaim is the only valid/);
  expect(statusFault("NotReceived", onClaim({ Status: "Received", ClaimPaymentNum: 5 }))).toMatch(
    /Received or Supplem/,
  );
  const other = { OtherClaimProcsOfClaim: [{ ProcNum: 11, Status: "Received" }] };
  const claim = { Claim: { ClaimNum: 14, ClaimStatus: "S" } };
  expect(statusFault("Received", onClaim({ Status: "Supplemental" }, { ...other, ...claim }))).toMatch(/supplemental/);
});

test("from the procedure the payer's amounts are only read; a check holds amount and day", () => {
  expect(rowHolds(onClaim(), "procedure", rights())).toMatchObject({ ofClaim: true, insPay: true, writeOff: true });
  expect(rowHolds(onClaim(), "claim", rights())).toMatchObject({ ofClaim: false, insPay: false, writeOff: false });
  const check = rowHolds(onClaim({ Status: "Received", ClaimPaymentNum: 5 }), "claim", rights());
  expect(check).toMatchObject({ insPay: true, paymentDay: true, save: {}, delete: { why: expect.any(String) } });
  expect(rowHolds(onClaim(), "claim", rights("ClaimSentEdit")).save).toEqual({ needs: "ClaimSentEdit" });
  const locked = windowOf({}, { Procedure: { ProcNum: 11, ProcStatus: "C", IsLocked: true } });
  expect(rowHolds(locked, "procedure", rights()).save.why).toBe("The procedure is locked.");
  // Who may not change a write-off could go round that by deleting the row.
  expect(rowHolds(windowOf(), "procedure", rights("InsWriteOffEdit"))).toMatchObject({
    save: {},
    writeOffEst: true,
    delete: { needs: "InsWriteOffEdit" },
  });
});

test("what Save says", () => {
  const how = { today: "2027-01-01", mayBeLater: false };
  const faults = (window: Window, more: object) => {
    const before = rowFields(window.ClaimProc);
    const all = rowFaults({ ...before, ...more }, before, window, how);
    return Object.values(all).filter(Boolean);
  };
  expect(faults(onClaim(), { WriteOff: -100 })).toEqual([
    "Only supplemental payments may have a negative write-off amount.",
  ]);
  expect(faults(onClaim(), { Status: "Received", DateCP: "2027-01-02" })).toEqual([
    "Payment date cannot be for the future.",
  ]);
  const linked = windowOf({}, { IsOrthoLinked: true });
  expect(faults(linked, { DedEstOverride: 0 })).toEqual([
    "Cannot edit estimate information for procedures attached to ortho cases.",
  ]);
  expect(faults(linked, { Remarks: "x" })).toEqual([]);
});

test("the patient's part, and the write-off of a capitation plan", () => {
  const window = windowOf();
  const mine = rowFields(window.ClaimProc);
  expect(patientPortion(window, mine, window.ClaimProc)).toBe(8000);
  expect(patientPortion(window, { ...mine, InsEstTotalOverride: 15000 }, window.ClaimProc)).toBe(5000);
  const paid = onClaim({ Status: "Received", InsPayAmt: 100, WriteOff: 20 });
  expect(patientPortion(paid, rowFields(paid.ClaimProc), paid.ClaimProc)).toBe(8000);
  expect(capitationWriteOff(window, 3000)).toBe(17000);
  expect(capitationWriteOff(windowOf({ CopayAmt: 250 }), null)).toBe(0);
});

test("what isn't billed has no amounts, and history only its days", () => {
  expect(partsOf(windowOf(), { Status: "Estimate", NoBillIns: true })).toMatchObject({ estimate: false });
  expect(partsOf(windowOf(), { Status: "InsHist", NoBillIns: false })).toMatchObject({
    estimate: false,
    isHistory: true,
  });
  expect(partsOf(onClaim(), { Status: "NotReceived", NoBillIns: false })).toMatchObject({
    estimate: true,
    claim: true,
  });
});

test("Edit Allowed Amt: which fee schedule, and why not", () => {
  const schedules = [
    { FeeSchedNum: 3, Description: "Made-up fees" },
    { FeeSchedNum: 4, Description: "Old fees", IsHidden: true },
  ];
  const of = (plan: object, prefs = {}) =>
    allowedSchedule(
      {
        ClaimProc: { PlanNum: 61 },
        InsPlans: [{ PlanNum: 61, PlanType: "", ...plan }],
        InsSubs: [{ InsSubNum: 71, PlanNum: 61 }],
        PatPlans: [{ InsSubNum: 71, Ordinal: 1 }],
        Procedure: { CodeNum: 1 },
      } as never,
      schedules,
      listsOf({ prefs }),
    );
  expect(of({ AllowedFeeSched: 3 })).toMatchObject({ schedule: { FeeSchedNum: 3 }, needsSetup: false });
  expect(of({ PlanType: "p", FeeSched: 3 })).toMatchObject({ schedule: { FeeSchedNum: 3 }, needsSetup: true });
  expect(of({ FeeSched: 3 }).why).toMatch(/^Plan must either be a PPO type/);
  expect(of({ AllowedFeeSched: 4 }).why).toMatch(/is hidden/);
  const book = { AllowedFeeSched: 3, IsBlueBookEnabled: true };
  expect(of(book, { AllowedFeeSchedsAutomate: "2" }).why).toMatch(/Blue Book feature is on/);
  expect(of(book).schedule?.FeeSchedNum).toBe(3);
});

test("a row of a payment: its status, its plan, copay and percentage aren't changed there", () => {
  const ofNew = { isNew: true };
  const stored = onClaim({ Status: "Received", DateCP: "2026-12-16" });
  const made = onClaim({ Status: "Supplemental", ClaimProcNum: 0, DateCP: "2026-12-31" });
  expect(rowHolds(stored, "claim", rights(), ofNew)).toMatchObject({
    save: {},
    delete: { why: "It is stored on the claim, and is deleted there." },
    status: "Change this in Edit Claim, before the payment.",
    payPlan: "Change this in Edit Claim, before the payment.",
    copayAndPercent: "Change this in Edit Claim, before the payment.",
    writeOff: false,
  });
  expect(rowHolds(made, "claim", rights(), ofNew).delete).toEqual({});
  expect(rowHolds(made, "claim", rights(), { ...ofNew, writeOffWhy: "left out" }).writeOff).toBe(true);
  // What was paid before needs the right to change payments; a payment that begins here doesn't.
  expect(rowHolds(stored, "claim", rights("InsPayEdit"), ofNew).save).toEqual({});
  expect(rowHolds(stored, "claim", rights("InsPayEdit"), { isNew: false }).save).toEqual({ needs: "InsPayEdit" });
  expect(rowHolds(stored, "claim", rights())).toMatchObject({ payPlan: undefined, copayAndPercent: undefined });
});

test("on a claim the payment itself gives the status, but for a capitation plan's total; its plan can be chosen", () => {
  const ofClaim = { isNew: true, givesStatus: true, takesPlan: true };
  const capitation = { InsPlans: [{ PlanNum: 61, PlanType: "c" }] };
  const holdsOf = (row: object, more: object = {}) =>
    rowHolds(onClaim({ Status: "Received", ...row }, more), "claim", rights(), ofClaim);
  const given = { status: "The payment itself gives the status.", payPlan: undefined };
  expect(holdsOf({})).toMatchObject(given);
  expect(holdsOf({}, capitation)).toMatchObject(given);
  const total = { ClaimProcNum: 0, ProcNum: 0 };
  expect(holdsOf(total, { Procedure: null })).toMatchObject(given);
  expect(holdsOf(total, { Procedure: null, ...capitation })).toMatchObject({ status: undefined, payPlan: undefined });
});

test("the estimate of a payment's row is asked with all that stands in it", () => {
  const window = onClaim({ ClaimProcNum: 0, Status: "Supplemental", ProcDate: "2026-12-16" });
  const mine = { ...rowFields(window.ClaimProc), AllowedOverride: 15000, InsPayAmt: 12000 };
  expect(paymentRowPreview(window, mine)).toMatchObject({
    PatNum: 912,
    Procedures: [{ ProcNum: 11, Procedure: {} }],
    ClaimProcs: [
      { ClaimProcNum: null, Status: "Supplemental", AllowedOverride: 150, InsPayAmt: 120, BaseEst: 160, PlanNum: 61 },
    ],
    History: false,
    OnlyRow: true,
  });
});

test("the API's limits of two overrides come back into the row", () => {
  const { ClaimProc } = onClaim();
  const mine = { ...rowFields(ClaimProc), AllowedOverride: 25000, DedEstOverride: 5000 };
  expect(limited(mine, { ...ClaimProc, AllowedOverride: 200, DedEstOverride: 50 })).toEqual({ AllowedOverride: 20000 });
  expect(limited(mine, undefined)).toEqual({});
});
