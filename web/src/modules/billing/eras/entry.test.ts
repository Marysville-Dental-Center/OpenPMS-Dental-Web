// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import * as entry from "./entry";
import { eraClaim, preview, previewRow } from "./invented";

const claim = eraClaim(1);
const open = (shown = preview(), all = [claim]) => {
  const window = entry.windowOf(shown, all, all[0] ?? claim);
  return { rows: entry.rowsOf(shown), window };
};
const type = (rows: entry.Row[], at: number, more: Partial<entry.Row>): entry.Row[] =>
  rows.map((row, index) => (index === at ? { ...row, ...more } : row));
const today = "2026-12-31";
const which = { ClpSegmentIndex: 1, ClaimNum: 501 };

test("as proposed, the sums are the payer's", () => {
  const { rows, window } = open();
  expect(entry.totalsOf(rows, window)).toEqual({ fee: 9500, deduct: 0, allowed: 7600, insPay: 7600, writeOff: 1900 });
  expect(entry.unequalOf(rows, window)).toEqual([]);
  expect(entry.unequalOf(type(rows, 0, { insPay: "40" }), window)).toEqual(["insPay"]);
  expect(entry.notice(rows, window)).toEqual([]);
});

test("a further payment has no fee", () => {
  const rows = preview().Rows.map((row) => ({ ...row, Status: "Supplemental" as const, FeeBilled: 0 }));
  const further = open(preview({ IsSupplemental: true, Rows: rows }));
  expect(entry.unequalOf(further.rows, further.window)).toEqual([]);
});

test("an amount that can't be read is empty, and its sum too until it is typed", () => {
  const unread = previewRow(1, { InsPayAmt: 0, UnknownAmounts: ["InsPayAmt"] });
  const { rows, window } = open(preview({ Rows: [unread] }));
  expect(rows[0]?.insPay).toBe("");
  expect(entry.totalsOf(rows, window).insPay).toBeNull();
  expect(entry.totalsOf(type(rows, 0, { insPay: "0" }), window).insPay).toBe(0);
});

test("of a claim that the payer split only the new payments count", () => {
  const parts = [
    eraClaim(1, { SplitWith: [2], Fee: 60, Paid: 48, Allowed: 48 }),
    eraClaim(2, { MatchKind: "Detached" }),
  ];
  const other = previewRow(2, { IsNew: false, Status: "NotReceived", InsPayAmt: 0 });
  const { rows, window } = open(preview({ Rows: [other, previewRow(1)] }), parts);
  expect(entry.unequalOf(rows, window)).toEqual([]);
  expect(rows.map((row) => entry.isMarked(row, window))).toEqual([false, true]);
  expect(entry.startOf(rows, window)).toEqual({ row: 1, column: "insPay" });
});

test("what has no row is said, with what is still to enter", () => {
  const line = { ClpSegmentIndex: 1, SegmentIndex: 9, CodeBilled: "EX002", Fee: 40, Paid: 20, UnknownAmounts: [] };
  const shown = preview({
    Rows: [previewRow(1), previewRow(0, { RowKey: "total", ProcNum: 0, InsPayAmt: 8, Stored: null })],
    WithoutRow: [{ ...line, Reason: "Received" }],
  });
  const { rows, window } = open(shown);
  expect(entry.notice(rows, window)).toEqual([
    "Not in a procedure's row: EX002, fee 40.00, paid 20.00. Reason: its procedure is received already.",
    "The ERA paid 76.00 on the claim. Entered below from this ERA: 56.00, of it 8.00 in the Total Payment row. 20.00 of this ERA is not entered yet: check where it belongs.",
  ]);
  expect(entry.notice(type(rows, 0, { insPay: "70" }), window)[1]).toContain(
    "The rows have 2.00 more than the ERA paid.",
  );
  const many = open({
    ...shown,
    WithoutRow: Array.from({ length: 5 }, () => ({ ...line, Reason: "NoProcedure" as const })),
  });
  expect(entry.notice(many.rows, many.window)[3]).toMatch(/^And 2 more/);
});

