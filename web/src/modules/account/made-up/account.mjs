// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for the Account module: getReferenceData and getAccountModule. Everybody and everything in it is invented, the codes too.
//
//   912  Ines Demo as the designs show her: a payment plan paid by card, and a claim that waits for the insurance
//   950  each kind of entry, payment plans, repeating charges, ortho, hidden splits, communication, two insurance plans, a super family
//   951  a child whose payment plan stands on the guarantor, 950
//   914  a discount plan
//   916  nothing at all
//   917  5,000 entries, which come in parts
//   911  archived (Front Desk may not see them), 929 deleted, 930 no answer; the user "No Rights" may not open the module
import { codes } from "../../../../dev/people.mjs";
import { pass } from "../../../../dev/world.mjs";
import { adjustmentAnswers } from "./adjustments.mjs";
import { cardAnswers } from "./cards.mjs";
import { claimAnswers } from "./claims.mjs";
import { orthoCaseAnswers } from "./ortho-cases.mjs";
import { paymentAnswers } from "./payments.mjs";
import { planAnswers } from "./plans.mjs";
import { repeatAnswers } from "./repeating.mjs";
import { statementAnswers } from "./statements.mjs";

const today = new Date();
/** So many days, months and years from now. */
const day = (days = 0, months = 0, years = 0) =>
  new Date(Date.UTC(today.getFullYear() + years, today.getMonth() + months, today.getDate() + days))
    .toISOString()
    .slice(0, 10);
const cents = (amount) => Math.round(amount * 100) / 100;
const sum = (amounts) => cents(amounts.reduce((all, one) => all + one, 0));

// ---- Lists ----

const argb = (color) => 0xff000000 + color - 0x1_0000_0000;
const defs = (Category, first, rows) =>
  rows.map(([ItemName, color = 0, ItemValue = ""], at) => ({
    DefNum: first + at,
    Category,
    ItemOrder: at,
    ItemName,
    ItemValue,
    ItemColor: argb(color),
    IsHidden: false,
  }));
/** With the numbers that they have in the lists of Treatment Plan and Chart. */
const numbered = codes.map((code, at) => ({ ...code, CodeNum: 501 + at }));
export const lists = {
  ClaimForms: [{ ClaimFormNum: 1, Description: "Sample form", IsHidden: false }],
  Prefs: Object.entries({
    OrthoEnabled: "1",
    OrthoBandingCodes: "EX010",
    PayPlansVersion: "2",
    PayPlanAdjType: "1031",
    RigorousAdjustments: "1",
    ClaimEditShowPatResponsibility: "1",
    ClearinghouseDefaultDent: "1",
    SalesTaxProcCode: "EX009",
    ShowIncomeTransferManager: "1",
    BillingUseBillingCycleDay: "1",
  }).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
  Defs: [
    ...defs("AccountColors", 1001, [
      ["Default", 0x000000],
      ["Adjustment", 0x8b2500],
      ["Discount", 0x8b2500],
      ["Payment", 0x006400],
      ["Claim", 0x1f3fbf],
      ["Statement", 0x7a5c00],
      ["Payment Plan", 0x6a2c91],
      ["Insurance Payment", 0x00688b],
      ["Received Claim", 0x5f6b7a],
    ]),
    ...defs("PaymentTypes", 1021, [["Check"], ["Cash"], ["Credit Card"]]),
    ...defs("AdjTypes", 1031, [
      ["Made-up Discount", 0, "-"],
      ["Made-up Late Fee", 0, "+"],
      ["Copy of records", 0, "+"],
      ["Returned check", 0, "+"],
      ["Courtesy discount", 0, "-"],
      ["Small balance", 0, "-"],
    ]).map((one) => ({ ...one, Supp: one.ItemName === "Courtesy discount" ? "10" : "" })),
    ...defs("PaySplitUnearnedType", 1041, [["Prepayment"], ["Plan Prepayment", 0, "X"]]),
    ...defs("CommLogTypes", 1051, [
      ["Financial", 0x8b2500, "FIN"],
      ["Text", 0x1f3fbf, "TEXT"],
      ["Misc", 0x000000, "MISC"],
    ]),
    ...defs("PayPlanCategories", 1061, [["Ortho"]]),
    ...defs("AccountQuickCharge", 1071, [["Whitening", 0, "EX007"]]),
  ],
  DisplayFields: [{ InternalName: "Billing Type" }, { InternalName: "PatFields" }].map((row, ItemOrder) => ({
    Description: "",
    DescriptionOverride: "",
    ColumnWidth: 0,
    ...row,
    ItemOrder,
    Category: "AccountPatientInformation",
  })),
  Carriers: [
    { CarrierNum: 1001, CarrierName: "Example Dental" },
    { CarrierNum: 1002, CarrierName: "Sample Mutual" },
    { CarrierNum: 1003, CarrierName: "Sample Insurance" },
  ],
  ToolButItems: [{ ToolButItemNum: 1001, ProgramNum: 1, ToolBar: "AccountModule", ButtonText: "Made-Up Viewer" }],
};
// ---- Entries ----

