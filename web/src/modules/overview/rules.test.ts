// SPDX-License-Identifier: AGPL-3.0-or-later
// What each card says, from made-up answers.
import { expect, test } from "vitest";
import { fromAccount, fromCommlogs, fromCommunications, fromVisits, type Happening, shownOf, sorted } from "./activity";
import {
  accountAnswer,
  commlog,
  covered,
  entry,
  formsAnswer,
  insuranceAnswer,
  listsFor,
  member,
  pending,
  task,
  timesAnswer,
  today,
  visit,
  visitsAnswer,
  zone,
} from "./invented";
import { balanceFacts, coverageFacts, discountPlanOf } from "./money";
import { formsToDo, tasksToDo } from "./todo";
import { familyFacts, labFacts, nextOf, statusFacts, visitFacts } from "./visit";
import { firstLine, momentOf, visitWords, wholeDollars } from "./words";

const lists = listsFor();
const titles = (rows: readonly Happening[]) => rows.map(({ title }) => title);

// ---- Words ---------------------------------------------------------------------------------------------------------------------------

test("a time is the practice's, whatever zone it is written in, and midnight is no time", () => {
  expect(momentOf("2026-12-31T08:52:00-08:00", zone)).toEqual({ day: today, minutes: 532 });
  // Evening in the practice is the next day in UTC.
  expect(momentOf("2027-01-01T03:30:00Z", zone)).toEqual({ day: today, minutes: 19 * 60 + 30 });
  expect(momentOf("2026-12-31T00:00:00-08:00", zone)).toEqual({ day: today, minutes: null });
  expect(momentOf(null, zone)).toBeNull();
});

test("days, times and amounts in words", () => {
  expect(visitWords({ day: today, minutes: 540 }, today)).toBe("Today, 9:00 AM");
  expect(visitWords({ day: "2027-01-01", minutes: 540 }, today)).toBe("Tomorrow, 9:00 AM");
  expect(visitWords({ day: "2027-01-12", minutes: null }, today)).toBe("Tue, Jan 12");
  expect([1500, 212.5].map(wholeDollars)).toEqual(["$1,500", "$212.50"]);
  expect(firstLine("\r\n  \r\n  Called. \r\nNo answer")).toBe("Called.");
});

// ---- Next visit ----------------------------------------------------------------------------------------------------------------------

test("the next visit is the first scheduled one from today on, also when its hour has passed", () => {
  const visits = visitsAnswer([
    visit(1, { AptDateTime: "2026-12-30T09:00:00-08:00" }),
    visit(2, { AptDateTime: "2026-12-31T07:00:00-08:00", AptStatus: "Complete" }),
    visit(3, { AptDateTime: "2027-02-01T07:00:00-08:00" }),
    visit(4, { AptDateTime: "2026-12-31T08:00:00-08:00" }),
    visit(5, { AptDateTime: null, AptStatus: "Planned" }),
  ]);
  expect(nextOf(visits, today)?.AptNum).toBe(4);
  expect(visitFacts(visits, lists, today, zone).next).toEqual({
    AptNum: 4,
    when: "Today, 8:00 AM",
    about: "Crown, #14 · Dr. Example · Op 2",
  });
  expect(visitFacts(visitsAnswer([]), lists, today, zone).next).toBeNull();
});

test("at a hygiene visit the hygienist stands first", () => {
  const visits = visitsAnswer([visit(1, { IsHygiene: true, ProvHyg: 8 })]);
  expect(visitFacts(visits, lists, today, zone).next?.about).toContain("R. Muster (Dr. Example)");
});

test("what waits for a time is counted, and a planned visit whose work is done is not", () => {
  const planned = (ProcStatus: "TP" | "C") =>
    visit(1, { AptStatus: "Planned", AptDateTime: null, Procedures: [{ ProcNum: 1, ProcStatus }] });
  const visits = visitsAnswer([planned("TP"), planned("C"), visit(3, { AptStatus: "UnschedList" })], {
    Undated: [visit(4, { AptStatus: "UnschedList", AptDateTime: null })],
  });
  expect(visitFacts(visits, lists, today, zone)).toMatchObject({ unscheduled: 2, planned: 1 });
});

