// SPDX-License-Identifier: AGPL-3.0-or-later
// The rules of the lists, by the cases of docs/pages/account.md, part 8.

import { describe, expect, test } from "vitest";
import type { Permission } from "../../app/rights";
import { shortDate } from "../../ui/dates";
import {
  autoOrthoActions,
  buttonsOf,
  entryActions,
  inOneMenu,
  orthoCaseActions,
  pageActions,
  stateOf,
} from "./actions";
import { balances, estimatesTable, leftOfPrimary, remaining, unearnedTable } from "./balance-rows";
import { type CommRow, commColumns, commShown, noteShown, timeShown } from "./comm-log";
import { claimState, description, type Entry, type Told } from "./entry-words";
import { filterOfEntry, filters, isIn } from "./filters";
import { hiddenSplits } from "./hidden-splits";
import {
  amountsShown,
  codeShown,
  filtered,
  forwardKey,
  hasOthers,
  ledgerColumns,
  ledgerRows,
  meaningOf,
} from "./ledger-rows";
import { Linked } from "./linked";
import { members, superFamily } from "./members";
import { autoOrthoRows, orthoCasesShown, orthoShown, timeBetween } from "./ortho";
import { patientInformation } from "./patient-information";
import { type PayPlan, payPlanColumns, payPlansShown } from "./pay-plans";
import { inTurn, repeatTitle } from "./repeat-charges";
import { areaShown, rangeShown, toothShown } from "./teeth";
import { accountOf, claim, day, entry, everyKind, listsOf, payment, person, procedure } from "./testing";
import { viewOf } from "./view";
import { fitted } from "./widths";
import { peopleOf } from "./words";

const lists = listsOf();
const answer = accountOf();
const people = peopleOf(answer);
const told = (more: Partial<Told> = {}): Told => ({ lists, people, hasBreakdown: false, ProcNums: new Set(), ...more });
const words = (one: Entry, more?: Partial<Told>) => description(one, told(more)).split("\n");
const nothingOlder = { forward: null, hasOlder: false };
const keys = (entries: readonly Entry[]) => ledgerRows(entries, nothingOlder).map(({ key }) => key);