test("a payment that was there before counts with what is added", () => {
  const before = previewRow(1, {
    Stored: { DedApplied: 0, AllowedOverride: null, InsPayAmt: 30, InsPayEst: 0, WriteOff: 0 },
  });
  const line = { ClpSegmentIndex: 1, SegmentIndex: 9, CodeBilled: "EX002", Fee: 40, Paid: 20, UnknownAmounts: [] };
  const { rows, window } = open(preview({ Rows: [before], WithoutRow: [{ ...line, Reason: "Unclear" }] }));
  expect(entry.notice(rows, window)[1]).toContain("Entered below from this ERA: 18.00.");
});

test("what can't be saved is named with its column", () => {
  const { rows, window } = open();
  expect(entry.faultOf(rows, window, 255)).toBeNull();
  expect(entry.faultOf(type(rows, 1, { deduct: "x" }), window, 255)).toEqual({
    key: "2",
    column: "deduct",
    text: "Deductible not valid: x",
  });
  expect(entry.faultOf(type(rows, 0, { writeOff: "-5" }), window, 255)?.text).toBe("Writeoff cannot be negative: -5");
  const back = open(preview(), [eraClaim(1, { IsReversal: true })]);
  expect(entry.faultOf(type(back.rows, 0, { writeOff: "-5" }), back.window, 255)).toBeNull();
  expect(entry.faultOf(type(rows, 0, { remarks: "long" }), window, 3)?.column).toBe("remarks");
});

test("the whole deductible goes on the chosen row, and the payments follow", () => {
  const { rows } = open();
  const typed = type(type(rows, 0, { deduct: "10" }), 1, { deduct: "5" });
  const moved = entry.withDeductibleOn(typed, "2");
  expect("rows" in moved && moved.rows.map(({ deduct, insPay }) => [deduct, insPay])).toEqual([
    ["0.00", "58.00"],
    ["15.00", "18.00"],
  ]);
  expect(entry.withDeductibleOn(rows, "2")).toHaveProperty("refused");
  expect(entry.withDeductibleOn(typed, null)).toHaveProperty("refused");
});

test("the write-off is what the payer leaves open, and none on a total payment", () => {
  const { rows } = open(
    preview({ Rows: [previewRow(1), previewRow(0, { ProcNum: 0, RowKey: "total", WriteOff: 0 })] }),
  );
  const written = entry.withUnpaidWrittenOff(type(rows, 0, { insPay: "40", deduct: "5" }));
  expect(written.map(({ writeOff }) => writeOff)).toEqual(["15.00", "0.00"]);
});

test("write-offs that are left out are none, and come back with the box", () => {
  const shown = preview({ CanLeaveOutWriteOffs: true, IncludeWriteOffs: false });
  const { rows } = open(shown);
  expect(rows.map(({ writeOff }) => writeOff)).toEqual(["0.00", "0.00"]);
  expect(entry.withWriteOffs(rows, true).map(({ writeOff }) => writeOff)).toEqual(["12.00", "7.00"]);
  expect(entry.writeOffsOff(shown, false)).toMatch(/Include Writeoffs/);
  expect(entry.writeOffsOff(preview({ Rows: [previewRow(1, { MayEditWriteOff: false })] }), true)).toMatch(
    /Not authorized/,
  );
});

test("only procedures without a payment can go on another claim, and one stays", () => {
  const { rows } = open();
  expect(entry.splitOff(rows)).toMatch(/at least one/);
  expect(entry.splitOff(type(rows, 0, { split: true }))).toMatch(/zero insurance payment/);
  const empty = type(rows, 0, { split: true, insPay: "0" });
  expect(entry.splitOff(empty)).toBeNull();
  expect(entry.splitOff(type(empty, 1, { split: true, insPay: "0" }))).toMatch(/must remain/);
  expect(entry.afterSplit(type(empty, 1, { insPay: "20" })).map(({ insPay }) => insPay)).toEqual(["20"]);
});

