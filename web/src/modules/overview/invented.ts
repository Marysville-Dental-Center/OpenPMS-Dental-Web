// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: answers of the API with invented people, codes, names and amounts.
import type { Schemas } from "../../api/types";
import type { Account, Commlog, Entry, FormsDue, Insurance, Task, Times, Visit, Visits } from "./answers";
import { type Lists, listsOf } from "./lists";
import type { Zone } from "./words";

export const today = "2026-12-31";
/** The practice stands eight hours behind UTC. */
export const zone: Zone = (at) => {
  const there = new Date(at - 8 * 3_600_000).toISOString();
  return { day: there.slice(0, 10), minutes: Number(there.slice(11, 13)) * 60 + Number(there.slice(14, 16)) };
};

const def = (DefNum: number, Category: string, ItemName: string) => ({
  DefNum,
  Category,
  ItemName,
  ItemOrder: DefNum,
  ItemValue: "",
  ItemColor: -1,
  IsHidden: false,
});

const rows = (prefs: Readonly<Record<string, string>>) => ({
  Carriers: [{ CarrierNum: 41, CarrierName: "Sample Insurance" }],
  Defs: [
    def(21, "ApptConfirmed", "Arrived"),
    def(22, "ApptConfirmed", "Called"),
    def(31, "PaymentTypes", "Check"),
    def(32, "AdjTypes", "Courtesy"),
    def(33, "CommLogTypes", "Insurance"),
  ],
  Operatories: [{ OperatoryNum: 2, OpName: "Room 2", Abbrev: "Op 2" }],
  Prefs: Object.entries({ AppointmentTimeArrivedTrigger: "21", ...prefs }).map(([PrefName, ValueString]) => ({
    PrefName,
    ValueString,
  })),
  ProcedureCodes: [
    { CodeNum: 1, ProcCode: "EX001", Descript: "Sample filling", LaymanTerm: "Filling" },
    { CodeNum: 2, ProcCode: "EX002", Descript: "Sample crown", LaymanTerm: "" },
  ],
  Providers: [
    { ProvNum: 7, Abbr: "Dr. Example" },
    { ProvNum: 8, Abbr: "R. Muster" },
  ],
  Userods: [{ UserNum: 3, UserName: "Front Desk" }],
});

export const listsAnswer = (prefs: Readonly<Record<string, string>> = {}): Schemas["ReferenceLists"] => ({
  Items: Object.entries(rows(prefs)).map(([Name, Rows]) => ({
    Name: Name as Schemas["ReferenceListName"],
    Version: "1",
    Rows,
  })),
  ServerDateTime: "2026-12-31T18:00:00Z",
});

export const listsFor = (prefs: Readonly<Record<string, string>> = {}): Lists =>
  listsOf(rows(prefs) as unknown as Parameters<typeof listsOf>[0]);

export const visit = (AptNum: number, more: Partial<Visit> = {}): Visit => ({
  AptNum,
  ETag: "1",
  AptStatus: "Scheduled",
  UnschedStatus: null,
  AptDateTime: "2026-12-31T09:00:00-08:00",
  Pattern: "XXXXXX",
  ProvNum: 7,
  ProvHyg: null,
  IsHygiene: false,
  ClinicNum: null,
  Op: 2,
  NextAptNum: null,
  ItemOrderPlanned: 0,
  ProcDescript: "Crown, #14",
  Note: "",
  ...more,
});

type Member = Visits["Family"][number];
export const member = (PatNum: number, FName: string, more: Partial<Member> = {}): Member => ({
  PatNum,
  LName: "Demo",
  FName,
  MiddleI: "",
  Preferred: "",
  Position: "Single",
  Gender: "Unknown",
  AgeYears: 47,
  Recall: null,
  ...more,
});