describe("the ledger", () => {
  const ofOneDay = [
    procedure(1, { ToothNum: "3" }, { Balance: 100 }),
    entry("Adjustment", { Credit: 10, Balance: 90, ProcNums: [1], Adjustment: { AdjNum: 2, AdjType: 31, PatPaid: 5 } }),
    payment(3, { CheckNum: "77" }, { Balance: 50 }),
    claim(4, {}, { Balance: 50 }),
    entry("Statement", { Balance: 50, Statement: { StatementNum: 5, Mode_: "Mail", IsSent: true } }),
  ];

  test("keeps the API's order; claims and statements have no balance; one line closes the day", () => {
    const rows = ledgerRows(ofOneDay, nothingOlder);
    const balance = ledgerColumns(told()).find(({ id }) => id === "Balance");
    expect(rows.map((row) => balance?.text(row))).toEqual(["100.00", "90.00", "50.00", "", ""]);
    expect(rows.map(({ isLast }) => isLast)).toEqual([false, false, false, false, true]);
  });

  test("shows what was paid on a procedure, and on an adjustment only without one", () => {
    const Breakdown = { PatPaid: 40, Adjustments: -10, InsPaid: 0, WriteOff: 0, InsEst: 0, PatPortion: 50 };
    const paid = procedure(1, { Breakdown: { ...Breakdown, IsCapitation: false } });
    expect(words(paid, { hasBreakdown: true })).toEqual([
      "Made-up filling",
      "Pat Paid: $40.00, Adj: -$10.00, Pat Port: $50.00",
    ]);
    expect(words(paid)).toEqual(["Made-up filling"]);
    expect(words(ofOneDay[1] as Entry, { hasBreakdown: true })).toEqual(["Made-up Discount"]);
    const alone = entry("Adjustment", { Charge: 20, Adjustment: { AdjNum: 2, AdjType: 31, PatPaid: 5 } });
    expect(words(alone, { hasBreakdown: true })).toEqual(["Made-up Discount", "Pat Paid: $5.00"]);
    expect(amountsShown(alone)).toEqual({ charge: "20.00", credit: "" });
    const ofCapitation = procedure(1, { Breakdown: { ...Breakdown, IsCapitation: true } });
    expect(words(ofCapitation, { hasBreakdown: true })[1]).not.toContain("Pat Port");
  });

  test("says what else is known of a procedure", () => {
    const one = procedure(1, {
      Surf: "UL",
      CodeNum: 2,
      IsMedical: true,
      ToothRange: "2,3,4,5,9",
      NoBillIns: true,
      IsUnsent: true,
    });
    expect(words(one)).toEqual(["UL- Gum care (medical) #2-5,9 (No Bill Ins) (unsent)"]);
    expect(words(procedure(1, { IsInProcess: true, IsUnsent: true }))).toEqual(["Made-up filling (In Process)"]);
    const lab = procedure(7, { ProcNumLab: 1 });
    expect(words(lab, { ProcNums: new Set([1]) })).toEqual(["^ ^ Made-up filling"]);
    expect(words(lab)).toEqual(["Made-up filling"]);
  });

  test("says who paid, and whether the row is only a part", () => {
    const ofBen = payment(1, { PayAmt: 100 }, { PatNum: 2, Credit: 60 });
    expect(words(ofBen)).toEqual(["Check $100.00 (Paid by Anna) (split)"]);
    const elsewhere = payment(1, { PayAmt: 100, IsToOtherFamily: true, PayPlanNum: 9 }, { Credit: 0 });
    expect(words(elsewhere)).toEqual(["Check $100.00 (split to another family)"]);
    expect(amountsShown(elsewhere).credit).toBe("0.00");
    expect(words(payment(1, { PayAmt: 55.1 + 142.2 }, { Credit: 197.3 }))).toEqual(["Check $197.30"]);
    expect(words(payment(1, { PayPlanNum: 9, CheckNum: "77", UnearnedType: 41, PayNote: "Thanks" }))).toEqual([
      "Check #77 $40.00 - Prepayment",
      "Thanks (Attached to payment plan)",
    ]);
  });

  test("a transfer has only its note", () => {
    const transfer = payment(1, { PayAmt: 0, PayType: 0, PayNote: "moved" }, { Credit: 0 });
    expect(codeShown(transfer, lists)).toBe("Txfr");
    expect(words(transfer)).toEqual(["moved"]);
  });

  test("says what a claim will bring", () => {
    expect(words(claim(1, { PatPortion: 20 }))).toEqual([
      "Pri Claim $100.00 Example Dental",
      "Sent",
      "Estimated Payment Pending: $80.00",
      "Est. Patient Portion: $20.00",
    ]);
    const whole = listsOf({ prefs: { BalancesDontSubtractIns: "1" } });
    expect(words(claim(1), { lists: whole })).toEqual(["Pri Claim $100.00 Example Dental", "Sent"]);
    expect(words(claim(1, { InsPayAmt: 30 })).slice(2, 4)).toEqual([
      "Remaining Est. Payment Pending: $50.00",
      "Payment: $30.00",
    ]);
    expect(words(claim(1, { ClaimStatus: "R" }))).toEqual([
      "Pri Claim $100.00 Example Dental",
      "Received (no date)",
      "NO PAYMENT",
    ]);
    expect(words(claim(1, { ClaimType: "Cap", ClaimStatus: "R" }))).toEqual([
      "Cap Claim $100.00 Example Dental",
      "Received (no date)",
    ]);
  });

  test("says how far a claim is", () => {
    const state = (ClaimStatus: string, State?: string, more = {}) =>
      claimState({
        ...(claim(1).Claim as NonNullable<Entry["Claim"]>),
        ClaimStatus,
        ...(State && { Delivery: { DeliveryNum: 1, State, ...more } }),
      });
    expect(["U", "H", "W", "S", "I"].map((letter) => state(letter))).toEqual([
      "Unsent",
      "Hold Until Prior Received",
      "Waiting to Send",
      "Sent",
      "Hold for In Process",
    ]);
    expect(state("S", "Confirmed", { ConfirmationNumber: "A1" })).toBe("Delivered (payer's claim number A1)");
    expect(state("S", "Confirmed")).toBe("Delivered");
    expect(state("S", "Failed", { IsLookedFor: true })).toBe("May be with the payer: don't send it again");
    expect(state("S", "Failed", { IsRetried: true })).toBe("Failed: tried again automatically");
    expect(state("S", "Failed", { MayBeWithPayer: true })).toBe("Failed: check with the payer before resending");
    expect(state("S", "Failed")).toBe("Failed");
    expect(state("S", "Accepted")).toBe("Sent");
    expect(state("W", "Failed", { IsRetried: true })).toBe("Waiting to Send");
    expect(state("W", "Failed", { IsLookedFor: true })).toBe("Waiting to Send (may be with the payer: don't send it)");
    expect(state("W", "Failed", { MayBeWithPayer: true })).toBe("Waiting to Send (check with the payer first)");
    expect(state("W", "Failed")).toBe("Waiting to Send (last try failed)");
    expect(state("R", "Failed")).toBe("Received (no date)");
  });

  test("says what insurance paid, and what was too much", () => {
    const paid = (InsPayment: object) =>
      entry("InsPayment", { Credit: 30, InsPayment: { ClaimNum: 1, ...InsPayment } });
    const discount = listsOf({ prefs: { InsWriteoffDescript: "Discount" } });
    expect(
      words(paid({ ProcDate: day, InsPayAmt: 30, WriteOff: 5, IsNotFinalized: true }), { lists: discount }),
    ).toEqual([
      `Insurance Payment for Claim ${shortDate("2027-03-09")}`,
      "Payment: $30.00",
      "Discount: $5.00",
      "PAYMENT NEEDS TO BE FINALIZED",
    ]);
    expect(words(paid({ Overpaid: -12.5 }))).toEqual(["Insurance Overpayment: -12.50"]);
    expect(words(paid({ Overpaid: 1012.5 }))).toEqual(["Insurance Underpayment: 1012.50"]);
  });

  test("a payment plan's row names the plan's patient", () => {
    const ofBen = entry("PayPlanCredit", { Credit: 50, PayPlan: { PayPlanNum: 1, PayPlanChargeNum: 2, PatNum: 2 } });
    const patient = ledgerColumns(told()).find(({ id }) => id === "Patient");
    const [row] = ledgerRows([ofBen], nothingOlder);
    expect(row && patient?.text(row)).toBe("Ben");
  });

  test("begins with the balance from before, once nothing older is to come", () => {
    const first = (entries: readonly Entry[], forward: number | null, hasOlder = false) =>
      ledgerRows(entries, { forward, hasOlder })[0]?.key;
    expect(first(ofOneDay, 12)).toBe(forwardKey);
    expect(first(ofOneDay, 0)).toBe(forwardKey);
    expect(first(ofOneDay, 12, true)).toBe("Procedure 1");
    expect(first([], 12)).toBe(forwardKey);
    expect(first([], 0)).toBeUndefined();
    expect(first(ofOneDay, null)).toBe("Procedure 1");
  });

  test("has its columns from the practice, and those of clinics only with clinics", () => {
    const DisplayFields = ["Date", "Clinic", "Signed"].map((InternalName, ItemOrder) => ({
      InternalName,
      ItemOrder,
      Category: "AccountModule" as const,
      Description: InternalName === "Date" ? "When" : "",
      ColumnWidth: 50,
    }));
    const heads = (prefs: Record<string, string>) =>
      ledgerColumns(told({ lists: listsOf({ prefs, DisplayFields }) })).map(({ head }) => head);
    expect(heads({})).toEqual(["When", "Signed"]);
    expect(heads({ EasyNoClinics: "0" })).toEqual(["When", "Clinic", "Signed"]);
    expect(ledgerColumns(told()).map(({ head }) => head)).toEqual([
      "Date",
      "Patient",
      "Prov",
      "Code",
      "Tth",
      "Description",
      "Charges",
      "Credits",
      "Balance",
    ]);
  });

  test("each color has a meaning", () => {
    expect(everyKind.map((one) => meaningOf(one, lists))).toEqual([
      "procedure",
      "adjustment",
      "payment",
      "claim",
      "insPayment",
      "payPlan",
      "payPlan",
      "payPlan",
      "statement",
    ]);
    expect(meaningOf(claim(1, { ClaimStatus: "R" }), lists)).toBe("receivedClaim");
    expect(meaningOf(procedure(1, { CodeNum: 3 }), lists)).toBe("brokenAppointment");
    expect(meaningOf(procedure(1, { CodeNum: 4 }), lists)).toBe("canceledAppointment");
    expect(
      (
        ["procedure", "adjustment", "payment", "claim", "statement", "payPlan", "insPayment", "receivedClaim"] as const
      ).map((meaning) => lists.colorFor(meaning)),
    ).toEqual([100, 101, 103, 104, 105, 106, 107, 108]);
    expect(lists.colorFor("brokenAppointment")).toBe(109);
  });
});