test("the recall: due, past, scheduled, disabled", () => {
  const recall = (more: object) => {
    const Recall = { RecallNum: 1, DateDue: "2027-05-12", DateScheduled: null, IsDisabled: false, ...more };
    const { recall: words, isRecallPast } = visitFacts(
      visitsAnswer([], { Family: [member(912, "Ines", { Recall })] }),
      lists,
      today,
      zone,
    );
    return [words, isRecallPast];
  };
  expect(recall({})).toEqual(["Recall due 05/12/2027", false]);
  expect(recall({ DateDue: today })).toEqual(["Recall due 12/31/2026", true]);
  expect(recall({ DateDue: today, DateScheduled: "2027-01-12" })).toEqual([
    "Recall due 12/31/2026, scheduled 01/12/2027",
    false,
  ]);
  expect(recall({ DateDue: today, IsDisabled: true })).toEqual(["Recall disabled", false]);
  expect(recall({ DateDue: null })).toEqual(["", false]);
});

test("the status has the practice's name, with a time only where the practice has tied one to it", () => {
  const DateTimeArrived = "2026-12-31T08:52:00-08:00";
  const status = (Confirmed: number | null, arrived: string | null) =>
    statusFacts(timesAnswer(1, { Confirmed, DateTimeArrived: arrived }), lists, zone);
  expect(status(21, DateTimeArrived)).toEqual({ text: "Arrived 8:52 AM", isWaiting: true });
  expect(status(22, DateTimeArrived)).toEqual({ text: "Called", isWaiting: false });
  expect(status(21, null)).toEqual({ text: "Arrived", isWaiting: true });
  expect(status(null, DateTimeArrived)).toBeNull();
});

test("a lab case says how far it is", () => {
  const at = "2026-12-28T10:00:00-08:00";
  const cases = [
    { DateTimeChecked: at, DateTimeRecd: at },
    { DateTimeRecd: at },
    { DateTimeSent: at, DateTimeDue: "2027-01-04T17:00:00-08:00" },
    {},
  ];
  expect(labFacts(cases).map(({ text, isHere }) => [text, isHere])).toEqual([
    ["Lab Quality Checked", true],
    ["Lab Received", true],
    ["Lab Sent, Due: 01/04/2027", false],
    ["Lab Not Sent", false],
  ]);
});

test("the family without the patient, the guarantor named, a recall that nobody has scheduled marked", () => {
  const Recall = { RecallNum: 1, DateDue: "2026-12-01", DateScheduled: null, IsDisabled: false };
  const family = [
    member(911, "Jay", { AgeYears: 49 }),
    member(912, "Ines", { Recall }),
    member(913, "Leo", { AgeYears: 12, Recall }),
    member(914, "Mia", { AgeYears: null, Recall: { ...Recall, DateScheduled: "2027-01-12" } }),
  ];
  expect(familyFacts(visitsAnswer([], { Family: family }), today)).toEqual([
    { PatNum: 911, name: "Jay Demo", about: "49 · guarantor", isDue: false },
    { PatNum: 913, name: "Leo Demo", about: "12 · due for recall", isDue: true },
    { PatNum: 914, name: "Mia Demo", about: "", isDue: false },
  ]);
  expect(familyFacts(visitsAnswer([], { Family: [member(912, "Ines")] }), today)).toEqual([]);
});

// ---- Balance and insurance -----------------------------------------------------------------------------------------------------------

test("the balance, what the patient pays of it, and what insurance is expected to", () => {
  expect(balanceFacts(accountAnswer([]))).toEqual({
    balance: "$212.40",
    patientPart: "$85.00",
    insurancePending: "$127.40",
    addsUp: true,
    family: "$318.90",
  });
});

test("another member's claims are not the patient's, and amounts that don't come out are marked", () => {
  const facts = balanceFacts(accountAnswer([], { InsEstimates: [pending(911, 127.4, 0)] }));
  expect(facts).toMatchObject({ insurancePending: "", addsUp: false });
  const alone = balanceFacts(accountAnswer([], { Balances: [{ PatNum: 912, Balance: 212.4 }] }));
  expect(alone?.family).toBe("");
});

