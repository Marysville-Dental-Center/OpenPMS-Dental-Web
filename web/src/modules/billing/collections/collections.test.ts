// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ApiError } from "../../../api/client";
import * as accounts from "./accounts";
import * as sending from "./sending";

const today = "2026-12-31";
const types = accounts.billingTypesOf([
  { num: 1, name: "Standard", value: "" },
  { num: 2, name: "At the agency", value: "c" },
  { num: 3, name: "Never", value: "CE" },
]);
const account = (PatNum: number, more: Partial<accounts.Account> = {}): accounts.Account => ({
  PatNum,
  LName: "Blank",
  FName: "Otto",
  MiddleI: "",
  Preferred: "",
  ClinicNum: null,
  PriProv: 21,
  BillingType: 1,
  Bal_0_30: 0,
  Bal_31_60: 0,
  Bal_61_90: 0,
  BalOver90: 100,
  BalTotal: 100,
  InsEst: 0,
  PayPlanDue: 0,
  DateLastPay: "2026-08-01",
  DateLastProc: null,
  DateBalBegan: "2026-08-01",
  HasInsPending: false,
  HasUnreceivedClaim: false,
  HasUnsentProcs: false,
  HasAddress: true,
  IsAdult: true,
  LastTransType: null,
  LastTransDateTime: null,
  LastStatusType: null,
  LastStatusDateTime: null,
  DateTimeSuspended: null,
  ServiceType: null,
  ...more,
});
const prefs: Record<string, string> = {
  ArManagerUnsentAgeOfAccount: "90",
  ArManagerUnsentMinBal: "25.00",
  ArManagerUnsentDaysSinceLastPay: "90",
  ArManagerExcludeBadAddresses: "1",
  ArManagerBillingTypes: "1,77",
  ArManagerLastTransTypes: "PL,SS",
};
const pref = (name: string) => prefs[name] ?? "";
const filters = accounts.filtersFrom(pref, new Set([1]));

test("the billing type says in which list an account stands", () => {
  const of = (BillingType: number | null) => accounts.tabOf(account(1, { BillingType }), types);
  expect([1, 2, 3, null].map(of)).toEqual(["unsent", "sent", "excluded", "unsent"]);
  expect(types.others).toHaveLength(1);
  // Without such a billing type no account counts as sent, also not one without any.
  const none = accounts.billingTypesOf([]);
  expect(accounts.tabOf(account(1, { BillingType: null }), none)).toBe("unsent");
});

test("the practice's defaults filter the lists", () => {
  const { unsent, sent } = filters;
  expect(unsent).toMatchObject({ age: "90", minBal: 2500, days: 90 });
  expect([[...unsent.billingTypes], [...sent.transTypes], [...unsent.excludes]]).toEqual([[1], ["PL"], ["badAddress"]]);
  const shows = (more: Partial<accounts.Account>) => accounts.isShown(account(1, more), unsent, "unsent", today);
  expect(shows({})).toBe(true);
  expect(shows({ InsEst: 75.01 })).toBe(false);
  expect(shows({ InsEst: 75 })).toBe(true);
  // 90 days before is October 2: a payment on that day is too new.
  expect(shows({ DateLastPay: "2026-10-02" })).toBe(false);
  expect(shows({ DateLastPay: "2026-10-01" })).toBe(true);
  expect(shows({ DateLastPay: null })).toBe(true);
  expect(shows({ BalOver90: 0, Bal_61_90: 100 })).toBe(false);
  expect(shows({ HasAddress: false })).toBe(false);
  expect(shows({ BillingType: 9 })).toBe(false);
  const at = (LastTransType: string | null) => accounts.isShown(account(1, { LastTransType }), sent, "sent", today);
  expect([at("PL"), at("PP"), at(null)]).toEqual([true, false, true]);
});

test("only changed defaults are saved", () => {
  const rows = Object.entries(prefs).map(([PrefName, ValueString]) => ({ PrefName, ValueString }));
  const old = { ...filters, unsent: { ...filters.unsent, minBal: 5000 } };
  const changed = accounts.defaultsToSave(old, rows).filter(({ ValueOld }) => ValueOld !== null);
  expect(changed).toEqual([
    { PrefName: "ArManagerUnsentMinBal", ValueString: "50", ValueOld: "25.00" },
    { PrefName: "ArManagerBillingTypes", ValueString: "1", ValueOld: "1,77" },
    { PrefName: "ArManagerLastTransTypes", ValueString: "PL", ValueOld: "PL,SS" },
  ]);
});