const entry = (when, PatNum, Type, more) => ({ Type, PatNum, Date: when, ProvNum: 91, ...more });
const nothing = { PatPaid: 0, Adjustments: 0, InsPaid: 0, WriteOff: 0, InsEst: 0, IsCapitation: false };
const procedure = (when, PatNum, ProcNum, CodeNum, Charge, more = {}, Breakdown = {}) =>
  entry(when, PatNum, "Procedure", {
    Charge,
    Procedure: { ProcNum, CodeNum, ...more, Breakdown: { ...nothing, PatPortion: Charge, ...Breakdown } },
  });
const claim = (when, PatNum, ClaimNum, ProcNums, more) =>
  entry(when, PatNum, "Claim", {
    ProcNums,
    Claim: { ClaimNum, ClaimType: "P", ClaimStatus: "S", CarrierNum: 1001, ...more },
  });
/** One check for two people. */
const check = (PatNum, Credit, ProcNums) =>
  entry(day(-8, -4), PatNum, "Payment", {
    Credit,
    ProcNums,
    Payment: { PayNum: 2201, PatNum: 950, PayAmt: 130, PayType: 1021, CheckNum: "77", PayNote: "Brought in by hand" },
  });

/** In the order of the API. */
const ofMany = [
  procedure(
    day(0, -5),
    950,
    2001,
    509,
    240,
    { Surf: "UL", IsSigned: true },
    { InsPaid: 120, WriteOff: 40, PatPaid: 80 },
  ),
  procedure(day(0, -5), 950, 2002, 504, 95, {}, { InsPaid: 95, PatPortion: 0 }),
  claim(day(0, -5), 950, 2101, [2001, 2002], {
    ClaimStatus: "R",
    DateReceived: day(-10, -4),
    ClaimFee: 335,
    InsPayEst: 215,
    InsPayAmt: 215,
    WriteOff: 40,
  }),
  entry(day(-10, -4), 950, "InsPayment", {
    Credit: 255,
    ProcNums: [2001, 2002],
    InsPayment: { ClaimNum: 2101, ProcDate: day(0, -5), InsPayAmt: 215, WriteOff: 40, IsNotFinalized: true },
  }),
  check(950, 80, [2001]),
  check(951, 50, [2003]),
  procedure(
    day(0, -3),
    951,
    2003,
    501,
    180,
    { ToothNum: "19", Surf: "MOD" },
    { PatPaid: 50, InsEst: 100, PatPortion: 30 },
  ),
  claim(day(0, -3), 951, 2102, [2003], { ClaimFee: 180, InsPayEst: 100, PatPortion: 80 }),
  procedure(
    day(0, -2),
    950,
    2004,
    502,
    1240,
    { ToothNum: "3", BillingNote: "Shade to be checked" },
    { Adjustments: -40, InsEst: 600, PatPortion: 600 },
  ),
  procedure(day(0, -2), 950, 2005, 508, 900, { ToothRange: "2,3,4,5,9", IsUnsent: true }),
  entry(day(0, -2), 950, "Adjustment", {
    Credit: 40,
    ProcNums: [2004],
    Adjustment: { AdjNum: 2301, AdjType: 1031, AdjNote: "Made up for waiting" },
  }),
  claim(day(0, -2), 950, 2103, [2004], {
    ClaimFee: 1240,
    InsPayEst: 600,
    InsPayAmt: 150,
    PatPortion: 600,
    Delivery: { DeliveryNum: 1, State: "Confirmed", ConfirmationNumber: "MADEUP-31" },
  }),
  claim(day(0, -2), 950, 2104, [2004], { ClaimType: "S", ClaimStatus: "H", CarrierNum: 1002, ClaimFee: 1240 }),
  entry(day(-12, -1), 950, "InsPayment", {
    Credit: 150,
    ProcNums: [2004],
    InsPayment: { ClaimNum: 2103, ProcDate: day(0, -2), InsPayAmt: 150 },
  }),
  entry(day(-12, -1), 950, "Statement", { Statement: { StatementNum: 2401, Mode_: "Mail", IsSent: true } }),
  entry(day(-20), 950, "Adjustment", { Charge: 15, Adjustment: { AdjNum: 2302, AdjType: 1032, PatPaid: 5 } }),
  entry(day(-20), 950, "Payment", {
    Credit: 25,
    Payment: { PayNum: 2202, PatNum: 950, PayAmt: 25, PayType: 1023, UnearnedType: 1041 },
  }),
  entry(day(-15), 950, "PayPlanCharge", {
    Charge: 100,
    ProcNums: [2005],
    PayPlan: { PayPlanNum: 2501, PayPlanChargeNum: 2512, PatNum: 951, Note: "Down Payment" },
  }),
  entry(day(-15), 950, "PayPlanCredit", {
    Credit: 400,
    ProcNums: [2005],
    PayPlan: { PayPlanNum: 2501, PayPlanChargeNum: 2511, PatNum: 951 },
  }),
  procedure(day(-3), 952, 2006, 504, 95),
  entry(day(-3), 950, "Payment", {
    Credit: 0,
    Payment: { PayNum: 2203, PatNum: 950, PayAmt: 0, PayNote: "Moved to the plan" },
  }),
  procedure(day(), 950, 2007, 507, 7.5, { IsInProcess: true }),
  entry(day(), 950, "Statement", { Statement: { StatementNum: 2402, IsInvoice: true, Mode_: "InPerson" } }),
].sort((one, other) => one.Date.localeCompare(other.Date));