test("a coverage: what is left after what is pending, and the deductible", () => {
  const [first, second, third] = coverageFacts(
    insuranceAnswer(
      covered(2, { AnnualMax: null, RemainingAfterPending: null, DeductibleRemaining: 12.5 }),
      covered(1),
      covered(3, {
        Carrier: null,
        InsPlan: { GroupName: "Sample PPO", CarrierNum: 9 },
        Deductible: null,
        DeductibleRemaining: null,
        IsTerminated: true,
        InsSub: { DateTerm: "2026-11-30" },
        AnnualMax: 0,
        RemainingAfterPending: 0,
      }),
    ),
  );
  expect(first).toMatchObject({
    order: "Primary",
    name: "Sample Insurance, Sample PPO",
    state: "",
    maximum: { left: "$1,050", of: "$1,500" },
    deductible: "Met",
  });
  expect(first?.maximum?.used).toBeCloseTo(0.3);
  expect(second).toMatchObject({ order: "Secondary", maximum: null, deductible: "$12.50 left" });
  expect(third).toMatchObject({
    name: "Sample PPO",
    state: "Ended 11/30/2026",
    maximum: { used: 1 },
    deductible: null,
  });
});

test("insurance that was begun and never saved is not called Primary", () => {
  const [first] = coverageFacts(
    insuranceAnswer(covered(1, { Carrier: null, InsPlan: { PlanNum: 4, CarrierNum: null } })),
  );
  expect(first).toMatchObject({ order: "", name: "Insurance", state: "Not finished" });
});

test("an answer of an older server without what is left of the deductible says nothing about it", () => {
  const { DeductibleRemaining: _, ...older } = covered(1);
  expect(coverageFacts(insuranceAnswer(older))[0]?.deductible).toBeNull();
  expect(coverageFacts(insuranceAnswer(covered(1, { Deductible: 0 })))[0]?.deductible).toBe("None");
});

test("the discount plan: none, one, one that has ended, and not known", () => {
  const plan = { DiscountPlan: { Description: "Sample plan" } };
  expect(discountPlanOf({ DiscountPlanSub: null, DiscountPlan: null }, today)).toBeNull();
  expect(discountPlanOf({ ...plan, DiscountPlanSub: {} }, today)).toEqual({ name: "Sample plan", state: "" });
  expect(discountPlanOf({ ...plan, DiscountPlanSub: { DateTerm: "2026-12-30" } }, today)?.state).toBe(
    "Ended 12/30/2026",
  );
  expect(discountPlanOf(undefined, today)).toBeUndefined();
});

// ---- Recent activity -----------------------------------------------------------------------------------------------------------------

test("what became of visits, and the times of the one under way", () => {
  const visits = visitsAnswer([
    visit(1, { AptDateTime: "2026-06-01T10:00:00-07:00", AptStatus: "Complete" }),
    visit(2, { AptDateTime: "2026-07-01T10:00:00-07:00", AptStatus: "Broken" }),
    visit(3, { AptDateTime: "2026-08-01T10:00:00-07:00", AptStatus: "PtNote", Note: "Prefers mornings" }),
    visit(4),
  ]);
  const times = timesAnswer(4, { Confirmed: 21, DateTimeArrived: "2026-12-31T08:52:00-08:00" });
  const rows = sorted(fromVisits(visits, times, lists, zone), today);
  expect(rows.map(({ title, kind, at }) => [title, kind, at.day])).toEqual([
    ["Arrived", "Visit", today],
    ["Patient note", "Note", "2026-08-01"],
    ["Broken appointment", "Visit", "2026-07-01"],
    ["Visit", "Visit", "2026-06-01"],
  ]);
  expect(rows[1]?.detail).toBe("Prefers mornings");
});

test("a commlog says how and which way, its type, its first line and who wrote it", () => {
  const at = "2026-12-29T16:10:00-08:00";
  const rows = fromCommlogs(
    [
      commlog(1, at, { Mode_: "Text", SentOrReceived: "Received", Note: "Confirmed.\nSee you Thursday" }),
      commlog(2, at, { Mode_: "Phone", SentOrReceived: "Sent", CommType: 33 }),
      commlog(3, at, { Mode_: "Email", SentOrReceived: "Sent" }),
      commlog(4, at, { CommType: 33, Note: "Card copied" }),
      commlog(5, at),
      commlog(6, at, { Mode_: "InPerson", SentOrReceived: "Received" }),
    ],
    "Ines",
    lists,
    zone,
  );
  expect(rows.map(({ kind, title, detail }) => [kind, title, detail])).toEqual([
    ["Text", "Text from Ines", "Confirmed."],
    ["Call", "Call to Ines", "Insurance"],
    ["Email", "E-mail sent", ""],
    ["Note", "Insurance", "Card copied"],
    ["Note", "Commlog", ""],
    ["Note", "In person", ""],
  ]);
  expect(rows[0]).toMatchObject({ who: "Fran Dummy", at: { day: "2026-12-29", minutes: 970 } });
});