describe("filters", () => {
  const rows = ledgerRows(everyKind, nothingOlder);

  test("every kind of entry has one place beside All, and nothing is missing there", () => {
    const places = Object.fromEntries(everyKind.map(({ Type }) => [Type, filterOfEntry(Type)]));
    expect(places).toEqual({
      Procedure: "Charges",
      Adjustment: "Charges",
      Payment: "Payments",
      Claim: "Claims",
      InsPayment: "Payments",
      PayPlan: "Charges",
      PayPlanCharge: "Charges",
      PayPlanCredit: "Charges",
      Statement: "Statements",
    });
    expect(filtered(rows, "All")).toEqual(rows);
    for (const { Type } of everyKind) expect(filters.filter((one) => isIn(one, Type))).toHaveLength(2);
    const ofAll = filters.filter((one) => one !== "All").flatMap((one) => filtered(rows, one));
    expect(new Set(ofAll.map(({ key }) => key))).toEqual(new Set(rows.map(({ key }) => key)));
  });

  test("the balance from before stands above all entries only", () => {
    const withBefore = ledgerRows(everyKind, { forward: 5, hasOlder: false });
    expect(filters.filter((one) => filtered(withBefore, one)[0]?.key === forwardKey)).toEqual(["All"]);
  });

  test("a day ends where the next one begins, among what shows", () => {
    expect(filtered(rows, "Claims").map(({ isLast }) => isLast)).toEqual([true]);
  });
});

describe("the columns", () => {
  test("a narrow one of the practice gets room for a day, a code and an amount; a wide one stays", () => {
    const fields = [
      { InternalName: "Date", ColumnWidth: 70 },
      { InternalName: "Code", ColumnWidth: 150 },
      { InternalName: "Description", ColumnWidth: 500 },
    ].map((row, ItemOrder) => ({
      ...row,
      ItemOrder,
      Description: "",
      DescriptionOverride: "",
      Category: "AccountModule" as const,
    }));
    const columns = ledgerColumns(told({ lists: listsOf({ DisplayFields: fields }) }));
    expect(columns.map(({ width }) => width)).toEqual([84, 150, 90]);
  });

  test("whose entry it is shows only where there is somebody else's", () => {
    const rows = (...entries: Entry[]) => ledgerRows(entries, nothingOlder);
    expect(hasOthers(rows(procedure(1, {}, { PatNum: 912 })), 912)).toBe(false);
    expect(hasOthers(rows(procedure(1, {}, { PatNum: 913 })), 912)).toBe(true);
    const plan = entry("PayPlanCharge", { PatNum: 912, PayPlan: { PayPlanNum: 1, PayPlanChargeNum: 2, PatNum: 913 } });
    expect(hasOthers(rows(plan), 912)).toBe(true);
  });
});

describe("ortho", () => {
  const both = listsOf({ prefs: { OrthoEnabled: "1", OrthoBandingCodes: "T1" } });
  const nothing = { DateFirstProc: null, MonthsTotal: 24, MonthsInTreatment: null, LastClaims: [], OrthoCases: [] };

  test("shows for those who have it, and for the others once somebody asks", () => {
    const of = (more: Parameters<typeof accountOf>[0], asks = false, by = both) =>
      orthoShown(accountOf({ Ortho: nothing, ...more }), by, asks);
    expect(of({})).toEqual({ hasAuto: false, hasCases: false, canAsk: true });
    expect(of({}, true)).toEqual({ hasAuto: true, hasCases: true, canAsk: false });
    expect(of({}, true, listsOf())).toEqual({ hasAuto: false, hasCases: false, canAsk: false });
    expect(of({ Ortho: { ...nothing, DateFirstProc: day } })).toMatchObject({
      hasAuto: true,
      hasCases: false,
      canAsk: true,
    });
    expect(of({ PatientNote: { OrthoMonthsTreatOverride: 20 } })).toMatchObject({ hasAuto: true });
    const OrthoCases = [{ OrthoCaseNum: 1, IsActive: true, IsTransfer: false, Procedures: [] }] as never;
    expect(of({ Ortho: { ...nothing, OrthoCases } })).toMatchObject({ hasAuto: false, hasCases: true });
  });
});