/** Ines Demo's, as the designs show it: a card pays the plan each month, and the last visit waits for the insurance. */
const tenth = (months) => `${day(1 - today.getDate(), -months).slice(0, 8)}10`;
const monthly = Array.from({ length: 10 }, (_, index) => {
  const when = tenth(10 - index);
  return [
    entry(when, 912, "Payment", {
      Credit: 70,
      Payment: { PayNum: 3200 + index, PatNum: 912, PayAmt: 70, PayType: 1023, PayPlanNum: 3501 },
    }),
    entry(when, 912, "PayPlanCharge", {
      Charge: 70,
      PayPlan: { PayPlanNum: 3501, PayPlanChargeNum: 3510 + index, PatNum: 912, Note: `Payment ${index + 1} of 12` },
    }),
  ];
}).flat();
/** A plan of another one: of the last installment 50.00 are open. */
const ofPlan = [
  ...[3, 2, 1].map((months, at) =>
    entry(tenth(months), 914, "PayPlanCharge", {
      Charge: 100,
      PayPlan: { PayPlanNum: 3502, PayPlanChargeNum: 3530 + at, PatNum: 914, Note: `Payment ${at + 1} of 6` },
    }),
  ),
  entry(tenth(2), 914, "Payment", {
    Credit: 250,
    Payment: { PayNum: 3220, PatNum: 914, PayAmt: 250, PayType: 1023, PayPlanNum: 3502 },
  }),
];
const ofInes = [
  procedure(day(-108), 912, 3001, 510, 310, { ToothNum: "19", Surf: "MOD" }, { InsPaid: 271.2, PatPortion: 38.8 }),
  claim(day(-108), 912, 3101, [3001], {
    ClaimStatus: "R",
    CarrierNum: 1003,
    DateReceived: day(-90),
    ClaimFee: 310,
    InsPayEst: 271.2,
    InsPayAmt: 271.2,
  }),
  entry(day(-90), 912, "InsPayment", {
    Credit: 271.2,
    ProcNums: [3001],
    InsPayment: { ClaimNum: 3101, ProcDate: day(-108), InsPayAmt: 271.2 },
  }),
  entry(day(-56), 912, "Adjustment", { Charge: 14.35, Adjustment: { AdjNum: 3301, AdjType: 1033 } }),
  ...monthly,
  procedure(day(-15), 912, 3002, 505, 64.25, { ToothNum: "30" }, { InsEst: 51.4, PatPortion: 12.85 }),
  procedure(day(-15), 912, 3003, 506, 95, { ToothNum: "31", Surf: "O" }, { InsEst: 76, PatPortion: 19 }),
  claim(day(-15), 912, 3102, [3002, 3003], {
    CarrierNum: 1003,
    ClaimFee: 159.25,
    InsPayEst: 127.4,
    PatPortion: 31.85,
  }),
  entry(day(-14), 912, "Statement", { Statement: { StatementNum: 3401, Mode_: "Email", IsSent: true } }),
];
const ofSamples = [...ofMany, ...ofInes, ...ofPlan].sort((one, other) => one.Date.localeCompare(other.Date));

/** Two a day, for years. */
const many = Array.from({ length: 5000 }, (_, index) => {
  const back = Math.floor((4999 - index) / 2);
  return index % 5 === 4
    ? entry(day(-back), 917, "Payment", {
        Credit: 380,
        Payment: {
          PayNum: 100_000 + index,
          PatNum: 917,
          PayAmt: 380,
          PayType: 1022,
          PayNote: index % 3 ? "" : "Thanks",
        },
      })
    : procedure(day(-back), 917, 200_000 + index, 501 + (index % 4), 95, { ToothNum: String((index % 32) + 1) });
});