test("e-mails and forms come from the account: not its commlogs, not the family's, not what is hidden there", () => {
  const row = (Type: "Commlog" | "Email" | "Sheet", number: number, more = {}) => ({
    Type,
    Number: number,
    PatNum: 912,
    DateTime: "2026-12-20T10:00:00-08:00",
    Note: "Sample",
    ...more,
  });
  const CommLog = [
    row("Commlog", 1),
    row("Email", 2, { IsUnsent: true }),
    row("Sheet", 3),
    row("Sheet", 4, { PatNum: 911 }),
    row("Email", 5, { HideIn: ["AccountCommLog"] }),
  ];
  expect(titles(fromCommunications(accountAnswer([], { CommLog }), zone))).toEqual(["E-mail (unsent)", "Form"]);
});

test("the work of a day by one provider is one line, with a lab fee in none", () => {
  const proc = (ProcNum: number, CodeNum: number, ToothNum: string, more = {}) =>
    entry("Procedure", "2026-12-17", {
      ProvNum: 7,
      Charge: 100,
      Procedure: { ProcNum, CodeNum, ToothNum, IsSigned: true, ...more },
    });
  const account = accountAnswer([proc(1, 1, "5"), proc(2, 1, "12"), proc(3, 2, "", { ProcNumLab: 2 })]);
  expect(fromAccount(account, lists)).toEqual([
    {
      key: "treatment 2026-12-17 7",
      kind: "Treatment",
      at: { day: "2026-12-17", minutes: null },
      title: "Filling #5, Filling #12",
      detail: "Progress note signed",
      who: "Dr. Example",
    },
  ]);
  const many = accountAnswer([1, 2, 3, 4, 5].map((number) => proc(number, 2, "", { IsSigned: false })));
  expect(fromAccount(many, lists)[0]).toMatchObject({
    title: "Sample crown, Sample crown, Sample crown and 2 more",
    detail: "",
  });
});

test("teeth have the practice's numbers", () => {
  expect(lists.tooth("3")).toBe("#3");
  expect(listsFor({ UseInternationalToothNumbers: "1" }).tooth("3")).toBe("#16");
  expect(lists.tooth("")).toBe("");
});

test("a claim stands on the day it was sent; one that wasn't, on its own day", () => {
  const claim = (ClaimStatus: string, more = {}) =>
    entry("Claim", "2026-12-17", {
      Claim: { ClaimNum: 1, ClaimType: "P", ClaimStatus, CarrierNum: 41, ClaimFee: 440, ...more },
    });
  const say = (one: ReturnType<typeof claim>) => {
    const [row] = fromAccount(accountAnswer([one]), lists);
    return [row?.at.day, row?.title, row?.detail];
  };
  expect(say(claim("S", { DateSent: "2026-12-18" }))).toEqual([
    "2026-12-18",
    "Claim sent",
    "Sample Insurance · $440.00 · waiting for payment",
  ]);
  expect(say(claim("R", { DateSent: "2026-12-18", DateReceived: "2026-12-28" }))[2]).toBe(
    "Sample Insurance · $440.00 · received 12/28/2026",
  );
  expect(say(claim("W"))).toEqual(["2026-12-17", "Claim", "Sample Insurance · $440.00 · waiting to send"]);
  expect(say(claim("S", { ClaimType: "PreAuth" }))[1]).toBe("Preauthorization sent");
});

