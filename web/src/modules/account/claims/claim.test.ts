// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, test } from "vitest";
import { type Permission, permissionName } from "../../../app/rights";
import { shortDate } from "../../../ui/dates";
import { listsOf } from "../testing";
import {
  beginPayment,
  changeLine,
  compare,
  edited,
  type Mode,
  moveDeductible,
  type Payment,
  patientOf,
  paymentBody,
  paymentFault,
  paymentTotals,
  stillOpen,
  toEdit,
  writeOffUnpaid,
} from "./claim-payment";
import { claimRows, storedTotals, totalsOf } from "./claim-rows";
import { type Edit, recalculateBody, saveBody, saveFault, saveQuestions } from "./claim-save";
import { claimBlocks, deleteQuestion, mainAction, splitProcedures, statusChoices, steps } from "./claim-state";
import { batchBody, checkBody, checkFault, makesDeposit, missingFields } from "./finalize";
import { dataOf, row } from "./testing";

const today = "2026-12-31";
const lists = listsOf();
const received = { Status: "Received", InsPayAmt: 51.4, FeeBilled: 64.25, InsPayEst: 51.4 } as const;

describe("the list", () => {
  test("a row in words, and the sums of the API", () => {
    const data = dataOf();
    const rows = claimRows(data, lists);
    expect(rows[0]).toMatchObject({
      number: "1",
      date: shortDate("2026-12-16"),
      provider: "GRAY",
      code: "EX001",
      tooth: "30",
      description: "Made-up filling",
      fee: 6425,
      billed: 6425,
      allowed: null,
      insEst: 5140,
      patient: 6425,
      status: "NotRec",
      isPaid: false,
    });
    expect(storedTotals(data, rows)).toMatchObject({ fee: 15925, billed: 15925, insEst: 12740, patient: 15925 });
    expect(totalsOf(rows)).toEqual(storedTotals(data, rows));
  });

  test("a payment that is on no check, one as a total, and a supplemental one", () => {
    const ClaimProcs = [
      row(1, 11, received),
      row(2, 11, { Status: "Supplemental", InsPayAmt: 5, ClaimPaymentNum: 8 }),
      row(3, 0, { Status: "Received", DateCP: "2026-12-30" }),
      row(4, 12, { IsOverpay: true }),
      row(5, 12, { Status: "Supplemental", IsTransfer: true }),
    ];
    const rows = claimRows(dataOf({ ClaimProcs }), lists);
    expect(rows.map(({ date }) => date)).toEqual([
      "Not Final",
      shortDate("2026-12-16"),
      shortDate("2026-12-30"),
      shortDate("2026-12-16"),
      shortDate("2026-12-16"),
    ]);
    expect(rows.map(({ status }) => status)).toEqual(["Recd", "Supp", "Recd", "PndSup", "Txfr"]);
    expect(rows[2]?.description).toBe("Total Payment");
    // The fee counts once.
    expect(rows[1]?.patient).toBe(-500);
    expect(rows[1]?.isPaid).toBe(true);
  });

  test("units count", () => {
    const Procedures = [{ ProcNum: 11, CodeNum: 1, ProcFee: 10, UnitQty: 2, BaseUnits: 1 }];
    expect(claimRows(dataOf({ Procedures, ClaimProcs: [row(1, 11)] }), lists)[0]?.fee).toBe(3000);
  });
});