export const visitsAnswer = (Items: readonly Visit[], more: Partial<Visits> = {}): Visits => ({
  Items: [...Items],
  Undated: [],
  Patient: {
    PatNum: 912,
    LName: "Demo",
    FName: "Ines",
    MiddleI: "",
    Preferred: "",
    PatStatus: "Patient",
    ApptModNote: "",
    PlannedIsDone: false,
    AskToArriveEarly: 0,
    PriProv: 7,
    SecProv: null,
    ClinicNum: null,
    DateFirstVisit: null,
    HasCompletedProcedures: true,
    IsScheduleRestricted: false,
    MergedInto: [],
  },
  Family: [member(911, "Jon", { AgeYears: 49 }), member(912, "Ines")],
  FamFinUrgNote: "",
  Covers: { PatNums: [911, 912] },
  ...more,
});

export const timesAnswer = (AptNum: number, more: Partial<Times> = {}): Times => ({ AptNum, Confirmed: 22, ...more });

export const entry = (Type: Entry["Type"], day: string, more: Partial<Entry> = {}): Entry => ({
  Type,
  PatNum: 912,
  Date: day,
  Balance: 0,
  ...more,
});

export const accountAnswer = (Entries: readonly Entry[], more: Partial<Account> = {}): Account => ({
  PatNum: 912,
  IsFamily: false,
  Aging: {
    PatNum: 912,
    Guarantor: 911,
    DateAsOf: today,
    Bal0To30: 318.9,
    Bal31To60: 0,
    Bal61To90: 0,
    BalOver90: 0,
    BalTotal: 318.9,
    InsEst: 127.4,
    InsWriteOffEst: 0,
    EstBal: 191.5,
    PatEstBal: 85,
    Unearned: 0,
  },
  Balances: [
    { PatNum: 911, Balance: 106.5 },
    { PatNum: 912, Balance: 212.4 },
  ],
  InsEstimates: [pending(912, 100.1, 27.3)],
  Entries: [...Entries],
  CommLog: [],
  DiscountPlanSub: null,
  DiscountPlan: null,
  ETags: [],
  Covers: { PatNums: [911, 912] },
  ...more,
});

export const pending = (PatNum: number, InsPayEst: number, WriteOff: number) => ({
  ClaimProcNum: PatNum,
  ClaimNum: 1,
  PatNum,
  ProcNum: 1,
  CodeNum: 1,
  DateService: today,
  InsPayEst,
  WriteOff,
  IsClaimSent: true,
});

type Covered = Insurance["Items"][number];
export const covered = (Ordinal: number, more: Partial<Covered> = {}): Covered => ({
  PatPlan: { PatPlanNum: 30 + Ordinal, Ordinal, IsPending: false },
  InsSub: { InsSubNum: 120 + Ordinal },
  InsPlan: { PlanNum: 20 + Ordinal, GroupName: "Sample PPO" },
  Carrier: { CarrierNum: 41, CarrierName: "Sample Insurance" },
  IsTerminated: false,
  AnnualMax: 1500,
  Remaining: 1177.4,
  RemainingAfterPending: 1050,
  Deductible: 50,
  DeductibleRemaining: 0,
  ...more,
});
export const insuranceAnswer = (...Items: readonly Covered[]): Insurance => ({ PatNum: 912, Items: [...Items] });

export const commlog = (CommlogNum: number, CommDateTime: string, more: Partial<Commlog> = {}): Commlog => ({
  CommlogNum,
  PatNum: 912,
  CommDateTime,
  CommType: null,
  Note: "",
  Mode_: "None",
  SentOrReceived: "Neither",
  UserNum: 3,
  ...more,
});

export const formsAnswer = (...Items: FormsDue["Items"]): FormsDue => ({
  PatNum: 912,
  Items,
  ServerDateTime: "2026-12-31T18:00:00Z",
});

export const task = (TaskNum: number, more: Partial<Task> = {}): Task => ({
  TaskNum,
  Descript: "Copy the new insurance card",
  TaskStatus: "New",
  ObjectType: "Patient",
  KeyNum: 912,
  UserNum: 3,
  DateTimeEntry: "2026-12-31T08:52:00-08:00",
  DescriptOverride: "",
  ...more,
});