test("payments, adjustments, statements and payment plans", () => {
  const day = "2026-12-20";
  const account = accountAnswer([
    entry("Payment", day, {
      Credit: 86,
      Payment: { PayNum: 1, PatNum: 911, PayAmt: 100, PayType: 31, CheckNum: "1044", PayNote: "For the crown" },
    }),
    entry("Payment", day, { Credit: 10, Payment: { PayNum: 2, PatNum: 912, PayAmt: 0 } }),
    entry("Claim", day, {
      Claim: { ClaimNum: 9, ClaimType: "P", ClaimStatus: "R", CarrierNum: 41, ClaimFee: 400, DateSent: day },
    }),
    entry("InsPayment", day, { Credit: 400, InsPayment: { ClaimNum: 9, InsPayAmt: 320, WriteOff: 80 } }),
    entry("InsPayment", day, { Credit: 20, InsPayment: { ClaimNum: 9, WriteOff: 20 } }),
    entry("Adjustment", day, { Credit: 15, Adjustment: { AdjNum: 3, AdjType: 32 } }),
    entry("Statement", day, { Statement: { StatementNum: 5, Mode_: "Mail", IsSent: true } }),
    entry("Statement", day, { Statement: { StatementNum: 6, Mode_: "Email", IsInvoice: true } }),
    entry("PayPlanCharge", day, { Charge: 50, PayPlan: { PayPlanNum: 4, PayPlanChargeNum: 7 } }),
    entry("Payment", day, { PatNum: 911, Credit: 5, Payment: { PayNum: 8, PatNum: 911, PayAmt: 5, PayType: 31 } }),
  ]);
  expect(fromAccount(account, lists).map(({ title, detail }) => [title, detail])).toEqual([
    ["Payment $86.00", "Check #1044 · For the crown"],
    ["Claim sent", "Sample Insurance · $400.00 · received"],
    ["Insurance payment $320.00", "Sample Insurance · Writeoff $80.00"],
    ["Insurance: Writeoff $20.00", "Sample Insurance"],
    ["Courtesy -$15.00", ""],
    ["Statement", "by mail"],
    ["Invoice #6", "unsent"],
    ["Payment plan $50.00", ""],
  ]);
});

test("the newest first, a day's times before what has none, nothing of days to come; filters count what is left", () => {
  const row = (key: string, day: string, minutes: number | null, kind: Happening["kind"] = "Note"): Happening => ({
    key,
    kind,
    at: { day, minutes },
    title: key,
    detail: "",
    who: "",
  });
  const rows = sorted(
    [
      row("a", "2026-12-01", null, "Claim"),
      row("b", today, null, "Payment"),
      row("c", today, 500, "Text"),
      row("d", today, 600, "Call"),
      row("e", "2027-01-20", null, "PayPlan"),
      row("f", today, null),
    ],
    today,
  );
  expect(titles(rows)).toEqual(["d", "c", "b", "f", "a"]);
  expect(shownOf(rows, "All", 2)).toEqual({ rows: rows.slice(0, 2), more: 3 });
  expect(titles(shownOf(rows, "Messages", 9).rows)).toEqual(["d", "c"]);
  expect(titles(shownOf(rows, "Money", 9).rows)).toEqual(["b", "a"]);
  expect(shownOf(rows, "Notes", 9)).toMatchObject({ rows: [{ key: "f" }], more: 0 });
});

// ---- To do ---------------------------------------------------------------------------------------------------------------------------

test("forms that are due, in the API's order, with why one can't be filled now", () => {
  const form = (EFormDefNum: number, more = {}) => ({
    EFormDefNum,
    Description: `Form ${EFormDefNum}`,
    IsDue: true,
    Reason: "Interval" as const,
    ...more,
  });
  const rows = formsToDo(
    formsAnswer(
      form(2, { LastCompleted: "2025-12-01T01:00:00Z" }),
      form(1, { OpenFormNum: 44, RequiredBeforeVisit: true }),
      form(3, { Blocked: "guardian_required" }),
      form(4, { IsDue: false, Reason: "UpToDate" }),
    ),
    zone,
  );
  expect(rows.map(({ title, about }) => [title, about])).toEqual([
    ["Form 2", "The last one is of 11/30/2025"],
    ["Form 1", "Begun, not finished · before the visit"],
    ["Form 3", "Not filled yet · a guardian must sign"],
  ]);
});

test("open tasks, the oldest first, reminders for later at the end", () => {
  const rows = tasksToDo(
    [
      task(1),
      task(2, { DateTimeEntry: "2027-01-12T08:00:00-08:00", DescriptOverride: "Ask again" }),
      task(3, { DateTimeEntry: "2026-12-14T08:00:00-08:00", Descript: "\nSecond line counts", UserNum: null }),
      task(4, { TaskStatus: "Done" }),
    ],
    lists,
    today,
    zone,
  );
  expect(rows.map(({ TaskNum, title, about }) => [TaskNum, title, about])).toEqual([
    [3, "Second line counts", "Task Dec 14"],
    [1, "Copy the new insurance card", "Task from Fran Dummy, 8:52 AM"],
    [2, "Ask again", "Task from Fran Dummy · reminder for Jan 12"],
  ]);
});