describe("selecting", () => {
  const of = (entries: readonly Entry[]) => new Linked(ledgerRows(entries, nothingOlder));
  const sorted = (found: Iterable<unknown>) => [...new Set(found)].sort();
  const linked = of([
    procedure(1),
    procedure(2),
    procedure(5, { ProcNumLab: 1 }),
    procedure(6, { ProcNumLab: 1 }),
    entry("Adjustment", { Credit: 10, ProcNums: [1], Adjustment: { AdjNum: 7, AdjType: 31 } }),
    payment(8, {}, { ProcNums: [2], AdjNums: [7] }),
    payment(8, {}, { Date: "2027-03-10" }),
    payment(9, {}, { ProcNums: [2] }),
    claim(10, {}, { ProcNums: [1, 2] }),
    entry("InsPayment", { Credit: 30, ProcNums: [2], InsPayment: { ClaimNum: 10 } }),
    entry("PayPlanCredit", { Credit: 5, ProcNums: [2], PayPlan: { PayPlanNum: 11, PayPlanChargeNum: 12 } }),
  ]);
  const [paid, later, other] = [`Payment 8 ${day} 1  `, "Payment 8 2027-03-10 1  ", `Payment 9 ${day} 1  `];

  test("a claim and its payment bring each other and the procedures", () => {
    const all = ["Claim 10", `InsPayment 10 ${day}`, "Procedure 1", "Procedure 2"];
    expect(sorted(linked.of("Claim 10"))).toEqual(all);
    expect(sorted(linked.of(`InsPayment 10 ${day}`))).toEqual(all);
    expect(sorted(linked.claim(10))).toEqual(all);
  });
  test("a payment brings its other rows, its procedures and adjustments, and no other payment", () => {
    expect(sorted(linked.of(paid))).toEqual(sorted(["Adjustment 7", paid, later, "Procedure 2"]));
    expect(linked.of(paid)).not.toContain(other);
  });
  test("an adjustment, a plan's credit and a lab fee bring what they belong to", () => {
    expect(sorted(linked.of("Adjustment 7"))).toEqual(["Adjustment 7", "Procedure 1"]);
    expect(sorted(linked.of("PayPlanCredit 11 12"))).toEqual(["PayPlanCredit 11 12", "Procedure 2"]);
    expect([...linked.payPlans(new Set(["PayPlanCredit 11 12", "Procedure 2"]))]).toEqual([11]);
    expect(sorted(linked.of("Procedure 5"))).toEqual(["Procedure 1", "Procedure 5", "Procedure 6"]);
    expect(sorted(linked.of("Procedure 1"))).toEqual(["Procedure 1", "Procedure 5", "Procedure 6"]);
    expect(sorted(linked.of("Procedure 2"))).toEqual(["Procedure 2"]);
  });
  test("with Ctrl one takes a row away without the others", () => {
    const before = new Set(["Claim 10", "Procedure 1", "Procedure 2"]);
    expect(sorted(linked.select(before, new Set(["Claim 10", "Procedure 2"]), true))).toEqual([
      "Claim 10",
      "Procedure 2",
    ]);
    expect(sorted(linked.select(new Set(["Procedure 2"]), new Set(["Procedure 2", "Adjustment 7"]), true))).toEqual([
      "Adjustment 7",
      "Procedure 1",
      "Procedure 2",
    ]);
  });
  test("two rows of the same record have keys of their own", () => {
    expect(keys([payment(1), payment(1)])).toEqual([`Payment 1 ${day} 1  `, `Payment 1 ${day} 1   +1`]);
  });
});

describe("balances", () => {
  const shown = (prefs: Record<string, string>, more = {}) =>
    balances(accountOf(more), listsOf({ prefs })).map(({ name, text }) => `${name} ${text}`.trim());

  test("each has its name and says where it is from", () => {
    expect(shown({})).toEqual([
      "=Est Bal $1,164.30",
      "Total 1244.60",
      "-InsEst 80.30",
      "Pat Est Bal 1154.20",
      "Unearned 25.00",
      "0-30 1244.60",
      "31-60 0.00",
      "61-90 0.00",
      "over 90 0.00",
    ]);
    expect(balances(answer, lists).every(({ field }) => field.startsWith("Aging."))).toBe(true);
    expect(balances(answer, lists).find(({ isMain }) => isMain)?.field).toBe("Aging.EstBal");
  });
  test("where the practice doesn't subtract insurance, the balance itself is the large one", () => {
    const whole = listsOf({ prefs: { BalancesDontSubtractIns: "1" } });
    expect(shown({ BalancesDontSubtractIns: "1" }).slice(0, 3)).toEqual([
      "Balance $1,244.60",
      "Ins Pending 80.30",
      "After Ins 1164.30",
    ]);
    expect(balances(answer, whole).find(({ isMain }) => isMain)?.field).toBe("Aging.BalTotal");
  });
  test("the patient's own is blank for a family", () => {
    expect(shown({}, { IsFamily: true })[3]).toBe("Pat Est Bal");
  });

  test("unearned money by its types, without the hidden ones", () => {
    const Unearned = [
      { PatNum: 1, UnearnedType: 41, SplitAmt: 20.1 },
      { PatNum: 2, UnearnedType: 41, SplitAmt: 4.9 },
      { PatNum: 1, UnearnedType: 42, SplitAmt: 25 },
    ];
    expect(unearnedTable(accountOf({ Unearned }), lists)?.rows).toEqual([["Prepayment", "25.00"]]);
  });
  test("insurance estimates without rows of nothing, and their sum", () => {
    const one = {
      ClaimProcNum: 1,
      ClaimNum: 1,
      PatNum: 1,
      ProcNum: 1,
      CodeNum: 1,
      DateService: day,
      IsClaimSent: true,
    };
    const InsEstimates = [
      { ...one, InsPayEst: 80.1, WriteOff: 0.2 },
      { ...one, InsPayEst: 0, WriteOff: 0 },
    ];
    expect(estimatesTable(accountOf({ InsEstimates }), lists)?.rows).toEqual([
      [shortDate("2027-03-09"), "EX001", "$80.10", "$0.20"],
      ["Total", "", "$80.10", "$0.20"],
    ]);
  });
  test("what the first plan still pays, only where there is a limit", () => {
    const left = (Remaining: number | null, AnnualMax: number | null) => {
      const rest = { FamilyAnnualMax: null, FamilyDeductible: null, Deductible: null, DeductibleRemaining: null };
      const one = { PatPlanNum: 1, InsUsed: 450, PendingInsEst: 0, Remaining, AnnualMax, ...rest };
      return leftOfPrimary(accountOf({ BenefitsLeft: [one] }));
    };
    expect(left(1050, 1500)).toBe("1,050.00 of 1,500.00");
    expect(left(null, null)).toBeNull();
    expect(leftOfPrimary(accountOf())).toBeNull();
  });
  test("what a discount plan has left takes the place of insurance", () => {
    const plan = (AnnualMax: number) =>
      remaining(accountOf({ DiscountPlanSub: {}, DiscountPlan: { AnnualMax }, DiscountPlanUsed: 95 }));
    expect(remaining(answer).name).toBe("Ins Rem");
    expect(plan(1500).name).toBe("DPlan Rem");
    expect(plan(1500).tables[0]?.rows.map(([, value]) => value)).toEqual(["1500.00", "95.00", "1405.00"]);
    expect(plan(-1).tables[0]?.rows.map(([, value]) => value)).toEqual(["", "95.00", ""]);
  });
});