test("what is marked for the split and was not split off isn't saved", () => {
  const { rows } = open();
  expect(entry.stillMarked(rows)).toBeNull();
  expect(entry.stillMarked(type(rows, 1, { insPay: "0", split: true }))).toMatch(
    /marked in the Split column, and it was not split off/,
  );
});

test("not split after all: what was set to 0 for it stands there again", () => {
  const { rows } = open();
  const pays = (some: readonly entry.Row[]) => some.map(({ insPay, writeOff, split }) => [insPay, writeOff, split]);
  const asProposed = pays(rows);
  // Set to 0 while splitting, marked or not; and the write-off with it.
  const typed = type(type(rows, 0, { insPay: "0", writeOff: "0", split: true }), 1, { insPay: "0.00" });
  expect(pays(entry.notSplit(typed, rows, rows))).toEqual(asProposed);
  // Set to 0 before the splitting began: for a marked one the payer's amount.
  const early = type(rows, 0, { insPay: "0" });
  expect(pays(entry.notSplit(type(early, 0, { split: true }), early, rows))).toEqual(asProposed);
  expect(pays(entry.notSplit(early, early, rows))).toEqual(pays(early));
  // What was typed otherwise stays.
  const other = type(rows, 1, { insPay: "20" });
  expect(pays(entry.notSplit(type(other, 0, { insPay: "0", split: true }), other, rows))).toEqual([
    asProposed[0],
    ["20", "7.00", false],
  ]);
});

test("the save names each row and has what was typed", () => {
  const total = previewRow(0, {
    RowKey: "total",
    ProcNum: 0,
    InsPayAmt: 0,
    InsPayEst: 0,
    AllowedOverride: null,
    WriteOff: 0,
  });
  const { rows, window } = open(preview({ Rows: [total, previewRow(1)], InsPayPlanNum: 12 }));
  const body = entry.receiveBody(type(rows, 1, { insPay: "50.5", tracking: 4 }), window, which, true, {
    question: "Yes",
  });
  expect(body).toEqual({
    ClpSegmentIndex: 1,
    ClaimNum: 501,
    InsPayPlanNum: 12,
    IncludeWriteOffPercCoPay: true,
    Payment: {
      Mode: "ByProcedure",
      Answers: { question: "Yes" },
      Procedures: [
        {
          ClaimProcNum: 0,
          RowKey: "total",
          InsPayAmt: 0,
          DedApplied: 0,
          AllowedOverride: null,
          WriteOff: 0,
          Remarks: "",
        },
        {
          ClaimProcNum: 1,
          InsPayAmt: 50.5,
          DedApplied: 0,
          AllowedOverride: 48,
          WriteOff: 12,
          Remarks: "",
          ClaimPaymentTracking: 4,
        },
      ],
    },
  });
});

test("a preauthorization saves its estimate, and leaves what is paid", () => {
  const { rows, window } = open(preview({ Rows: [previewRow(1, { Status: "Preauth", InsPayAmt: 0, InsPayEst: 48 })] }));
  expect(rows[0]?.insPay).toBe("48.00");
  const [saved] = entry.receiveBody(type(rows, 0, { insPay: "45" }), window, which, true).Payment.Procedures ?? [];
  expect(saved).toMatchObject({ InsPayEst: 45, InsPayAmt: 0 });
  // The server gives the status by itself, and refuses a payment that names one.
  expect(saved).not.toHaveProperty("Status");
});

test("a split names the rows that go", () => {
  const { rows, window } = open();
  const body = entry.splitBody(type(rows, 0, { split: true, insPay: "0" }), window, which);
  expect(body.Split).toEqual([{ ClaimProcNum: 1 }]);
  expect(body.Payment?.Procedures).toHaveLength(2);
});