describe("how far it is", () => {
  const at = (ClaimStatus: string, more = {}) => dataOf({ claim: { ClaimStatus, ...more } });
  const blocksOf = (data = dataOf(), granted: readonly Permission[] = [], how = {}, prefs = {}) =>
    claimBlocks(
      data,
      listsOf({ prefs }),
      { missing: (one) => (granted.includes(one) ? {} : { needs: permissionName(one) }) },
      { today, ...how },
    );
  const all: readonly Permission[] = ["ClaimSend", "ClaimSentEdit", "PreAuthSentEdit", "InsPayCreate", "ClaimDelete"];
  const open = (data: ReturnType<typeof dataOf>, how = {}, prefs = {}) =>
    Object.entries(blocksOf(data, all, how, prefs)).flatMap(([name, { needs, why }]) => (needs || why ? [] : name));

  test("three steps, and why it waits", () => {
    expect(steps(at("H")).map(({ name, state }) => [name, state])).toEqual([
      ["Hold Until Prior Received", "now"],
      ["Sent", "open"],
      ["Received", "open"],
    ]);
    expect(steps(at("R", { DateReceived: "2026-12-31" })).map(({ day, state }) => [day, state])).toEqual([
      ["", "done"],
      [shortDate("2026-12-16"), "done"],
      [shortDate("2026-12-31"), "now"],
    ]);
    expect([at("W"), at("S"), at("R")].map(mainAction)).toEqual(["send", "pay", null]);
  });

  test("what can be done with a sent claim, a received one, a new one and a preauthorization", () => {
    expect(open(at("S"))).toEqual(["save", "resend", "byTotal", "byProcedure", "recalculate", "split", "delete"]);
    const ofReceived = dataOf({ claim: { ClaimStatus: "R" }, ClaimProcs: [row(1, 11, received)] });
    expect(open(ofReceived)).toContain("supplemental");
    expect(open(ofReceived)).toContain("finalize");
    expect(open(ofReceived)).not.toContain("delete");
    expect(open(at("W"), { isNew: true })).toEqual(["save", "send", "recalculate", "split", "delete"]);
    expect(open(at("S", { ClaimType: "PreAuth" }))).toEqual(["save", "resend", "byProcedure", "recalculate", "delete"]);
  });

  test("a plan decides how payments are entered", () => {
    const of = (PlanType: string) => dataOf({ InsPlans: [{ PlanNum: 61, PlanType }] });
    expect(open(of("p"))).not.toContain("byTotal");
    expect(open(of("c"))).not.toContain("byProcedure");
  });

  test("each says which permission is missing", () => {
    expect(blocksOf().resend).toEqual({ needs: permissionName("ClaimSend") });
    expect(blocksOf().save).toEqual({ needs: permissionName("ClaimSentEdit") });
    expect(blocksOf(at("W")).save).toEqual({});
    expect(blocksOf().byProcedure).toEqual({ needs: permissionName("InsPayCreate") });
    expect(blocksOf(at("S", { ClaimType: "PreAuth" })).byProcedure).toEqual({
      needs: permissionName("PreAuthSentEdit"),
    });
  });

  test("a claim that waits for its seat isn't sent, and a dropped plan isn't computed again", () => {
    const held = at("U", { SeatHold: { State: "Waiting", ProcNums: [11] } as never });
    expect(blocksOf(held, all).send.why).toMatch(/waits/);
    expect(blocksOf(dataOf({ PatPlans: [] }), all).recalculate.why).toMatch(/dropped/);
  });

  test("a primary claim is held for no other, unless the practice wants it", () => {
    const has = (data = dataOf(), prefs = {}) =>
      statusChoices(data, listsOf({ prefs })).some(({ value }) => value === "H");
    expect(has()).toBe(false);
    expect(has(at("H"))).toBe(true);
    expect(has(at("S", { ClaimType: "S" }))).toBe(true);
    expect(has(dataOf(), { PriClaimAllowSetToHoldUntilPriReceived: "1" })).toBe(true);
  });

  test("before it is deleted", () => {
    expect(deleteQuestion(dataOf(), lists)).toBe("Delete Claim?");
    expect(deleteQuestion(dataOf({ EraEtransNums: [5] }), lists)).toMatch(
      /^This claim is attached to at least one ERA/,
    );
    expect(deleteQuestion(at("S", { ClaimType: "PreAuth" }), lists)).toBe("Delete PreAuthorization?");
  });

  test("a part of it goes to a claim of its own", () => {
    const data = dataOf();
    const [one, other] = data.ClaimProcs;
    if (!one || !other) throw new Error();
    expect(splitProcedures(data, [one])).toEqual({ ProcNums: [11] });
    expect(splitProcedures(data, [])).toHaveProperty("refusal");
    expect(splitProcedures(data, [one, other])).toHaveProperty("refusal");
    expect(splitProcedures(data, [{ ...one, InsPayAmt: 1 }])).toHaveProperty("refusal");
    expect(splitProcedures(data, [{ ...one, ProcNum: 0 }])).toHaveProperty("refusal");
  });
});

