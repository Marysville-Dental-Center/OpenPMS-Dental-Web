// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { row, run } from "./invented";
import * as list from "./list";
import * as options from "./options";
import * as runs from "./run";

const today = "2026-12-31";

test("what waits is shown whole, what was sent begins with today", () => {
  expect(list.queryOf(list.firstFilter)).toEqual({ IsSent: false, Order: "BillingType", Limit: 1000 });
  expect(list.queryOf(list.withView(list.firstFilter, true, today), 1000)).toEqual({
    IsSent: true,
    DateFrom: today,
    DateTo: today,
    Order: "BillingType",
    Limit: 1000,
    Offset: 1000,
  });
});

test("a row has its name and what is due, and the sums say how they go", () => {
  expect(list.nameText(row(1, { MiddleI: "B", Preferred: "Jo" }))).toBe("Demo, 'Jo' Jay B");
  expect(list.nameText(row(1, { PatNum: 77, LName: "", FName: "", MiddleI: "", Preferred: "" }))).toBe(
    "No patient (77)",
  );
  expect(list.dueCents(row(1), true)).toBe(21_240);
  expect(list.dueCents(row(1), false)).toBeNull();
  const rows = [row(1), row(2, { Mode_: "InPerson" }), row(3, { Mode_: "Email", InsEst: 0, BalTotal: 0.1 })];
  expect(list.sumsOf(rows, true)).toEqual({ count: 3, electronic: 0, mail: 2, email: 1, due: 42_490 });
});

test("marked ones go, or all; and one about chosen entries is edited alone", () => {
  const rows = [row(1), row(2, { LimitedCustomFamily: "Patient" })];
  expect(list.chosenOf(rows, new Set([2])).map((one) => one.StatementNum)).toEqual([2]);
  expect(list.chosenOf(rows, new Set())).toHaveLength(2);
  expect(list.manyOf(rows)).toEqual({ rows: [rows[0]], skipped: 1 });
  expect(list.partsOf([1, 2, 2, 3], 2)).toEqual([[1, 2], [3]]);
});

test("before all unsent ones are deleted it says what waits at the printer", () => {
  const batch = {
    MailingNum: 1,
    RunNum: 1,
    State: "Waiting",
    StatementNums: [1, 9],
    Pages: 2,
    DateTimeCreated: "",
  } as const;
  const batches = [{ ...batch, StatementNums: [1, 9] }];
  expect(list.countInBatches(batches, [1, 2])).toBe(1);
  expect(list.deleteText(2, 0)).toBe("2 unsent statements are deleted. What was sent stays.");
  expect(list.deleteText(2, 1)).toContain("Waiting in Print Batches to be printed: 1.");
  expect(list.deleteText(1, null)).toContain("could not be read now");
});

const prefs: Record<string, string> = {
  BillingSelectBillingTypes: "631,999",
  BillingAgeOfAccount: "60",
  BillingExcludeLessThan: "5",
  BillingExcludeNegative: "1",
  BillingExcludeInsPending: "1",
  BillingDaysExcludeInsPending: "30",
  BillingDefaultsLastDays: "45",
  BillingDefaultsIntermingle: "1",
  BillingDefaultsNote: "Thank you.",
};
const practice = (name: string): string => prefs[name] ?? "";
const known = { billingTypes: [631, 632], filingCodes: [7] };
const first = options.firstOptions(practice, known, today);

test("the page opens with the practice's defaults", () => {
  expect(options.bodyOf(first)).toMatchObject({
    BillingTypes: [631],
    AgeOfAccount: "Over60",
    LastStatementBefore: "2026-11-30",
    ExcludeLessThan: 5,
    ExcludeNegative: true,
    ExcludeInsPending: true,
    DaysInsPendingExclude: 30,
    InsFilingCodes: "None",
    DateRangeFrom: "2026-11-16",
    DateRangeTo: today,
    Intermingled: true,
    Note: "Thank you.",
  });
  expect(options.daysChosen(first, today)).toBe(45);
});

test("one chosen clinic has its own defaults, and several may each have theirs", () => {
  const rows = [{ ClinicNum: 2, PrefName: "BillingDefaultsNote", ValueString: "From the north." }];
  expect(options.prefOfClinic(practice, rows, [2])("BillingDefaultsNote")).toBe("From the north.");
  expect(options.prefOfClinic(practice, rows, [2])("BillingAgeOfAccount")).toBe("60");
  expect(options.prefOfClinic(practice, rows, [2, 3])("BillingDefaultsNote")).toBe("Thank you.");
  const body = options.bodyOf({ ...first, clinics: [2, 3], isByClinic: true });
  expect(body).toMatchObject({ UseClinicDefaults: true, Note: null });
  expect(options.bodyOf({ ...first, clinics: [2], isByClinic: true })).toMatchObject({ UseClinicDefaults: false });
});