// ---- What stands beside them ----

const payPlan = (PayPlanNum, more) => ({
  Type: "Patient",
  PayPlanNum,
  PatNum: 950,
  Guarantor: 950,
  Date: day(-15),
  IsClosed: false,
  Principal: 400,
  TotalCost: 420,
  Paid: 0,
  PrincipalPaid: 0,
  Balance: 420,
  Due: 100,
  ...more,
});
const closed = { IsClosed: true, Due: 0 };
const payPlans = [
  payPlan(2501, { Type: "Dynamic", PatNum: 951, PlanCategory: 1061 }),
  payPlan(2502, { ...closed, Date: day(0, -11), Paid: 420, PrincipalPaid: 400, Balance: 0 }),
  payPlan(2503, { ...closed, Date: day(0, -9), Paid: 415, PrincipalPaid: 395, Balance: 5, IsOvercharged: true }),
  payPlan(2505, { Date: day(-50), Principal: 360, TotalCost: 366, Balance: 366, Due: 101.5 }),
  { Type: "Installment", InstallmentPlanNum: 2504, PatNum: 951, Date: day(-40), IsClosed: false, Due: 45 },
];
/** The one of that family, as its own panel has it. */
const installmentPlan = {
  InstallmentPlanNum: 2504,
  PatNum: 951,
  DateAgreement: day(-40),
  DateFirstPayment: day(-10),
  MonthlyPayment: 45,
  APR: 0,
  Note: "",
};
const comm = (Type, number, PatNum, DateTime, more) => ({ Type, Number: number, PatNum, DateTime, ...more });
const communication = [
  comm("Commlog", 2601, 950, `${day(0, -5)}T09:05:00-07:00`, {
    CommType: 1051,
    Mode_: "Phone",
    Note: "Asked about the balance.\nWill pay by check.",
  }),
  comm("Commlog", 2602, 950, `${day(0, -3)}T18:00:00-07:00`, {
    CommType: 1052,
    CommSource: "ApptReminder",
    Mode_: "Text",
    Note: "Reminder sent: see you soon\nReply C to confirm",
  }),
  comm("Email", 2603, 950, `${day(0, -2)}T14:20:00-07:00`, { Note: "Your statement", IsUnsent: true }),
  comm("Commlog", 2604, 951, `${day(0, -1)}T00:00:00-07:00`, { CommType: 1053, Mode_: "InPerson", Note: "Was brave" }),
  comm("Sheet", 2605, 950, `${day(-20)}T10:15:00-07:00`, { Note: "Made-up financial agreement" }),
];