describe("the family", () => {
  test("leaves out who was merged and owes nothing, unless it is the one shown", () => {
    const names = (PatNum: number) => members(accountOf({ PatNum }), lists).map(({ name }) => name);
    expect(names(1)).toEqual(["Sample, Anna", "Sample, Ben", "Entire Family"]);
    expect(names(3)).toEqual(["Sample, Anna", "Sample, Ben", "Sample, Cara", "Entire Family"]);
    expect(members(answer, lists).map(({ balance }) => balance)).toEqual(["1234.50", "10.10", "1244.60"]);
  });

  test("super family: the head, then by name, inactive ones last; only members' names are cut", () => {
    const one = (PatNum: number, FName: string, more = {}) => ({
      PatNum,
      Guarantor: PatNum,
      LName: "Sample",
      FName,
      MiddleI: "",
      Preferred: "",
      PatStatus: "Patient" as const,
      HasSuperBilling: false,
      IsMerged: false,
      ...more,
    });
    const long = "Maximiliana-Theodora-Wilhelmina-Josephine";
    const rows = superFamily(
      accountOf({
        Family: { Guarantor: 5, SuperFamily: 4, Members: [] },
        SuperFamilyMembers: [
          one(5, "Carl"),
          one(6, long),
          one(7, "Abe", { PatStatus: "Inactive" }),
          one(4, "Zoe"),
          one(8, "Bea"),
          one(9, long, { Guarantor: 5 }),
          one(10, "Gone", { Guarantor: 5, IsMerged: true }),
        ],
      }),
    );
    expect(rows.map(({ name }) => name.replace("Sample, ", ""))).toEqual(["Zoe", "Bea", "Carl", long, "Abe"]);
    expect(rows[2]?.others).toEqual(["Sample, Maximiliana-Theodora-Wilhelmi..."]);
    expect(rows[2]?.others[0]).toHaveLength(40);
  });
});

describe("payment plans", () => {
  const plan = (PayPlanNum: number, more: Partial<PayPlan> = {}): PayPlan => ({
    Type: "Patient",
    PayPlanNum,
    PatNum: 1,
    Guarantor: 1,
    Date: day,
    IsClosed: false,
    Balance: 100,
    Due: 10,
    ...more,
  });
  const cell = (id: string, prefs: Record<string, string> = {}) =>
    payPlanColumns(listsOf({ prefs }), people, 1).find((column) => column.id === id);

  test("completed ones show when asked for, or when something is left", () => {
    const PayPlans = [plan(1, { IsClosed: true, Balance: 0 }), plan(2, { IsClosed: true, Balance: 5 })];
    const shown = (showsCompleted: boolean) =>
      payPlansShown(accountOf({ PayPlans }), showsCompleted).map(({ PayPlanNum }) => PayPlanNum);
    expect(shown(false)).toEqual([2]);
    expect(shown(true)).toEqual([1, 2]);
    expect(cell("Due")?.text(plan(2, { IsClosed: true }))).toBe("Closed");
  });
  test("those of others show only for the family", () => {
    const PayPlans = [plan(1, { PatNum: 2, Guarantor: 2 })];
    expect(payPlansShown(accountOf({ PayPlans }), false)).toEqual([]);
    expect(payPlansShown(accountOf({ PayPlans, IsFamily: true }), false)).toHaveLength(1);
  });
  test("an installment plan belongs to the guarantor", () => {
    const wrong: PayPlan = {
      Type: "Installment",
      InstallmentPlanNum: 3,
      PatNum: 2,
      Date: day,
      IsClosed: false,
      Due: 45,
    };
    expect(cell("Guarantor")?.text(wrong)).toBe("Invalid Guarantor");
    expect(cell("Guarantor")?.text({ ...wrong, PatNum: 1 })).toBe("");
    expect(cell("Balance")?.text(wrong)).toBe("");
    expect(cell("Due")?.text(wrong)).toBe("45.00");
  });
  test("what is due stands out only where plans don't age", () => {
    const due = (PayPlansVersion: string, more?: Partial<PayPlan>) =>
      cell("Due", { PayPlansVersion })?.look?.(plan(1, more))?.isBold;
    expect(["1", "2", "3", "4"].map((version) => due(version))).toEqual([true, undefined, true, true]);
    expect(due("1", { Type: "Insurance" })).toBeUndefined();
    expect(cell("Due", { PayPlanHideDueNow: "1" })?.head).toBe("Closed");
  });
});