/** Made-up claims. The sums are what the Windows app's window has after the same changes in its Edit Claim Procedure. */
test("after Edit Claim Procedure the sums follow what is on the claim, and no override of the estimate", () => {
  const { rows, window } = open();
  const first = (...[changes, before]: [object, object]) => {
    const next = rows.map((row, at) => (at === 0 ? entry.edited(row, changes, before) : row));
    return { next, sums: entry.totalsOf(next, window), unequal: entry.unequalOf(next, window) };
  };
  const proposed = { fee: 9500, deduct: 0, allowed: 7600, insPay: 7600, writeOff: 1900 };
  // The estimate: deductible, what other insurance pays, the estimate itself, and the write-off's.
  const overrides = first(
    { DedEstOverride: 25, PaidOtherInsOverride: 10, InsEstTotalOverride: 30, WriteOffEstOverride: 5 },
    { DedEstOverride: -1, PaidOtherInsOverride: -1, InsEstTotalOverride: -1, WriteOffEstOverride: -1 },
  );
  expect(overrides.sums).toEqual(proposed);
  expect(overrides.unequal).toEqual([]);
  // The allowed amount is a column of its own; emptied, it counts as none.
  expect(first({ AllowedOverride: 40 }, { AllowedOverride: 48 }).sums).toEqual({ ...proposed, allowed: 6800 });
  expect(first({ AllowedOverride: -1 }, { AllowedOverride: 48 }).sums).toEqual({ ...proposed, allowed: 2800 });
  // What is on the claim.
  const onClaim = first(
    { DedApplied: 5, InsPayAmt: 43, WriteOff: 12.5, FeeBilled: 62 },
    { DedApplied: 0, InsPayAmt: 48, WriteOff: 12, FeeBilled: 60 },
  );
  expect(onClaim.sums).toEqual({ fee: 9700, deduct: 500, allowed: 7600, insPay: 7100, writeOff: 1950 });
  expect(onClaim.unequal).toEqual(["fee", "deduct", "insPay"]);
  // The estimated payment has no column where something is paid.
  const estimated = first({ InsPayEst: 30 }, { InsPayEst: 48 });
  expect(estimated.sums).toEqual(proposed);
  expect(entry.receiveBody(estimated.next, window, which, true).Payment.Procedures?.[0]).toMatchObject({
    InsPayAmt: 48,
    InsPayEst: 30,
  });
});

test("only what Edit Claim Procedure changed goes with the payment, and nothing that was changed back", () => {
  const { rows, window } = open();
  const [row] = rows as [entry.Row];
  const changed = entry.edited(
    row,
    { ProvNum: 24, CodeSent: "EX009", DateCP: "2026-12-30", WriteOffEstOverride: 5, ClaimPaymentTracking: 4 },
    { ProvNum: 23, CodeSent: "EX003", DateCP: "2026-12-16", WriteOffEstOverride: -1, ClaimPaymentTracking: null },
  );
  const sent = (one: entry.Row) => entry.receiveBody([one], window, which, true).Payment.Procedures?.[0];
  const plain = { ClaimProcNum: 1, InsPayAmt: 48, DedApplied: 0, AllowedOverride: 48, WriteOff: 12, Remarks: "" };
  expect(sent(changed)).toEqual({
    ...plain,
    ProvNum: 24,
    CodeSent: "EX009",
    DateCP: "2026-12-30",
    WriteOffEstOverride: 5,
    ClaimPaymentTracking: 4,
  });
  expect(entry.toEdit(changed, window, today)).toMatchObject({
    ProvNum: 24,
    CodeSent: "EX009",
    InsPayAmt: 48,
    AllowedOverride: 48,
  });
  const back = entry.edited(
    changed,
    { ProvNum: 23, CodeSent: "EX003", DateCP: "2026-12-16", WriteOffEstOverride: -1, ClaimPaymentTracking: null },
    { ProvNum: 24, CodeSent: "EX009", DateCP: "2026-12-30", WriteOffEstOverride: 5, ClaimPaymentTracking: 4 },
  );
  expect(sent(back)).toEqual(plain);
});