describe("saving a claim", () => {
  const body = (edit: Edit, data = dataOf(), isNew = false) => saveBody(data, edit, { today, isNew });

  test("only what was changed is sent, and nothing when nothing was", () => {
    expect(body({ ClaimNote: "", PlaceService: undefined as never, DateSent: "2026-12-16" })).toBeUndefined();
    expect(body({ ClaimNote: "Made up", DateSent: "2026-12-16", OrigRefNum: "EX77" })).toEqual({
      Claim: { ClaimNote: "Made up" },
      OrigRefNum: "EX77",
    });
    expect(body({ DateReceived: null }, dataOf({ claim: { DateReceived: "2026-12-30" } }))).toEqual({
      Claim: { DateReceived: null },
    });
    expect(body({ IsOrtho: true }, dataOf({ claim: { IsOrtho: false } }))).toEqual({ Claim: { IsOrtho: true } });
  });

  test("a new claim is saved also without a change", () => {
    expect(body({}, dataOf(), true)).toEqual({ Claim: {}, IsNew: true });
  });

  test("sent for the first time by hand", () => {
    const data = dataOf({ claim: { ClaimStatus: "W", DateSentOrig: null } });
    expect(body({ ClaimStatus: "S" }, data)).toEqual({ Claim: { ClaimStatus: "S", DateSentOrig: today } });
  });

  test("received with all its procedures, each with its version", () => {
    const ClaimProcs = [row(1, 11), row(2, 12, { Status: "Received" }), row(3, 12, { IsOverpay: true })];
    expect(body({ ClaimStatus: "R" }, dataOf({ ClaimProcs }))).toEqual({
      Claim: { ClaimStatus: "R", DateReceived: today },
      ClaimProcs: [{ ClaimProcNum: 1, SecDateTEdit: "2026-12-16T09:00:01Z", Status: "Received", DateCP: today }],
    });
  });

  test("another clinic is that of its rows too", () => {
    const saved = body({ ClinicNum: 5 });
    expect(saved?.Claim).toEqual({ ClinicNum: 5 });
    expect(saved?.ClaimProcs?.map(({ ClaimProcNum, ClinicNum }) => [ClaimProcNum, ClinicNum])).toEqual([
      [1, 5],
      [2, 5],
    ]);
  });

  test("Recalculate changes nothing else", () => {
    expect(recalculateBody).toEqual({ Claim: {}, Recalculate: true });
  });

  test("what has to be put right", () => {
    const fault = (edit: Edit, prefs = {}, data = dataOf()) => saveFault(data, edit, listsOf({ prefs }));
    expect(fault({})).toBeUndefined();
    expect(fault({ DateService: null })).toBe("Please enter a date of service");
    expect(fault({ DateSent: null })).toBe("Please enter date sent.");
    expect(fault({ ClaimStatus: "I" })).toMatch(/^Cannot change status/);
    expect(fault({ UniformBillType: "999", CorrectionType: "Replacement" })).toMatch(/^Correction type/);
    const addp = dataOf({ InsPlans: [{ PlanNum: 61, GroupName: "Made-up ADDP" }] });
    expect(fault({}, { ClaimsValidateACN: "1" }, addp)).toMatch(/ACN number/);
    expect(fault({ ClaimNote: "ACN12345" }, { ClaimsValidateACN: "1" }, addp)).toBeUndefined();
  });

  test("what is asked before", () => {
    const asked = (edit: Edit, data = dataOf(), prefs = {}) => saveQuestions(data, edit, listsOf({ prefs }));
    expect(asked({})).toEqual([]);
    expect(asked({ ClaimStatus: "R" })).toEqual(["All items will be marked received. Continue?"]);
    expect(asked({ ClaimStatus: "R" }, dataOf(), { ClaimFinalizeWarning: "1" })).toHaveLength(2);
    expect(asked({}, dataOf({ ClaimProcs: [row(1, 11, received)] }))[0]).toMatch(/marked received/);
  });
});