test("repeating charges stand by the day they begin", () => {
  const rows = inTurn([
    { ProcCode: "EX001", DateStart: "2027-03-01" },
    { ProcCode: "EX002", DateStart: "2027-02-01" },
  ]);
  expect(rows.map(({ ProcCode }) => ProcCode)).toEqual(["EX002", "EX001"]);
  expect(repeatTitle(lists, 9)).toBe("Repeat Charges");
  expect(repeatTitle(listsOf({ prefs: { BillingUseBillingCycleDay: "1" } }), 0)).toBe("Repeat Charges - Billing Day 1");
});

describe("the Communications Log", () => {
  const log = (number: number, more: Partial<CommRow> = {}): CommRow => ({
    Type: "Commlog",
    Number: number,
    PatNum: 1,
    DateTime: `${day}T14:05:00-08:00`,
    CommType: 51,
    CommSource: "User",
    Note: "",
    ...more,
  });
  const inputs = { lists, people, PatNum: 1, isFamily: false };
  const reminder = log(1, { CommSource: "ApptReminder", Note: "See you soon\nReply C\nThank you" });

  test("an automated one shows its first line", () => {
    expect(noteShown(reminder, lists)).toBe("See you soon(...)");
    expect(noteShown({ ...reminder, Note: "x".repeat(50) }, lists)).toBe(`${"x".repeat(38)}(...)`);
    expect(noteShown(log(1, { Note: "a\nb" }), lists)).toBe("a\nb");
    // Old rows end their lines in all three ways.
    expect(noteShown(log(1, { Note: "a\rb\r\nc" }), lists)).toBe("a\nb\nc");
    expect(noteShown(log(1, { CommSource: "ApptReminder", CommType: 52, Note: "a\nb" }), lists)).toBe("a\nb");
    expect(noteShown(log(1, { Type: "Email", IsUnsent: true, Note: "Hello" }), lists)).toBe("(Unsent) Hello");
  });
  test("what shows", () => {
    const rows = [
      reminder,
      log(2, { PatNum: 2 }),
      log(3, { Type: "Questionnaire", PatNum: 2 }),
      log(4, { Type: "Email", HideIn: ["AccountCommLog"] }),
      log(5),
    ];
    const shown = (ofFamily: boolean, ofAutomation: boolean, isFamily = false) =>
      commShown(rows, { ...inputs, isFamily }, { ofFamily, ofAutomation }).map((row) => row.Number);
    expect(shown(false, false)).toEqual([3, 5]);
    expect(shown(true, true)).toEqual([1, 2, 3, 5]);
    expect(shown(false, false, true)).toEqual([2, 3, 5]);
  });
  test("names others, and the time unless it is midnight", () => {
    const name = commColumns(inputs).find(({ id }) => id === "Name");
    expect([log(1), log(2, { PatNum: 2 })].map((row) => name?.text(row))).toEqual(["", "Ben"]);
    expect([`${day}T14:05:00-08:00`, `${day}T00:30:00-08:00`, `${day}T00:00:00-08:00`, null].map(timeShown)).toEqual([
      "2:05p",
      "12:30a",
      "",
      "",
    ]);
  });
});

test("hidden splits add up in cents", () => {
  const one = { PayNum: 1, PatNum: 1, DatePay: day, UnearnedType: 42, ProvNum: null, ClinicNum: null };
  const rest = { ProcNum: null, CodeNum: null, PayPlanNum: null, PayType: null };
  const rows = [0.1, 0.2, -0.3].map((SplitAmt, SplitNum) => ({ SplitNum, SplitAmt, ...one, ...rest }));
  expect(hiddenSplits(rows).map(({ total }) => total)).toEqual([10, 30, 0]);
});

describe("ortho", () => {
  test("the time since the first procedure", () => {
    expect(timeBetween("2025-12-28", "2027-03-01")).toBe("1 year, 2 months, 1 day");
    expect(timeBetween("2027-03-01", "2027-03-01")).toBe("0 days");
    expect(timeBetween("2027-01-31", "2027-02-28")).toBe("1 month");
    expect(timeBetween("2025-03-01", "2027-03-01")).toBe("2 years");
  });
  test("says what is missing", () => {
    expect(autoOrthoRows(answer, lists, day).map(({ label, value }) => label || value)).toEqual([
      "Patient has no insurance.",
      "Pat Ortho Info",
      "No ortho procedures charted.",
    ]);
  });
  test("a plan paid in installments says when and how much", () => {
    const Insurance = [
      {
        PatNum: 1,
        Items: [
          {
            PatPlan: { PatPlanNum: 1, OrthoAutoFeeBilledOverride: -1 },
            InsSub: {},
            InsPlan: { OrthoType: "InitialPlusPeriodic", OrthoAutoProcFreq: "Monthly", OrthoAutoFeeBilled: 110 },
            Carrier: {},
          },
        ],
      },
    ] as never;
    expect(
      autoOrthoRows(accountOf({ Insurance }), lists, day)
        .slice(0, 6)
        .map(({ label, value }) => `${label} ${value}`),
    ).toEqual([
      "Primary Ins ",
      "ClaimType InitialPlusPeriodic",
      "Frequency Monthly",
      "FeeBilled 110.00",
      "LastClaim None Sent",
      "NextClaim Stopped",
    ]);
  });
  test("cases are one patient's", () => {
    const OrthoCases = [{ IsActive: true }, { IsActive: false }].map((one) => ({
      ...one,
      ProcNums: [],
      Procedures: [],
    }));
    const Ortho = { DateFirstProc: null, MonthsTotal: 24, MonthsInTreatment: null, LastClaims: [], OrthoCases };
    expect(orthoCasesShown(accountOf({ Ortho }), false)).toHaveLength(2);
    expect(orthoCasesShown(accountOf({ Ortho }), true)).toHaveLength(1);
    expect(orthoCasesShown(accountOf({ Ortho, IsFamily: true }), false)).toHaveLength(0);
  });
});