test("in a preauthorization the estimate is the column, and a total payment has the day of the payment", () => {
  const { rows, window } = open(
    preview({
      Rows: [
        previewRow(1, { Status: "Preauth", InsPayAmt: 0, InsPayEst: 48 }),
        previewRow(0, { RowKey: "total", ProcNum: 0, Date: "2026-12-31" }),
      ],
    }),
  );
  const [pre, total] = rows as [entry.Row, entry.Row];
  expect(entry.toEdit(pre, window, today)).toMatchObject({ InsPayEst: 48, InsPayAmt: 0 });
  expect(entry.edited(pre, { InsPayEst: 40 }, { InsPayEst: 48 })).toMatchObject({ insPay: "40.00", other: 0 });
  const moved = entry.edited(total, { DateCP: "2026-12-29" }, { DateCP: "2026-12-31" });
  expect(entry.dayOf(moved)).toBe("2026-12-29");
  expect(entry.without([pre, moved], "total")).toEqual([pre]);
});

test("an amount that can't be read stays empty after Edit Claim Procedure until somebody types one", () => {
  const { rows } = open(preview({ Rows: [previewRow(1, { InsPayAmt: 0, UnknownAmounts: ["InsPayAmt"] })] }));
  const [row] = rows as [entry.Row];
  expect(entry.edited(row, { ProvNum: 24 }, { ProvNum: 23 }).insPay).toBe("");
  const typed = entry.edited(row, { InsPayAmt: 31 }, { InsPayAmt: 0 });
  expect(typed.insPay).toBe("31.00");
  // 0 is an amount as well.
  expect(entry.edited(typed, { InsPayAmt: 0 }, { InsPayAmt: 31 }).insPay).toBe("0.00");
  expect(entry.edited(row, { InsPayAmt: 0 }, { InsPayAmt: 0 }).insPay).toBe("0.00");
  expect(entry.edited(row, { AllowedOverride: -1 }, { AllowedOverride: 48 }).allowed).toBe("");
});

test("Edit Claim Procedure opens with today, and with the payment plan that the payment takes", () => {
  const own = { DateCP: today, DateEntry: today };
  const { rows, window } = open(
    preview({
      InsPayPlanNum: 5,
      Rows: [previewRow(1, { IsNew: false }), previewRow(0, { RowKey: "total", ProcNum: 0 })],
    }),
  );
  const [stored, total] = rows as [entry.Row, entry.Row];
  expect(entry.toEdit(stored, window, today)).toMatchObject({ ...own, PayPlanNum: 5 });
  expect(entry.toEdit(total, window, today)).toMatchObject({ ...own, PayPlanNum: 5 });
  const other = entry.edited(stored, { DateCP: "2026-12-30" }, { DateCP: today });
  expect(entry.toEdit(other, window, today)).toMatchObject({ DateCP: "2026-12-30", DateEntry: today });
  expect(entry.toEdit(stored, open().window, today).PayPlanNum).toBe(0);
  // A further payment stays on the plan of the one that it follows.
  const further = entry.toEdit({ ...stored, of: { ...stored.of, Status: "Supplemental" } }, window, today);
  expect(further).toMatchObject(own);
  expect(further).not.toHaveProperty("PayPlanNum");
});

test("of a claim that the payer split, a procedure beside the payment keeps its own day and plan", () => {
  const parts = [eraClaim(1, { SplitWith: [2] }), eraClaim(2, { MatchKind: "Detached" })];
  const { rows, window } = open(
    preview({ InsPayPlanNum: 5, Rows: [previewRow(1), previewRow(2, { IsNew: false })] }),
    parts,
  );
  const [paid, beside] = rows.map((row) => entry.toEdit(row, window, today));
  expect(paid).toMatchObject({ DateCP: today, PayPlanNum: 5 });
  for (const name of ["DateCP", "DateEntry", "PayPlanNum"]) expect(beside).not.toHaveProperty(name);
});