test("a clinic without services of its own has the practice's", () => {
  const property = (ClinicNum: number | null, PropertyValue: string) => ({
    ProgramNum: 7,
    PropertyDesc: "SelectedServices",
    PropertyValue,
    ClinicNum,
  });
  const served = sending.servedOf([property(null, "0,1"), property(2, "2"), property(3, "")], 7, true);
  expect([...served(2)]).toEqual(["ProfessionalCollections"]);
  expect([...served(3)]).toEqual([]);
  expect([...served(4)]).toEqual(["Accelerator", "ProfitRecovery"]);
  expect([...sending.servedOf([property(2, "2")], 7, false)(2)]).toEqual([]);
});

test("what the agency doesn't take is left out once, with its reason; old and empty ones are asked about", () => {
  const all = [
    account(1),
    account(2, { IsAdult: false, HasAddress: false }),
    account(3, { HasAddress: false }),
    account(4, { ClinicNum: 5, IsAdult: false }),
  ];
  const served: sending.Served = (clinic) => new Set(clinic === 5 ? [] : (["Accelerator"] as const));
  const groups = sending.leftOut(all, "Accelerator", served);
  expect(groups.map(({ accounts: some }) => some.map(({ PatNum }) => PatNum))).toEqual([[4], [2], [3]]);
  expect(sending.leftOutText(groups)).toContain("1 account will not be sent: bad address.");
  const old = (DateBalBegan: string | null, service: accounts.Service) =>
    sending.tooOld([account(1, { DateBalBegan })], service, today).length;
  expect(old("2026-07-04", "Accelerator")).toBe(0);
  expect(old("2026-07-03", "Accelerator")).toBe(1);
  expect(old(null, "Accelerator")).toBe(1);
  expect(old("2026-07-03", "ProfitRecovery")).toBe(0);
  expect(old("2020-01-01", "ProfessionalCollections")).toBe(0);
  expect(sending.notPositive([account(1), account(2, { InsEst: 100 })])).toHaveLength(1);
  expect(sending.sumText([account(1), account(2)])).toBe("2 accounts, $200.00");
});

test("what was sent before is known by the server's answer", () => {
  const error = new ApiError(
    {
      type: "",
      title: "",
      status: 409,
      code: "confirm_required",
      Reason: "sent_before",
      Accounts: [
        { PatNum: 1, SentAt: "2026-12-29T10:15:00-08:00", IsUnsettled: true },
        { PatNum: 9, SentAt: "2026-12-29T10:15:00-08:00", IsUnsettled: false },
      ],
    },
    null,
  );
  const before = sending.sentBefore(error, [1, 2]);
  expect(before).toHaveLength(1);
  expect(sending.beforeText(before, () => "Blank, Otto")).toContain("Blank, Otto, sent 12/29/2026 10:15 AM (not known");
  expect(sending.sentBefore(new Error("x"), [1])).toEqual([]);
});

test("after a send each reason stands once", () => {
  const outcome = sending.outcomeOf(
    {
      Items: [
        { PatNum: 1, Sent: true, Note: "The billing type is set later." },
        { PatNum: 2, Sent: false, Reason: "Run aging." },
        { PatNum: 3, Sent: false, Reason: "Run aging." },
      ],
      ClinicProblems: ["North Side: the sign-in was refused.", ""],
    },
    [1, 2, 3, 4],
  );
  expect(outcome).toMatchObject({ sent: 1, notSent: [2, 3, 4] });
  expect(outcome.lines).toEqual([
    "3 accounts not sent to the agency. Send them again.",
    "Run aging. (2 accounts)",
    "North Side: the sign-in was refused.",
    "1 account sent, and not to be sent again. The billing type is set later.",
  ]);
});

test("the fields of a message say what they mean", () => {
  const meaning = (name: string, value: string | null) => sending.meaningOf(name, value, accounts.transText);
  expect(meaning("TRANSACTION TYPE", "SS")).toBe("Suspend");
  expect(meaning("PATIENTDOB", "03141979")).toBe("03/14/1979");
  expect(meaning("SERVICECODE", "1")).toBe("Diplomatic");
  expect(meaning("PATIENTTYPE", "3")).toBe("Child");
  expect(meaning("PATIENTDOB", null)).toBe("");
});

test("the practice's columns go before the usual ones", () => {
  expect(accounts.fieldsOf("sent", []).map(({ name }) => name)).toContain("Service Type");
  const own = [
    { InternalName: "Total", Description: "All", ItemOrder: 1, Category: "ArManagerSentGrid" },
    { InternalName: "Guarantor", Description: "", ItemOrder: 0, Category: "ArManagerSentGrid" },
  ];
  expect(accounts.fieldsOf("sent", own)).toEqual([
    { name: "Guarantor", head: "Guarantor" },
    { name: "Total", head: "All" },
  ]);
});