const planOf = (number, CarrierNum, more) => ({
  PatPlan: {
    PatPlanNum: number,
    PatNum: 950,
    Ordinal: number - 1000,
    InsSubNum: number,
    OrthoAutoFeeBilledOverride: -1,
    ...more,
  },
  InsSub: { InsSubNum: number, PlanNum: number, Subscriber: 950, SubscriberID: `MADEUP${number}` },
  InsPlan: {
    PlanNum: number,
    CarrierNum,
    OrthoType: number === 1001 ? "InitialPlusPeriodic" : "InitialClaimOnly",
    OrthoAutoProcFreq: "Monthly",
    OrthoAutoFeeBilled: 110,
  },
  Carrier: lists.Carriers.find((one) => one.CarrierNum === CarrierNum),
});
const benefits = (PatPlanNum, more) => ({
  PatPlanNum,
  FamilyAnnualMax: null,
  FamilyDeductible: null,
  Deductible: null,
  DeductibleRemaining: null,
  PendingInsEst: 0,
  InsUsed: 0,
  ...more,
});
const split = (SplitNum, more) => ({
  SplitNum,
  PayNum: SplitNum,
  PatNum: 950,
  UnearnedType: 1042,
  ProvNum: 91,
  CodeNum: null,
  PayPlanNum: null,
  ...more,
});
const own = {
  950: {
    PatientNote: {
      FamFinancial: "Pays by check on the first of the month.\nAsked for statements by mail.\nPlan for Ben begun.",
    },
    ProblemProcs: [
      {
        ClaimNum: 2104,
        ProcNum: 2008,
        ProcDate: day(0, -2),
        CodeNum: 501,
        ToothNum: "14",
        Surf: "MO",
        ProcStatus: "TP",
      },
    ],
    RepeatCharges: [
      {
        RepeatChargeNum: 2701,
        ProcCode: "EX012",
        ChargeAmt: 29,
        DateStart: day(0, -2),
        DateStop: null,
        IsEnabled: true,
      },
      {
        RepeatChargeNum: 2702,
        ProcCode: "EX007",
        ChargeAmt: 1007.5,
        DateStart: day(0, -6),
        DateStop: day(0, -1),
        IsEnabled: false,
        Note: "Ended by the patient",
        Npi: "0000000000",
      },
    ],
    Insurance: [{ PatNum: 950, Items: [planOf(1001, 1001, { OrthoAutoNextClaimDate: day(12) }), planOf(1002, 1002)] }],
    BenefitsLeft: [
      benefits(1001, {
        FamilyDeductible: 150,
        AnnualMax: 1500,
        Deductible: 50,
        DeductibleRemaining: 0,
        Remaining: 535,
        PendingInsEst: 600,
        InsUsed: 365,
      }),
      benefits(1002, { AnnualMax: 1000, Remaining: 1000 }),
    ],
    HiddenSplits: [
      split(2801, { DatePay: day(0, -4), SplitAmt: 60, CodeNum: 502, PayType: 1023 }),
      split(2802, { DatePay: day(0, -1), SplitAmt: -20, PayType: 1022 }),
    ],
    Ortho: {
      DateFirstProc: day(-3, -2, -1),
      MonthsTotal: 24,
      MonthsInTreatment: 15,
      LastClaims: [{ PatPlanNum: 1001, DateLastClaim: day(-18) }],
      OrthoCases: [
        {
          OrthoCaseNum: 2901,
          IsActive: true,
          IsTransfer: false,
          Procedures: [
            { ProcNum: 2011, ProcLinkType: "Banding", ProcDate: day(-3, -2, -1), ProcStatus: "C", AptNum: null },
          ],
        },
        { OrthoCaseNum: 2902, IsActive: false, IsTransfer: true, BandingDate: day(0, 0, -6), Procedures: [] },
      ],
    },
    PatFields: [
      { PatFieldNum: 1, FieldName: "Newsletter", FieldValue: "1" },
      { PatFieldNum: 2, FieldName: "Shoe Deposit", FieldValue: "12.5" },
    ],
  },
  912: {
    PatientNote: { FamFinancial: "Plan is paid by card each month." },
    PayPlans: [
      payPlan(3501, {
        Type: "Dynamic",
        PatNum: 912,
        Guarantor: 912,
        Date: tenth(10),
        Principal: 840,
        TotalCost: 840,
        Paid: 700,
        PrincipalPaid: 700,
        Balance: 140,
        Due: 0,
      }),
    ],
    Insurance: [{ PatNum: 912, Items: [planOf(1003, 1003, { PatNum: 912, Ordinal: 1 })] }],
    BenefitsLeft: [benefits(1003, { AnnualMax: 1500, Remaining: 1050, PendingInsEst: 127.4, InsUsed: 322.6 })],
    InsEstimates: [
      { ClaimProcNum: 11, CodeNum: 505, DateService: day(-15), InsPayEst: 51.4, WriteOff: 0 },
      { ClaimProcNum: 12, CodeNum: 506, DateService: day(-15), InsPayEst: 76, WriteOff: 0 },
    ],
    CommLog: [
      comm("Commlog", 3601, 912, `${day(-108)}T15:10:00-07:00`, {
        CommType: 1051,
        Mode_: "Phone",
        Note: "Asked how the plan is paid.",
      }),
      comm("Email", 3602, 912, `${day(-14)}T09:30:00-08:00`, { Note: "Your statement" }),
    ],
  },
  914: {
    PayPlans: [
      payPlan(3502, {
        Type: "Dynamic",
        PatNum: 914,
        Guarantor: 914,
        Date: tenth(4),
        Principal: 600,
        TotalCost: 600,
        Paid: 250,
        PrincipalPaid: 250,
        Balance: 350,
        Due: 50,
      }),
    ],
    DiscountPlanSub: { DiscountSubNum: 1, DiscountPlanNum: 1, PatNum: 914 },
    DiscountPlan: { DiscountPlanNum: 1, Description: "Invented Savings", AnnualMax: 1500 },
    DiscountPlanUsed: 95,
  },
};

// ---- The answer ----

const most = 1000;
/** The newest entries before a day, by whole days, and the day before which there are more. */
function pageOf(all, before) {
  const older = before ? all.filter((one) => one.Date < before) : all;
  const from = older[Math.max(0, older.length - most)]?.Date;
  const Entries = older.filter((one) => one.Date >= from);
  return { Entries, EntriesNext: Entries.length < older.length ? from : null };
}

/** As the caller may see it: with the parts that were asked for, and how a claim was sent only with the permission. */
function seen({ Procedure, Claim, ...rest }, parts, has) {
  const { Breakdown, IsSigned, ...facts } = Procedure ?? {};
  const { Delivery, ...known } = Claim ?? {};
  return {
    ...rest,
    ...(Procedure && {
      Procedure: {
        ...facts,
        ...(parts.has("Breakdown") && { Breakdown }),
        ...(parts.has("Signatures") && IsSigned && { IsSigned }),
      },
    }),
    ...(Claim && { Claim: { ...known, ...(Delivery && has.includes("ClaimView") && { Delivery }) } }),
  };
}

