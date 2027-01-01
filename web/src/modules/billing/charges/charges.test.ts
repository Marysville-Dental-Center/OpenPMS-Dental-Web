// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import * as forms from "./forms";
import * as rules from "./run";

const today = "2026-12-31";
const prefs: Record<string, string> = {
  BillingChargeOrFinanceIsDefault: "Finance",
  FinanceChargeLastRun: "2026-12-01",
  BillingChargeLastRun: "0001-01-01",
  FinanceChargeAPR: "18",
  FinanceChargeAtLeast: "2",
  FinanceChargeOnlyIfOver: "",
  BillingChargeAmount: "5.5",
  BillingExcludeInsPending: "1",
  BillingDaysExcludeInsPending: "30",
  LateChargeDefaultBillingTypes: "1,9",
  LateChargePercent: "2",
  LateChargeMin: "2.00",
  LateChargeMax: "25.00",
  LateChargeDateRangeStart: "60",
  LateChargeDateRangeEnd: "30",
  LateChargeExcludeBalancesLessThan: "5.00",
};
const pref = (name: string) => prefs[name] ?? "";
const finance = forms.firstFinance(pref, [1, 2], today);
const late = forms.firstLate(pref, new Set([1, 2]), today);

test("finance charges begin with the practice's settings, and send only what belongs to their kind", () => {
  expect(finance).toMatchObject({ kind: "Finance", age: "Over90", isCompound: true, notBilledSince: "2026-12-01" });
  expect(forms.financeBody(finance)).toMatchObject({ APR: 18, AtLeast: 2, OnlyIfOver: 0, DaysInsPendingExclude: 30 });
  const billing = forms.financeBody({ ...finance, kind: "Billing", excludeInsPending: false });
  expect(billing).toMatchObject({ BillingChargeAmount: 5.5, DaysInsPendingExclude: 0 });
  expect(billing).not.toHaveProperty("APR");
  // One that never ran has no day.
  expect(forms.lastRun(pref, "Billing")).toBeNull();
});

test("what keeps finance charges from running", () => {
  const fault = (more: Partial<forms.FinanceForm>, later = false) =>
    forms.financeFault({ ...finance, ...more }, today, later);
  expect(fault({})).toBeNull();
  expect(fault({ apr: "101" })).toMatch(/data entry/);
  expect(fault({ apr: "x" })).toMatch(/data entry/);
  expect(fault({ apr: "x", kind: "Billing" })).toBeNull();
  expect(fault({ date: null })).toMatch(/data entry/);
  expect(fault({ date: "2027-01-01" })).toMatch(/future/);
  expect(fault({ date: "2027-01-01" }, true)).toBeNull();
  expect(fault({ billingTypes: new Set() })).toMatch(/billing type/);
});

test("the last question says the settings, and that the count is not known yet", () => {
  const typeOf = (num: number) => `Type ${num}`;
  const text = forms.financeText({ ...finance, billingTypes: new Set([1]) }, typeOf, 2);
  expect(text).toContain("18% APR, dated 12/31/2026, on balances over 90 days, for Type 1.");
  expect(text).toContain("How many accounts and how much is shown only after the run.");
  expect(forms.financeText(finance, typeOf, 2)).toContain("all billing types");
  expect(forms.lateText(late, typeOf)).toContain(
    "2% of what is due, $2.00 to $25.00 each, dated 12/31/2026, for statements sent 30 to 60 days ago",
  );
  expect(forms.lateText({ ...late, percent: "" }, typeOf)).toContain("$2.00 each");
});

test("late charges need all but the percentage", () => {
  const fault = (more: Partial<forms.LateForm>) => forms.lateFault({ ...late, ...more }, today, false);
  expect([...late.billingTypes]).toEqual([1]);
  expect(fault({})).toBeNull();
  expect(fault({ percent: "" })).toBeNull();
  expect(fault({ percent: "1.5" })).toMatch(/data entry/);
  expect(fault({ min: null })).toMatch(/must be filled/);
  expect(fault({ lessThan: 0 })).toMatch(/data entry/);
  expect(fault({ from: "" })).toMatch(/must be filled/);
  expect(fault({ min: 0, max: 0 })).toMatch(/less than or equal to zero/);
  expect(fault({ min: 3000 })).toMatch(/greater than or equal/);
});

test("an empty default stays empty, and only what changed is saved", () => {
  const rows = Object.entries(prefs).map(([PrefName, ValueString]) => ({ PrefName, ValueString }));
  const made = forms.lateDefaults({ ...late, percent: "", min: 200, max: 3000 }, rows);
  const items = "items" in made ? made.items : [];
  expect(items.filter(({ ValueOld }) => ValueOld !== null)).toEqual([
    { PrefName: "LateChargeDefaultBillingTypes", ValueString: "1", ValueOld: "1,9" },
    { PrefName: "LateChargePercent", ValueString: "", ValueOld: "2" },
    { PrefName: "LateChargeMax", ValueString: "30.00", ValueOld: "25.00" },
  ]);
});