test("Save As Default sends only what changed, and with each the value that was there", () => {
  const stored = Object.entries(prefs).map(([PrefName, ValueString]) => ({ PrefName, ValueString }));
  const all = options.defaultsToSave(first, stored);
  // Of what is stored only the type that there isn't any more goes; the others have no row yet.
  const types = { PrefName: "BillingSelectBillingTypes", ValueString: "631", ValueOld: "631,999" };
  expect(all.filter(({ ValueOld }) => ValueOld !== null)).toEqual([types]);
  const full = [...all, ...stored];
  expect(options.defaultsToSave(first, full)).toEqual([]);
  const changed = { ...first, age: "Over90" as const, lessThan: "7.50", billingTypes: new Set([632, 631]) };
  expect(options.defaultsToSave(changed, full)).toEqual([
    { PrefName: "BillingSelectBillingTypes", ValueString: "632,631", ValueOld: "631" },
    { PrefName: "BillingAgeOfAccount", ValueString: "90", ValueOld: "60" },
    { PrefName: "BillingExcludeLessThan", ValueString: "7.5", ValueOld: "5" },
  ]);
});

test("a clinic gets values of its own, and no message while it is the practice's", () => {
  const stored = Object.entries(prefs).map(([PrefName, ValueString]) => ({ PrefName, ValueString }));
  const own = [{ PrefName: "BillingAgeOfAccount", ValueString: "60" }];
  const items = options.defaultsToSave({ ...first, age: "Over30" }, stored, own);
  const find = (name: string) => items.find(({ PrefName }) => PrefName === name);
  expect(find("BillingAgeOfAccount")).toEqual({ PrefName: "BillingAgeOfAccount", ValueString: "30", ValueOld: "60" });
  expect(find("BillingIncludeChanged")?.ValueOld).toBeNull();
  expect(find("BillingDefaultsNote")).toBeUndefined();
  expect(find("BillingShowTransSinceBalZero")).toBeDefined();
  expect(find("BillingDefaultServiceDateView")).toBeUndefined();
  expect([[], [0], [3], [3, 4]].map(options.defaultsOf)).toEqual([null, null, 3, undefined]);
});

test("who stands on one statement is one choice, and days and since zero exclude each other", () => {
  const alone = options.together(first, "singlePatient", true);
  expect([alone.intermingled, alone.singlePatient]).toEqual([false, true]);
  expect(options.together(alone, "superFamily", true).singlePatient).toBe(false);
  const all = options.lastDays({ ...first, sinceZero: true }, today, null);
  expect([all.from, all.sinceZero]).toEqual([null, false]);
  expect(options.daysChosen(all, today)).toBeNull();
  expect(options.daysChosen({ ...first, sinceZero: true }, today)).toBeUndefined();
});

test("what can't be read is said at its field", () => {
  expect(options.faultOf(first)).toBeNull();
  expect(options.faultOf({ ...first, lessThan: "x" })?.field).toBe("lessThan");
  expect(options.faultOf({ ...first, daysInsPending: "-1" })?.field).toBe("daysInsPending");
  const line = options.dunningLine(
    { BillingType: null, AgeAccount: 60, InsIsPending: "No", DunMessage: "Late" },
    () => "",
  );
  expect(line).toMatchObject({ type: "all", aging: "Over 60", insurance: "No", message: "Late", hasEmail: false });
});

test("a run says how far it is, and what it made", () => {
  expect(runs.progressText(run({ State: "Queued", Waiting: "Aging" }))).toBe("Waiting for the run of Aging");
  const sending = run({ State: "Running", Step: "Send", StatementsDone: 3, StatementsTotal: 27 });
  expect(runs.progressText(sending)).toBe("Sending statements: 3 of 27");
  expect(runs.isGoing(sending)).toBe(true);
  expect(runs.failureText(run({ State: "Cancelled", Message: " Stopped " }))).toMatch(/stays done\. Stopped$/);
  const made = run({
    Created: 5,
    CreatedByClinic: [
      { ClinicNum: 2, Created: 0 },
      { ClinicNum: 0, Created: 5 },
    ],
  });
  expect(runs.createdLines(made, null)).toEqual(["Statements created: 5"]);
  expect(runs.createdLines(made, () => "North Side")).toEqual(["Unassigned: 5", "North Side: none"]);
  expect(runs.createdLines(run(), null)).toEqual([]);
});

test("what was not sent says why, by the way it should have gone", () => {
  expect(runs.reasonText("NoAddress", "Email")).toBe("No email address");
  expect(runs.reasonText("ChannelUnavailable", "Electronic")).toMatch(/statement service/);
  expect(runs.reasonText("AlreadySent", "Mail")).toMatch(/Print Batches/);
  const parts = [run({ Printed: 2, MailingNum: 8 }), run({ Emailed: 1, MailingNum: 9, State: "Failed" })];
  expect(runs.sumOfRuns(parts)).toMatchObject({
    printed: 2,
    emailed: 1,
    mailings: [8],
    failed: ["The run failed."],
  });
});

test("new email statements go by themselves only when the practice has set that up here", () => {
  expect(runs.emailModeOf("2", true)).toBe("Always");
  expect(runs.emailModeOf("2", false)).toBe("Ask");
  expect(runs.emailModeOf("", true)).toBe("Never");
});