/**
 * The same entries by date of service, for the part that the page asks for. What was paid on a procedure is taken from its breakdown, so that both
 * views agree.
 */
function byServiceDate(entries, from, to) {
  const ofDay = new Map();
  const add = (ServiceDate, row, [InsBal, AcctBal]) => {
    const one = ofDay.get(ServiceDate) ?? { attached: [], others: [], InsBal: 0, AcctBal: 0 };
    ofDay.set(ServiceDate, one);
    (row.RowType === "Unattached" ? one.others : one.attached).push({ Charge: 0, Credit: 0, ...row, ServiceDate });
    one.InsBal = cents(one.InsBal + InsBal);
    one.AcctBal = cents(one.AcctBal + AcctBal);
  };
  const none = [0, 0];
  for (const { Type, Date: TransDate, PatNum, ProvNum, Charge = 0, Credit = 0, ProcNums = [], ...one } of entries) {
    const row = { PatNum, ProvNum, TransDate, Charge, Credit };
    if (Type === "Procedure") {
      const { ProcNum, CodeNum, Surf = "", ToothNum = "", Breakdown } = one.Procedure;
      const { PatPaid, Adjustments, InsPaid, WriteOff, InsEst } = Breakdown;
      const code = numbered.find((code) => code.CodeNum === CodeNum);
      const Description = [code?.ProcCode, ToothNum && `#${ToothNum}`, Surf, code?.Descript].filter(Boolean).join("-");
      const AcctBal = cents(Charge + Adjustments - PatPaid - InsPaid - WriteOff - InsEst);
      const proc = { ...row, RowType: "Procedure", Type, PrimaryKey: ProcNum, ProcNum, CodeNum, Description };
      add(TransDate, { ...proc, InsBal: InsEst, AcctBal }, [InsEst, AcctBal]);
      const related = entries.filter((other) => other.ProcNums?.includes(ProcNum));
      const attach = (kind, name, amount, ParentNum) => {
        const from = related.find((other) => other.Type === kind);
        const more = {
          Type: name,
          PrimaryKey: ProcNum,
          ParentNum,
          ProcNum,
          Description: name,
          Charge: 0,
          Credit: amount,
        };
        if (amount) add(TransDate, { ...row, ...more, RowType: "Attached", TransDate: from?.Date ?? TransDate }, none);
      };
      const claimNum = related.find((other) => other.Claim)?.Claim.ClaimNum;
      attach("InsPayment", "InsPayment", InsPaid, claimNum);
      attach("InsPayment", "WriteOff", WriteOff, claimNum);
      attach("Payment", "PaySplit", PatPaid, related.find((other) => other.Payment)?.Payment.PayNum);
      if (Adjustments) {
        const AdjNum = related.find((other) => other.Adjustment)?.Adjustment.AdjNum;
        const adjusted = { Type: "Adjustment", PrimaryKey: AdjNum, ProcNum, Description: "Adjust" };
        add(TransDate, { ...row, ...adjusted, RowType: "Attached", Charge: 0, Credit: -Adjustments }, none);
      }
    } else if (
      ["Adjustment", "Payment", "PayPlanCharge"].includes(Type) &&
      ProcNums.length === 0 &&
      (Charge || Credit)
    ) {
      const other = {
        Payment: () => ({ ParentNum: one.Payment.PayNum, Type: "PaySplit", Description: "PatPay" }),
        Adjustment: () => ({ PrimaryKey: one.Adjustment.AdjNum, Type, Description: "Adjust" }),
        PayPlanCharge: () => ({
          PrimaryKey: one.PayPlan.PayPlanChargeNum,
          ParentNum: one.PayPlan.PayPlanNum,
          Type,
          Description: "PayPlan Charge",
        }),
      }[Type]();
      add(TransDate, { ...row, ...other, RowType: "Unattached" }, [0, cents(Charge - Credit)]);
    }
  }
  const days = [...ofDay].sort(([one], [other]) => one.localeCompare(other));
  const total = (RowType, some) => ({
    RowType,
    Charge: sum(some.flatMap(([, one]) => [...one.attached, ...one.others].map((row) => row.Charge))),
    Credit: sum(some.flatMap(([, one]) => [...one.attached, ...one.others].map((row) => row.Credit))),
    InsBal: sum(some.map(([, one]) => one.InsBal)),
    AcctBal: sum(some.map(([, one]) => one.AcctBal)),
  });
  const before = days.filter(([date]) => from && date < from);
  const shown = days.filter(([date]) => (!from || date >= from) && (!to || date <= to));
  return {
    Items: [
      ...(before.length > 0 ? [total("BalanceForward", before)] : []),
      ...shown.flatMap((one) => [
        ...one[1].attached,
        ...one[1].others,
        { ...total("DayTotal", [one]), ServiceDate: one[0] },
      ]),
      total("OverallTotal", [...before, ...shown]),
    ],
  };
}