test("a new amount for many needs a code and two amounts", () => {
  const fault = (more: Partial<forms.ManyForm>) =>
    forms.manyFault({ ...forms.firstMany, code: "EX003", old: 3200, next: 3400, ...more }, (code) => code === "EX003");
  expect(fault({})).toBeNull();
  expect(fault({ code: "EX9" })).toMatch(/valid Procedure Code/);
  expect(fault({ next: null })).toMatch(/both/);
  expect(fault({ next: -100 })).toMatch(/greater than zero/);
  expect(fault({ next: 3200 })).toMatch(/cannot be the same/);
});

const run = (more: Partial<rules.Run>): rules.Run => ({
  RunNum: 5,
  JobNum: 1,
  JobType: "FinanceCharges",
  Kind: "Finance",
  ChargeDate: "2026-12-01",
  State: "Succeeded",
  Total: 90,
  Done: 90,
  ...more,
});

test("a run says what it did, and whether somebody has to do something", () => {
  const done = run({ AdjustmentsMade: 88, AdjustmentsTotal: 310.5 });
  expect(rules.firstText(done)).toBe("The finance charges of 12/01/2026 were made.");
  expect(rules.linesOf(done)).toEqual(["Charges made: 88, $310.50."]);
  expect(rules.isUnfinished(done)).toBe(false);
  // Balances that the server still works out are nobody's task.
  const aging = run({ Failed: 1, Failures: [{ PatNum: 1, Code: "aging_unfinished", Reason: "" }] });
  expect(rules.isUnfinished(aging)).toBe(false);
  expect(rules.linesOf(aging)[1]).toMatch(/balances of these accounts, by itself: 1/);
  expect(rules.rowsOf(aging)).toEqual([]);
  const stopped = run({ State: "Cancelled", CanContinue: true, AdjustmentsMade: 2 });
  expect([rules.canGoOn(stopped), rules.canUndo(stopped)]).toEqual([true, true]);
  expect(rules.linesOf(stopped).join(" ")).toMatch(/stopped before its end.*Go On makes/);
  const gone = run({ State: "Failed", CanContinue: false });
  expect([rules.canGoOn(gone), rules.canUndo(gone), rules.isUnfinished(gone)]).toEqual([false, false, true]);
});

test("an undo that did not get to its end is done again, and what stays says why", () => {
  const undo = run({ IsUndo: true, State: "Failed", AdjustmentsDeleted: 3, SkippedPatNums: [440] });
  expect(rules.firstText(undo)).toMatch(/were not all deleted/);
  expect([rules.canGoOn(undo), rules.canUndo(undo)]).toEqual([false, true]);
  expect(rules.rowsOf(undo)[0]).toMatchObject({ PatNum: 440, why: expect.stringContaining("payment plan") });
});

test("the run that stands in the way is known from the refusal, the others from the alerts", () => {
  const problem = { type: "", title: "", status: 409, code: "run_stopped" };
  const references = [{ kind: "WorkflowRun" as never, num: 40, text: "run 40" }];
  expect(rules.stoppedRun({ ...problem, references })).toBe(40);
  expect(rules.stoppedRun({ ...problem, code: "run_in_progress", references })).toBeNull();
  const alert = (Code: string) => ({ Code }) as Parameters<typeof rules.stoppedRuns>[0][number];
  expect(rules.stoppedRuns([alert("charges_stopped.40"), alert("other.3")])).toEqual([40]);
});

test("the file of changed amounts has what was asked for, and whose were changed", () => {
  const form = { ...forms.firstMany, code: "EX004", old: 5000, next: 5500, which: "Both" as const };
  const lines = forms
    .manyFile(form, [
      { PatNum: 912, IsEnabled: true, name: "Demo, Ines" },
      { PatNum: 655, IsEnabled: false, name: "Test, Ben" },
    ])
    .split("\r\n");
  expect(lines).toContain("New Charge Amount:\t55.00");
  expect(lines).toContain("Start Date:\t\tAll");
  expect(lines).toContain("PatNum: 912, Is Enabled: True,\tPatient: Demo, Ines");
  expect(lines).toContain("Total Enabled Updated: 1\tTotal Disabled Updated: 1");
});

test("a run of repeating charges says once what it did, and what the server adds to it", () => {
  const run = { State: "Succeeded", ProceduresAdded: 1, ClaimsAdded: 0 } as rules.Run;
  const added = "1 procedures added. 0 claims added.";
  expect(rules.repeatingLines({ ...run, Message: added })).toEqual([added]);
  expect(rules.repeatingLines({ ...run, Message: "Aging is still running." })).toEqual([
    added,
    "Aging is still running.",
  ]);
});