describe("a payment", () => {
  const begin = (mode: Mode, data = dataOf(), how: Parameters<typeof beginPayment>[3] = {}, prefs = {}): Payment => {
    const begun = beginPayment(mode, data, listsOf({ prefs }), how);
    if ("refusal" in begun) throw new Error(begun.refusal);
    return begun.payment;
  };
  const refusal = (...of: Parameters<typeof beginPayment>) => {
    const begun = beginPayment(...of);
    return "refusal" in begun ? begun.refusal : undefined;
  };
  const split = { ClaimPayByTotalSplitsAuto: "1" };
  const paid = ({ lines }: Payment) => lines.map(({ insPay }) => insPay);

  describe("a correction", () => {
    const entered = { Status: "Received", InsPayAmt: 51.4, InsPayEst: 51.4, DedApplied: 5, Remarks: "B7" } as const;
    const data = dataOf({
      claim: { ClaimStatus: "R" },
      ClaimProcs: [
        row(1, 11, entered),
        row(2, 12, { Status: "Received", InsPayAmt: 76, InsPayEst: 76, ClaimPaymentNum: 70 }),
        row(3, 0, { Status: "Received", InsPayAmt: 10 }),
      ],
    });
    test("begins with what was entered, and sends only what is different", () => {
      const payment = begin("InPlace", data);
      expect(payment.lines.map(({ key, insPay, deduct }) => [key, insPay, deduct])).toEqual([["1", 5140, 500]]);
      expect(paymentBody(payment)).toEqual({ Mode: "InPlace", Procedures: [] });
      const body = paymentBody(changeLine(payment, "1", { insPay: 0 }));
      expect(body).toEqual({
        Mode: "InPlace",
        // Its payment plan, its deductible and its remarks stay as they are stored.
        Procedures: [{ ClaimProcNum: 1, Status: "Received", InsPayAmt: 0, SecDateTEdit: expect.any(String) }],
      });
      expect(compare(data, payment)).toBeUndefined();
    });
    test("not on a check, not a total, and not what waits for its payment", () => {
      const [, onCheck, total] = data.ClaimProcs;
      const why = (chosen: typeof data.ClaimProcs, of = data) => refusal("InPlace", of, lists, { chosen });
      expect(why([onCheck as never])).toContain("on an insurance check");
      expect(why([total as never])).toContain("Select only procedures");
      expect(why([], dataOf())).toContain("No payment of a procedure is entered");
      const block = (of: typeof data) =>
        claimBlocks(of, lists, { missing: () => ({}) }, { today: "2027-01-12" }).correct;
      expect(block(data)).toEqual({});
      expect(block(dataOf()).why).toBe("No payment is entered yet.");
      expect(block(dataOf({ ClaimProcs: [onCheck as never] })).why).toContain("Take it off the check first");
      const lacks = (name: string) => ({ missing: (one: string) => (one === name ? { needs: name } : {}) });
      const needs = (name: string) =>
        claimBlocks(data, lists, lacks(name) as never, { today: "2027-01-12" }).correct.needs;
      expect([needs("InsPayEdit"), needs("ClaimProcReceivedEdit")]).toEqual(["InsPayEdit", "ClaimProcReceivedEdit"]);
    });
  });

  test("by procedure: it begins with what is expected", () => {
    const payment = begin("ByProcedure");
    expect(paid(payment)).toEqual([5140, 7600]);
    expect(payment.lines.map(patientOf)).toEqual([1285, 1900]);
    expect(paymentTotals(payment)).toMatchObject({ billed: 15925, insPay: 12740, patient: 3185 });
    expect(compare(dataOf(), payment)).toEqual({
      expected: 12740,
      entered: 12740,
      difference: 0,
      patientExpected: 3185,
      patientAfter: 3185,
    });
    expect(paymentBody(payment)).toEqual({
      Mode: "ByProcedure",
      Procedures: [
        {
          ClaimProcNum: 1,
          Status: "Received",
          InsPayAmt: 51.4,
          WriteOff: 0,
          DedApplied: 0,
          PayPlanNum: 0,
          SecDateTEdit: "2026-12-16T09:00:01Z",
        },
        expect.objectContaining({ ClaimProcNum: 2, InsPayAmt: 76 }),
      ],
    });
  });

  test("what is left open after it, which one is asked about", () => {
    const data = dataOf({ ClaimProcs: [row(1, 11), row(2, 12), row(3, 11, { IsOverpay: true })] });
    const first = paymentBody(begin("ByProcedure", data, { chosen: data.ClaimProcs.slice(0, 1) }));
    expect(stillOpen(data, first).map((one) => one.ClaimProcNum)).toEqual([2]);
    expect(stillOpen(data, paymentBody(begin("ByProcedure", data)))).toEqual([]);
    expect(stillOpen(data, { Mode: "ByTotal" })).toEqual([]);
  });

  test("only what is selected, and nothing that is received or on a check", () => {
    const data = dataOf();
    expect(begin("ByProcedure", data, { chosen: data.ClaimProcs.slice(1) }).lines.map(({ key }) => key)).toEqual(["2"]);
    const one = (more: Parameters<typeof row>[2]) => dataOf({ ClaimProcs: [row(1, 11, more)] });
    expect(refusal("ByProcedure", one({ Status: "Received", ClaimPaymentNum: 3 }), lists)).toMatch(/already been paid/);
    expect(refusal("ByProcedure", one({ Status: "Received" }), lists)).toMatch(/already received/);
    expect(refusal("ByProcedure", one({ IsOverpay: true }), lists)).toMatch(/already been paid/);
    expect(refusal("ByProcedure", data, lists, { chosen: [row(9, 0)] })).toBe("You can only select procedures.");
    expect(refusal("ByProcedure", data, lists, { chosen: [row(9, 11, { ClaimPaymentNum: 3 })] })).toMatch(/checks/);
  });

  test("as a total: one row beside the procedures", () => {
    const data = dataOf({ ClaimProcs: [row(1, 11, { DedApplied: 10, InsPayEst: 41.4, WriteOff: 2 }), row(2, 12)] });
    const payment = begin("ByTotal", data);
    expect(payment.lines).toMatchObject([{ kind: "Total", insPay: 4140, deduct: 1000 }]);
    const body = paymentBody(changeLine(payment, "total", { insPay: 4000, remarks: "Made up" }), today);
    expect(body).toEqual({
      Mode: "ByTotal",
      InsPayAmt: 40,
      WriteOff: 0,
      DedApplied: 10,
      DateCP: today,
      Procedures: [
        {
          ClaimProcNum: 0,
          RowKey: "total",
          NewRow: "Total",
          Status: "Received",
          InsPayAmt: 40,
          WriteOff: 0,
          DedApplied: 10,
          AllowedOverride: -1,
          Remarks: "Made up",
          PayPlanNum: 0,
          ClaimPaymentTracking: 0,
        },
      ],
    });
    expect(compare(data, payment)).toMatchObject({ expected: 4140, patientExpected: 11585, patientAfter: 11585 });
  });

  test("a total that is spread: up to the estimates, then up to the fees, the rest on the first", () => {
    const of = (total: number) => paid(begin("ByTotal", dataOf(), { total }, split));
    expect(of(12000)).toEqual([5140, 6860]);
    expect(of(13000)).toEqual([5400, 7600]);
    expect(of(15925)).toEqual([6425, 9500]);
    expect(of(16000)).toEqual([6500, 9500]);
    expect(of(0)).toEqual([0, 0]);
    const body = paymentBody(begin("ByTotal", dataOf(), { total: 12000 }, split), today);
    expect(body).not.toHaveProperty("InsPayAmt");
    expect(body.Procedures?.map((one) => one.InsPayAmt)).toEqual([51.4, 68.6]);
    // Each procedure is received with it, also one that gets nothing; a supplemental row stays what it is.
    expect(body.Procedures?.map((one) => one.Status)).toEqual(["Received", "Received"]);
    const more = dataOf({ ClaimProcs: [row(1, 11), row(2, 12), row(3, 11, { Status: "Supplemental" })] });
    const statuses = paymentBody(begin("ByTotal", more, { total: 100 }, split), today).Procedures;
    expect(statuses?.map((one) => [one.InsPayAmt, one.Status])).toEqual([
      [1, "Received"],
      [0, "Received"],
      [0, "Supplemental"],
    ]);
    expect(refusal("ByTotal", dataOf(), listsOf({ prefs: split }), { total: -1 })).toMatch(/greater than or equal/);
    // Capitation is never spread.
    const cap = dataOf({ ClaimProcs: [row(1, 11, { Status: "CapClaim" })] });
    expect(begin("ByTotal", cap, { total: 500 }, split).lines[0]?.kind).toBe("Total");
  });

  test("a supplemental payment follows a received row and begins with nothing", () => {
    const one = row(1, 11, { ...received, Remarks: "Before" });
    const data = dataOf({ ClaimProcs: [one, row(2, 12)] });
    const payment = changeLine(begin("Supplemental", data, { chosen: [one] }), "supp-1", { insPay: 500 });
    expect(payment.lines.map(patientOf)).toEqual([-500]);
    expect(compare(data, payment)).toBeUndefined();
    expect(paymentBody(payment).Procedures).toEqual([
      {
        ClaimProcNum: 0,
        RowKey: "supp-1",
        NewRow: "Supplemental",
        Status: "Supplemental",
        FromClaimProcNum: 1,
        InsPayAmt: 5,
        WriteOff: 0,
        DedApplied: 0,
        AllowedOverride: -1,
        Remarks: "",
        ClaimPaymentTracking: 0,
        SecDateTEdit: "2026-12-16T09:00:01Z",
      },
    ]);
    expect(refusal("Supplemental", data, lists)).toMatch(/highlight procedures first/);
    expect(refusal("Supplemental", data, lists, { chosen: data.ClaimProcs })).toMatch(/must be status received/);
    const total = row(3, 0, { Status: "Received" });
    expect(refusal("Supplemental", data, lists, { chosen: [total] })).toMatch(/click 'As Total' again/);
  });

  test("the answer to a preauthorization: estimates, and no money", () => {
    const ClaimProcs = [row(1, 11, { Status: "Preauth", InsPayEst: 10 })];
    const data = dataOf({ claim: { ClaimType: "PreAuth" }, ClaimProcs });
    const payment = changeLine(begin("ByProcedure", data), "1", { insEst: 5500 });
    const [sent] = paymentBody(payment).Procedures ?? [];
    expect(sent).toMatchObject({ Status: "Preauth", InsPayEst: 55, InsPayAmt: 0 });
    expect(sent).not.toHaveProperty("PayPlanNum");
  });

  test("the deductible goes to one procedure, and the payments follow", () => {
    const ClaimProcs = [
      row(1, 11, { FeeBilled: 64.25, InsPayEst: 41.4, DedApplied: 10 }),
      row(2, 12, { FeeBilled: 95, InsPayEst: 76 }),
    ];
    const payment = begin("ByProcedure", dataOf({ ClaimProcs }));
    const moved = moveDeductible(payment, "2");
    expect(moved?.lines.map(({ deduct, insPay, insEst }) => [deduct, insPay, insEst])).toEqual([
      [0, 5140, 5140],
      [1000, 6600, 6600],
    ]);
    // The estimates are changed with it, so they are sent.
    expect(moved && paymentBody(moved).Procedures?.map(({ InsPayEst }) => InsPayEst)).toEqual([51.4, 66]);
    expect(moveDeductible(payment, "1")?.lines).toEqual(payment.lines);
    expect(moveDeductible(begin("ByProcedure"), "1")).toBeUndefined();
  });

  test("Write Off Unpaid: for all, or for one", () => {
    const payment = begin("ByProcedure");
    expect(writeOffUnpaid(payment).lines.map(({ writeOff }) => writeOff)).toEqual([1285, 1900]);
    expect(writeOffUnpaid(payment).lines.map(patientOf)).toEqual([0, 0]);
    expect(writeOffUnpaid(payment, "2").lines.map(({ writeOff }) => writeOff)).toEqual([0, 1900]);
  });

  test("an insurance payment plan: the only one is taken, among several one chooses", () => {
    const withPlans = (...numbers: number[]) =>
      dataOf({ PaymentEntry: { PayPlans: numbers.map((PayPlanNum) => ({ PayPlanNum })), BlueBookClaimProcNums: [] } });
    expect(begin("ByProcedure", withPlans(5)).PayPlanNum).toBe(5);
    const several = begin("ByProcedure", withPlans(5, 6));
    expect(paymentFault(several)).toMatch(/Choose the insurance payment plan/);
    expect(paymentFault(several, true)).toBeUndefined();
    expect(paymentFault({ ...several, PayPlanNum: 6 })).toBeUndefined();
    expect(paymentBody({ ...several, PayPlanNum: 6 }).Procedures?.every((one) => one.PayPlanNum === 6)).toBe(true);
  });

  test("what Edit Claim Procedure gives back of a row is sent, and nothing that was changed back", () => {
    const payment = begin("ByProcedure");
    const [first] = payment.lines;
    if (!first) throw new Error("no row");
    const given = toEdit(payment, first, today);
    expect(given).toMatchObject({ ClaimProcNum: 1, Status: "Received", DateCP: today });
    const before = { PayPlanNum: 0, FeeBilled: 60, WriteOffEstOverride: -1 } as const;
    const once = edited(first, { PayPlanNum: 6, FeeBilled: 50, WriteOffEstOverride: 7 }, before);
    expect(once.billed).toBe(5000);
    const bodyOf = (one: typeof once) => paymentBody({ ...payment, lines: [one] }).Procedures?.[0];
    expect(bodyOf(once)).toMatchObject({ Status: "Received", PayPlanNum: 6, FeeBilled: 50, WriteOffEstOverride: 7 });
    const back = bodyOf(
      edited(once, { FeeBilled: 60, WriteOffEstOverride: -1 }, { FeeBilled: 50, WriteOffEstOverride: 7 }),
    );
    expect(back).not.toHaveProperty("FeeBilled");
    expect(back).not.toHaveProperty("WriteOffEstOverride");
    // None, where the payment has a plan, is none.
    const none = edited(first, { PayPlanNum: 0 }, { PayPlanNum: 5 });
    expect(paymentBody({ ...payment, PayPlanNum: 5, lines: [none] }).Procedures?.[0]?.PayPlanNum).toBe(0);
  });

  test("which status goes with each way: that of the way itself, and only a total can be another", () => {
    const received = dataOf({ ClaimProcs: [row(1, 11, { Status: "Received" }), row(2, 12, { Status: "Received" })] });
    const sent = (payment: Payment) => paymentBody(payment).Procedures?.map(({ Status }) => Status);
    const changed = (payment: Payment): Payment => ({
      ...payment,
      lines: payment.lines.map((one) => edited(one, { Status: "CapClaim" }, { Status: "Received" })),
    });
    const ways: [Payment, string[]][] = [
      [begin("ByProcedure"), ["Received", "Received"]],
      [begin("Supplemental", received, { chosen: received.ClaimProcs }), ["Supplemental", "Supplemental"]],
      [begin("ByTotal", dataOf(), { total: 12000 }, { ClaimPayByTotalSplitsAuto: "1" }), ["Received", "Received"]],
    ];
    for (const [payment, statuses] of ways) {
      expect(sent(payment)).toEqual(statuses);
      expect(sent(changed(payment))).toEqual(statuses);
    }
    expect(sent(begin("ByTotal"))).toEqual(["Received"]);
    expect(sent(changed(begin("ByTotal")))).toEqual(["CapClaim"]);
  });

  test.each([
    ["P", "NotReceived", "Received", "Received"],
    ["P", "CapClaim", "Received", "Received"],
    ["Cap", "CapClaim", "CapClaim", "CapClaim"],
    ["Cap", "NotReceived", undefined, "NotReceived"],
  ] as const)(
    "by procedure on a claim %s a row %s becomes what the claim makes it",
    (ClaimType, Status, sent, shown) => {
      const payment = begin("ByProcedure", dataOf({ claim: { ClaimType }, ClaimProcs: [row(1, 11, { Status })] }));
      const [first] = payment.lines;
      if (!first) throw new Error("no row");
      expect(paymentBody(payment).Procedures?.[0]?.Status).toBe(sent);
      expect(toEdit(payment, first, today).Status).toBe(shown);
    },
  );

  test("a write-off below nothing only with a supplemental payment", () => {
    const payment = changeLine(begin("ByProcedure"), "1", { writeOff: -100 });
    expect(paymentFault(payment)).toBe("Only supplemental payments can have a negative write-off.");
  });

  test("the tracking goes along where it was changed", () => {
    const payment = begin("ByProcedure");
    expect(paymentBody(payment).Procedures?.[0]).not.toHaveProperty("ClaimPaymentTracking");
    expect(paymentBody(changeLine(payment, "1", { tracking: 7 })).Procedures?.[0]?.ClaimPaymentTracking).toBe(7);
  });
});