function answerOf(PatNum, query, patients, has, refuse) {
  const needs = (permission, code = "permission_denied") => {
    if (!has.includes(permission)) throw refuse(403, code, "Not authorized", { Permissions: [permission] });
  };
  needs("AccountModule");
  if (PatNum === 930) throw refuse(503, "api_unreachable", "No answer");
  const shown = patients.find((one) => one.PatNum === PatNum);
  if (!shown || PatNum === 929) throw refuse(404, "not_found", "No such patient");
  if (shown.PatStatus === "Archived") needs("ArchivedPatientSelect", "patient_archived");

  const IsFamily = query.get("IsFamily") === "true";
  const parts = new Set((query.get("Parts") ?? "").split(","));
  const isGuarantor = (one) => Number(one.PatNum === shown.Guarantor);
  const Members = patients
    .filter((one) => one.Guarantor === shown.Guarantor)
    .sort((one, other) => isGuarantor(other) - isGuarantor(one));
  const isMember = (number) => Members.some((one) => one.PatNum === number);
  const ofFamily = [...ofSamples, ...(isMember(917) ? many : [])].filter((one) => isMember(one.PatNum));
  const amountOf = (one) => (one.Charge ?? 0) - (one.Credit ?? 0);
  const owed = (number) => sum(ofFamily.filter((one) => one.PatNum === number).map(amountOf));

  let Balance = 0;
  const all = ofFamily
    .filter((one) => IsFamily || one.PatNum === PatNum)
    .map((one) => {
      Balance = cents(Balance + amountOf(one));
      return { ...seen(one, parts, has), Balance };
    });
  const [from, to] = [query.get("DateFrom"), query.get("DateTo")];
  const page = pageOf(
    all.filter((one) => (!from || one.Date >= from) && (!to || one.Date <= to)),
    query.get("EntriesBefore"),
  );
  const Covers = { PatNums: Members.map((one) => one.PatNum) };
  if (query.has("EntriesBefore")) return { PatNum, IsFamily, ...page, ETags: [], Covers };

  const isSample = isMember(950);
  const isInes = isMember(912);
  const InsEst = isSample ? 700 : isInes ? 127.4 : 0;
  const BalTotal = sum(Members.map((one) => owed(one.PatNum)));
  const Bal31To60 = isInes ? 14.35 : 0;
  const BalOver90 = isInes ? 38.8 : 0;
  const Bal0To30 = isSample ? 102.5 : cents(BalTotal - Bal31To60 - BalOver90);
  const estimate = (ClaimProcNum, CodeNum, DateService, InsPayEst) => ({
    ClaimProcNum,
    CodeNum,
    DateService,
    InsPayEst,
    WriteOff: 0,
  });
  return {
    PatNum,
    IsFamily,
    Family: { Guarantor: shown.Guarantor, SuperFamily: shown.SuperFamily ?? null, Members },
    MemberFacts: Members.map((one) => ({
      PatNum: one.PatNum,
      AgeYears: one.Age ?? null,
      AgeMonths: 0,
      IsMerged: one.PatNum === 915,
    })),
    OtherPatients: [],
    PatientNote: { FamFinancial: "" },
    Aging: {
      PatNum,
      Guarantor: shown.Guarantor,
      DateAsOf: day(),
      Bal0To30,
      Bal31To60,
      Bal61To90: cents(BalTotal - Bal0To30 - Bal31To60 - BalOver90),
      BalOver90,
      BalTotal,
      InsEst,
      InsWriteOffEst: 0,
      EstBal: cents(BalTotal - InsEst),
      PatEstBal: cents(owed(PatNum) - ({ 950: 600, 951: 100, 912: 127.4 }[PatNum] ?? 0)),
      Unearned: isSample ? 25 : 0,
    },
    InsEstimates: isSample
      ? [estimate(1, 501, day(0, -3), 100), estimate(2, 502, day(0, -2), 600), estimate(3, 503, day(0, -5), 0)]
      : [],
    Unearned: isSample ? [{ PatNum: 950, UnearnedType: 1041, SplitAmt: 25 }] : [],
    Balances: Members.map((one) => ({ PatNum: one.PatNum, Balance: owed(one.PatNum) })),
    BalanceForward: from ? sum(all.filter((one) => one.Date < from).map(amountOf)) : null,
    ...page,
    ProblemProcs: [],
    PayPlans: isSample ? payPlans.filter((one) => IsFamily || one.PatNum === PatNum || one.Guarantor === PatNum) : [],
    RepeatCharges: [],
    CommLog: isSample ? communication : [],
    CommLogNext: null,
    IsCommLogCut: false,
    Insurance: [],
    BenefitsLeft: [],
    HiddenSplits: [],
    Ortho: { DateFirstProc: null, MonthsTotal: 24, MonthsInTreatment: null, LastClaims: [], OrthoCases: [] },
    PatFields: [],
    ...(parts.has("SuperFamily") && {
      SuperFamilyMembers: patients
        .filter((one) => one.SuperFamily && one.SuperFamily === shown.SuperFamily)
        .map((one) => ({ ...one, HasSuperBilling: true, IsMerged: one.PatNum === 915 })),
    }),
    ...(parts.has("ServiceDateView") && {
      ServiceDateView: byServiceDate(
        ofFamily.filter((one) => IsFamily || one.PatNum === PatNum),
        from,
        to,
      ),
    }),
    ...own[PatNum],
    ETags: [],
    Covers,
  };
}

