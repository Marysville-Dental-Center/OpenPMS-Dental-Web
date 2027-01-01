// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: made-up answers. Everybody and everything in them is invented, the codes too.
import type { Schemas } from "../../api/types";
import type { ListRows } from "../../app/lists";
import type { Entry } from "./entry-words";
import { Lists } from "./lists";

type Given = { [Name in keyof ListRows]?: readonly Partial<ListRows[Name]>[] };

const def = (Category: string, DefNum: number, ItemOrder: number, ItemName: string, more = {}) =>
  ({ Category, DefNum, ItemOrder, ItemName, ItemValue: "", ItemColor: 0, IsHidden: false, ...more }) as Partial<
    ListRows["Defs"]
  >;
/** Their color is their number, so that a test sees which one was taken. */
const accountColors = [
  "Default",
  "Adjustment",
  "Discount",
  "Payment",
  "Claim",
  "Statement",
  "Payment Plan",
  "Insurance Payment",
  "Received Claim",
  "Broken Appointment Procedure",
  "Canceled Appointment Procedure",
].map((name, at) => def("AccountColors", 100 + at, at, name, { ItemColor: 100 + at }));

const usual: Given = {
  Defs: [
    ...accountColors,
    def("PaymentTypes", 21, 0, "Check"),
    def("AdjTypes", 31, 0, "Made-up Discount"),
    def("PaySplitUnearnedType", 41, 0, "Prepayment"),
    def("PaySplitUnearnedType", 42, 1, "Plan Prepayment", { ItemValue: "X" }),
    def("CommLogTypes", 51, 0, "Text", { ItemValue: "TEXT" }),
    def("CommLogTypes", 52, 1, "Other"),
  ],
  Carriers: [{ CarrierNum: 1, CarrierName: "Example Dental" }],
  Providers: [{ ProvNum: 91, Abbr: "GRAY" }],
  ProcedureCodes: [
    { CodeNum: 1, ProcCode: "EX001", Descript: "Made-up filling", TreatArea: "Surf" },
    { CodeNum: 2, ProcCode: "EX002", Descript: "Made-up gum care", LaymanTerm: "Gum care", TreatArea: "Quad" },
    { CodeNum: 3, ProcCode: "D9986", Descript: "Not here", TreatArea: "None" },
    { CodeNum: 4, ProcCode: "D9987", Descript: "Called off", TreatArea: "None" },
  ],
};

/** Every list that isn't given is empty, or has the usual made-up rows. */
export const rowsOf = ({ prefs = {}, ...given }: Given & { prefs?: Record<string, string> } = {}): Given => ({
  ...usual,
  ...given,
  Prefs: Object.entries({ EasyNoClinics: "1", ...prefs }).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
});
export const listsOf = (given: Parameters<typeof rowsOf>[0] = {}): Lists =>
  new Lists(new Proxy(rowsOf(given), { get: (rows, name) => rows[name as keyof Given] ?? [] }) as never);

type Answer = Schemas["AccountModule"];

export const person = (PatNum: number, FName: string, more: Partial<Schemas["Patient"]> = {}): Schemas["Patient"] => ({
  PatNum,
  LName: "Sample",
  FName,
  MiddleI: "",
  Preferred: "",
  PatStatus: "Patient",
  ...more,
});

export const day = "2027-03-09";
/** An entry of Anna with a balance of nothing. */
export const entry = (Type: Entry["Type"], more: Partial<Entry> = {}): Entry => ({
  Type,
  PatNum: 1,
  Date: day,
  ProvNum: 91,
  Balance: 0,
  ...more,
});
export const procedure = (ProcNum: number, more: Partial<NonNullable<Entry["Procedure"]>> = {}, of = {}): Entry =>
  entry("Procedure", { Charge: 100, Procedure: { ProcNum, CodeNum: 1, ...more }, ...of });
export const payment = (PayNum: number, more: Partial<NonNullable<Entry["Payment"]>> = {}, of = {}): Entry =>
  entry("Payment", { Credit: 40, Payment: { PayNum, PatNum: 1, PayAmt: 40, PayType: 21, ...more }, ...of });
export const claim = (ClaimNum: number, more: Partial<NonNullable<Entry["Claim"]>> = {}, of = {}): Entry =>
  entry("Claim", {
    Claim: { ClaimNum, ClaimType: "P", ClaimStatus: "S", ClaimFee: 100, CarrierNum: 1, InsPayEst: 80, ...more },
    ...of,
  });

/** One of each kind. */
export const everyKind: readonly Entry[] = [
  procedure(11),
  entry("Adjustment", { Credit: 10, ProcNums: [11], Adjustment: { AdjNum: 12, AdjType: 31 } }),
  payment(13, {}, { ProcNums: [11] }),
  claim(14, {}, { ProcNums: [11] }),
  entry("InsPayment", { Credit: 30, ProcNums: [11], InsPayment: { ClaimNum: 14, InsPayAmt: 30, ProcDate: day } }),
  entry("PayPlan", { Credit: 50, PayPlan: { PayPlanNum: 15 } }),
  entry("PayPlanCharge", { Charge: 20, PayPlan: { PayPlanNum: 15, PayPlanChargeNum: 16 } }),
  entry("PayPlanCredit", { Credit: 60, ProcNums: [11], PayPlan: { PayPlanNum: 15, PayPlanChargeNum: 17 } }),
  entry("Statement", { Statement: { StatementNum: 18, Mode_: "Mail" } }),
];

/** Anna, the guarantor, with Ben; and Cara, who was merged and owes nothing. Anna is shown. */
export function accountOf(more: Partial<Answer> = {}): Answer {
  const all = [person(1, "Anna"), person(2, "Ben"), person(3, "Cara")];
  return {
    PatNum: 1,
    IsFamily: false,
    Family: { Guarantor: 1, SuperFamily: null, Members: all },
    MemberFacts: all.map(({ PatNum = 0 }) => ({ PatNum, AgeYears: 40, AgeMonths: 0, IsMerged: PatNum === 3 })),
    Balances: [
      { PatNum: 1, Balance: 1234.5 },
      { PatNum: 2, Balance: 10.1 },
      { PatNum: 3, Balance: 0 },
    ],
    Aging: {
      PatNum: 1,
      Guarantor: 1,
      DateAsOf: day,
      Bal0To30: 1244.6,
      Bal31To60: 0,
      Bal61To90: 0,
      BalOver90: 0,
      BalTotal: 1244.6,
      InsEst: 80.1,
      InsWriteOffEst: 0.2,
      EstBal: 1164.3,
      PatEstBal: 1154.2,
      Unearned: 25,
    },
    Entries: [],
    EntriesNext: null,
    ETags: [],
    Covers: { PatNums: all.map(({ PatNum = 0 }) => PatNum) },
    ...more,
  };
}