test("the check behind it: this claim or all that waits, and finished when its amount fits", () => {
  expect(batchBody(14, { isThisClaimOnly: true })).toEqual({
    FinalizeClaimNum: 14,
    ThisClaimOnly: true,
    Source: "EditClaim",
  });
  const stored = { CheckAmt: 127.4, CheckNum: "", IsPartial: true, CheckDate: today, Note: "" };
  expect(checkBody(stored, { CheckAmt: 127.4, CheckNum: "88213", Note: "" }, 127.4)).toEqual({
    CheckNum: "88213",
    IsPartial: false,
  });
  expect(checkBody(stored, { CheckAmt: 100 }, 127.4)).toEqual({ CheckAmt: 100 });
});

test("the check: what has to be there first, and what the practice wants filled in", () => {
  const check = { CheckDate: "2026-12-30", CarrierName: "Sample Insurance", PayType: 6 };
  const fault = (more: object, prefs = {}) => checkFault({ ...check, ...more }, listsOf({ prefs }), "2027-01-01");
  expect(fault({})).toBeUndefined();
  expect(fault({ CheckDate: null })).toBe("Please enter a date.");
  expect(fault({ CheckDate: "2027-01-02" })).toBe("Payment date cannot be in the future.");
  expect(fault({ CheckDate: "2027-01-02" }, { FutureTransDatesAllowed: "1" })).toBe(
    "Insurance Payment Date must not be a future date.",
  );
  expect(fault({ CheckDate: "2027-01-02" }, { AllowFutureInsPayments: "1" })).toBeUndefined();
  expect(fault({ CarrierName: " " })).toBe("Please enter a carrier.");
  expect(fault({ PayType: null })).toBe("Payment type is required.");

  const RequiredFields = [
    { FieldType: "InsPayEdit", FieldName: "CheckNumber" },
    { FieldType: "InsPayEdit", FieldName: "BatchNumber" },
    { FieldType: "PatientInfo", FieldName: "PaymentType" },
  ] as never;
  expect(missingFields({ RequiredFields }, { CheckNumber: "", PaymentType: null })).toEqual(["CheckNumber"]);
  expect(missingFields({ RequiredFields }, { CheckNumber: "1", BatchNumber: "" })).toEqual(["BatchNumber"]);
});

test("a deposit is made with the check where the practice has them so, but not for a type that goes on none", () => {
  const Defs = [
    { DefNum: 6, Category: "InsurancePaymentType", ItemName: "Check", ItemValue: "" },
    { DefNum: 8, Category: "InsurancePaymentType", ItemName: "Virtual", ItemValue: "N" },
  ] as never;
  const lists = listsOf({ Defs, prefs: { ShowAutoDeposit: "1" } });
  expect([makesDeposit(6, lists), makesDeposit(8, lists), makesDeposit(6, listsOf({ Defs }))]).toEqual([
    true,
    false,
    false,
  ]);
});