test("patient information is what the practice has chosen, and nothing without a choice", () => {
  expect(patientInformation(answer, lists)).toEqual([]);
  const chosen = listsOf({
    DisplayFields: ["Billing Type", "PatFields"].map((InternalName, ItemOrder) => ({
      InternalName,
      ItemOrder,
      Category: "AccountPatientInformation" as const,
      Description: "",
    })),
    Defs: [{ DefNum: 9, Category: "BillingTypes", ItemName: "Standard", ItemOrder: 0 }],
    PatFieldDefs: [
      { PatFieldDefNum: 1, FieldName: "Newsletter", FieldType: "Checkbox", ItemOrder: 0, IsHidden: false },
      { PatFieldDefNum: 2, FieldName: "Deposit", FieldType: "Currency", ItemOrder: 1, IsHidden: false },
      { PatFieldDefNum: 3, FieldName: "Elsewhere", FieldType: "Text", ItemOrder: 2, IsHidden: false },
    ],
    FieldDefLinks: [{ FieldDefNum: 3, FieldDefType: "Patient", FieldLocation: "Account" }],
  });
  const own = accountOf({
    Family: { Guarantor: 1, SuperFamily: null, Members: [person(1, "Anna", { BillingType: 9 })] },
    PatFields: [
      { FieldName: "Newsletter", FieldValue: "1" },
      { FieldName: "Deposit", FieldValue: "1012.5" },
    ],
  });
  expect(patientInformation(own, chosen).map(({ label, value }) => `${label}: ${value}`)).toEqual([
    "Billing Type: Standard",
    "Newsletter: X",
    "Deposit: $1,012.50",
  ]);
});

describe("teeth", () => {
  test("in the practice's numbers", () => {
    expect(["universal", "fdi", "palmer"].map((numbering) => toothShown("3", numbering as "fdi"))).toEqual([
      "3",
      "16",
      "UR6",
    ]);
    expect(toothShown("99", "fdi")).toBe("-");
  });
  test("ranges", () => {
    expect(rangeShown("5,2,3,4,9", "universal")).toBe("2-5,9");
    expect(rangeShown("15,16,17,18", "universal")).toBe("15,16,17,18");
    expect(rangeShown("upper left", "universal")).toBe("upper left");
  });
  test("surfaces and sextants", () => {
    const usual = { numbering: "universal", isCanada: false } as const;
    expect(areaShown({ Surf: "MOV", ToothNum: "19" }, "Surf", usual)).toBe("MOB5");
    expect(areaShown({ Surf: "V", ToothNum: "8" }, "Surf", usual)).toBe("F5");
    expect(areaShown({ Surf: "2" }, "Sextant", usual)).toBe("S2-");
    expect(areaShown({ Surf: "2" }, "Sextant", { ...usual, numbering: "fdi" })).toBe("S04-");
    expect(areaShown({ Surf: "U" }, "Mouth", usual)).toBe("");
  });
});

test("an address with a wrong date counts for neither", () => {
  const dates = (from: string, to: string) => {
    const view = viewOf({ from, to });
    return [view.from, view.to];
  };
  expect(dates("2027-01-01", "2027-01-31")).toEqual(["2027-01-01", "2027-01-31"]);
  expect(dates("2027-13-45", "2027-01-31")).toEqual([null, null]);
  expect(dates("2027-02-30", "2027-01-31")).toEqual([null, null]);
  expect(viewOf({ super: "1", claim: "x" })).toMatchObject({ isFamily: true, isSuper: true, ClaimNum: null });
});