/** Three of those who only fill the lists are one family, so that one account has everything. */
function makeFamily(patients) {
  for (const row of patients)
    if ([950, 951, 952].includes(row.PatNum)) Object.assign(row, { Guarantor: 950, SuperFamily: 950 });
  const ines = patients.find((one) => one.PatNum === 912);
  const guarantor = patients.find((one) => one.PatNum === ines.Guarantor);
  guarantor.FamFinUrgNote = "Call Jay before sending a statement by mail.";
}

/** What is asked, as `METHOD address`, and what answers it. `refuse` makes what is thrown for a refusal. */
export function accountAnswers(patients, refuse, change = () => {}) {
  makeFamily(patients);
  /** What the payments ask of the plans. */
  const plans = {};
  const cards = cardAnswers({ patients, plansOf: (PatNum) => own[PatNum]?.PayPlans ?? [], refuse, change });
  return [
    ...cards.answers,
    ...orthoCaseAnswers({
      casesOf: (PatNum) => {
        own[PatNum] ??= {};
        own[PatNum].Ortho ??= { DateFirstProc: null, MonthsTotal: 24, MonthsInTreatment: null, LastClaims: [] };
        own[PatNum].Ortho.OrthoCases ??= [];
        return own[PatNum].Ortho.OrthoCases;
      },
      all: () => Object.values(own).flatMap((one) => (one.Ortho?.OrthoCases ? [one.Ortho.OrthoCases] : [])),
      codes: numbered,
      refuse,
    }),
    ...repeatAnswers({
      of: (PatNum) => {
        own[PatNum] ??= {};
        own[PatNum].RepeatCharges ??= [];
        return own[PatNum].RepeatCharges;
      },
      all: () => Object.values(own).flatMap((one) => (one.RepeatCharges ? [one.RepeatCharges] : [])),
      refuse,
    }),
    [
      /^GET \/api\/v1\/accountmodules\/(\d+)$/,
      // Overview asks at the same address. Only Account says whether it is for the whole family.
      ({ user }, query, number) =>
        query.has("IsFamily") ? answerOf(Number(number), query, patients, user.has, refuse) : pass,
    ],
    [
      /^GET \/api\/v1\/installmentplans$/,
      (_, query) => ({
        Items: [950, 951, 952].includes(Number(query.get("PatNum"))) ? [installmentPlan] : [],
        Next: null,
        ServerDateTime: new Date().toISOString(),
      }),
    ],
    [/^GET \/api\/v1\/installmentplans\/2504$/, () => installmentPlan],
    ...adjustmentAnswers({ entries: ofSamples, patients, codes: numbered, refuse, change }),
    ...statementAnswers({ entries: ofSamples, patients, codes: numbered, refuse, change }),
    ...planAnswers({
      entries: ofSamples,
      patients,
      codes: numbered,
      plansOf: (PatNum) => {
        if ([950, 951, 952].includes(PatNum)) return payPlans;
        own[PatNum] ??= {};
        own[PatNum].PayPlans ??= [];
        return own[PatNum].PayPlans;
      },
      all: () => [payPlans, ...Object.values(own).map((one) => one.PayPlans ?? [])],
      shared: plans,
      refuse,
      change,
    }),
    ...paymentAnswers({
      entries: ofSamples,
      patients,
      codes: numbered,
      plansOf: (PatNum) => own[PatNum]?.PayPlans ?? [],
      cardsOf: cards.of,
      charges: cards.charges,
      plans,
      refuse,
      change,
    }),
    ...claimAnswers({
      entries: ofSamples,
      plansOf: (PatNum) => own[PatNum]?.Insurance?.find((one) => one.PatNum === PatNum)?.Items ?? [],
      codes: numbered,
      refuse,
    }),
  ];
}