describe("actions", () => {
  const without =
    (...gone: Permission[]) =>
    (permission: Permission) =>
      gone.includes(permission) ? { needs: permission } : {};
  const names = (entries: readonly Entry[], of = lists) =>
    entryActions(entries, of).map((one) => (one === "line" ? "line" : one.name));
  const attachments = [
    "Snip Attachment for DentalXChange",
    "Select Attachment for DentalXChange",
    "Paste Attachment(s) for DentalXChange",
    "View Sent Attachments for DentalXChange",
  ];
  const last = ["line", "Service Date View", "Service Date View Window"];
  const charge = (number: number, Note = "") =>
    entry("PayPlanCharge", { PayPlan: { PayPlanNum: 1, PayPlanChargeNum: number, Note } });

  test("a right click has the old entries in the old order", () => {
    expect(names([procedure(1)])).toEqual(["Add Adjustment", "Refund", ...attachments, ...last]);
    expect(names([charge(2)])).toEqual([
      "Add Adjustment",
      "Refund",
      "Edit Charge",
      "Delete Charge",
      ...attachments,
      ...last,
    ]);
    expect(names([charge(2), charge(3)])).toEqual([
      "Add Adjustment",
      "Refund",
      "Delete Charge",
      ...attachments,
      ...last,
    ]);
    expect(names([], listsOf({ prefs: { LanguageAndRegion: "en-CA" } }))).toEqual([
      "Add Adjustment",
      "Refund",
      ...last,
    ]);
  });

  test("each says why it can't be done: no permission, not with this, or not yet", () => {
    const state = (entries: readonly Entry[], name: string, missing = without()) => {
      const found = entryActions(entries, lists).find((one) => one !== "line" && one.name === name);
      return found && found !== "line" ? stateOf(found, missing) : undefined;
    };
    expect(state([procedure(1)], "Add Adjustment")?.kind).toBe("notYet");
    expect(state([payment(1)], "Add Adjustment")).toEqual({ kind: "notNow", why: "You can only select procedures." });
    expect(state([payment(1)], "Add Adjustment", without("ProcCompleteAddAdj"))).toEqual({
      kind: "missing",
      permission: "ProcCompleteAddAdj",
    });
    expect(state([payment(1), payment(1)], "Refund")?.kind).toBe("notYet");
    expect(state([payment(1), payment(2)], "Refund")?.kind).toBe("notNow");
    expect(state([claim(1)], "Snip Attachment for DentalXChange")?.kind).toBe("notYet");
    expect(state([claim(1)], "Snip Attachment for DentalXChange", without("ClaimView"))?.kind).toBe("missing");
    expect(state([claim(1), claim(2)], "Snip Attachment for DentalXChange")?.kind).toBe("notNow");
    expect(state([charge(1, "Down Payment")], "Edit Charge")?.kind).toBe("notNow");
    expect(stateOf({}, without())).toEqual({ kind: "can" });
  });

  const everything = listsOf({
    prefs: { ShowIncomeTransferManager: "1", SalesTaxProcCode: "T9" },
    Programs: [{ ProgramNum: 1, ProgName: "CareCredit", Enabled: true }],
    ToolButItems: [{ ToolButItemNum: 1, ProgramNum: 1, ToolBar: "AccountModule", ButtonText: "Made-Up Viewer" }],
  });
  const page = (isWholeFamily = false, of = everything) => pageActions(of, { isWholeFamily });
  const menu = (name: string) =>
    page()
      .find((one) => one.name === name)
      ?.menu?.map((one) => one.name);

  test("the page has the old buttons with their menus, in the old order and by their full old names", () => {
    expect(page().map(({ name }) => name)).toEqual([
      "Payment",
      "Adjustment",
      "New Claim",
      "Payment Plan",
      "Quick Procs",
      "Repeating Charge",
      "Statement",
      "Made-Up Viewer",
      "Credit Card Manage",
    ]);
    expect(menu("Payment")).toEqual(["Allocate Unearned", "Income Transfer", "Get CareCredit Self-Service Link"]);
    expect(menu("Adjustment")).toEqual(["Apply Sales Tax", "Add Multiple"]);
    expect(menu("New Claim")).toEqual(["Primary", "Secondary", "Medical", "Other"]);
    expect(menu("Payment Plan")).toEqual(["Payment Plan", "Insurance Payment Plan", "Installment Plan"]);
    expect(menu("Quick Procs")).toEqual([
      "Sales Tax",
      "No quick charge procedures defined. Go to Setup | Definitions to add.",
    ]);
    expect(menu("Statement")).toEqual([
      "Walkout",
      "Email",
      "Receipt",
      "Invoice",
      "Limited",
      "Limited (Custom)",
      "More Options",
      "Service Date View Window",
    ]);
    expect(page(false, listsOf({ prefs: { EasyHideRepeatCharges: "1" } })).map(({ name }) => name)).not.toContain(
      "Repeating Charge",
    );
  });

  test("each has a full name and a short one, and one is the main one", () => {
    const all = [
      ...page(),
      ...page().flatMap((one) => one.menu ?? []),
      ...orthoCaseActions({ hasActive: true, hasSelected: false }),
      ...autoOrthoActions,
    ];
    for (const one of all) expect([one.name, one.short].every((text) => text.trim() !== "")).toBe(true);
    expect(all.filter((one) => one.isMain)).toMatchObject([{ name: "Payment", short: "Take payment" }]);
  });

  test("New Claim and its menu are off while Entire Family is chosen", () => {
    const states = (isWholeFamily: boolean) => {
      const one = page(isWholeFamily).find(({ name }) => name === "New Claim");
      return [one, ...(one?.menu ?? [])].map((each) => each && stateOf(each, without()).kind);
    };
    expect(new Set(states(true))).toEqual(new Set(["notNow"]));
    expect(new Set(states(false))).toEqual(new Set(["notYet"]));
  });

  test("three stand as buttons, in their order; what one may not do is none, and stays in the menu with the permission", () => {
    expect(buttonsOf(page(), without()).map(({ name }) => name)).toEqual(["New Claim", "Statement", "Payment"]);
    expect(buttonsOf(page(), without("ClaimView")).map(({ name }) => name)).toEqual(["Statement", "Payment"]);
    const entries = inOneMenu(page(), without("ClaimView")).filter((one) => one !== "line");
    expect(entries.find(({ text }) => text === "New Claim > Primary")).toMatchObject({ needs: "ClaimView" });
    // Their names are what the menu knows them by.
    expect(new Set(entries.map(({ text }) => text)).size).toBe(entries.length);
  });

  test("an ortho case is made active only when one is selected, and added only when none is active", () => {
    const kinds = (hasActive: boolean, hasSelected: boolean) =>
      orthoCaseActions({ hasActive, hasSelected }).map((one) => stateOf(one, without()).kind);
    expect(kinds(true, false)).toEqual(["notNow", "notNow"]);
    expect(kinds(false, true)).toEqual(["notYet", "notYet"]);
  });
});

test("an amount of five digits has its room, and one odd word doesn't take all of it", () => {
  const rows = ledgerRows(
    [procedure(1, {}, { Charge: 12_345.67, Balance: -12_345.67 }), procedure(2, {}, { ProvNum: 92 })],
    { forward: null, hasOlder: false },
  );
  const lists = listsOf({
    Providers: [
      { ProvNum: 91, Abbr: "GRAY" },
      { ProvNum: 92, Abbr: "A MUCH TOO LONG NAME FOR IT" },
    ],
  });
  const columns = ledgerColumns({ lists, people: new Map(), hasBreakdown: true, ProcNums: new Set() });
  const before = new Map(columns.map(({ id, width }) => [id, width]));
  const after = new Map(fitted(columns, rows).map(({ id, width }) => [id, width]));
  // Ten letters of 15 pixels: 73 pixels at the size in which widths are given, with the edges.
  expect(after.get("Balance")).toBeGreaterThanOrEqual(73);
  expect(after.get("Credits")).toBe(before.get("Credits"));
  expect(after.get("Prov")).toBe(110);
  expect(after.get("Description")).toBe(before.get("Description"));
});
