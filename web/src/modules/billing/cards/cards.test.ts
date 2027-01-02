// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { nowIn } from "../../../app/clock";
import type { Words } from "../lists";
import { knowZone } from "../moments";
import * as rows from "./list";
import * as saves from "./saves";
import * as settle from "./settle";

const words = {
  user: (num: number | null) => (num === 1 ? "Front Desk" : ""),
  def: (num: number | null) => (num === 643 ? "Credit card" : ""),
  clinic: () => "",
} as unknown as Words;
const person = (PatNum: number, LName: string, FName: string) => ({ PatNum, LName, FName, MiddleI: "", Preferred: "" });
const names = rows.namesFrom(
  [
    {
      Patients: [person(663, "Mock", "Hugo"), person(440, "Model", "Carla")],
      Payments: [{ PayNum: 7300, PayDate: "2026-12-30", PayAmt: 110 }],
      Adjustments: [{ AdjNum: 5, AdjDate: "2026-12-30", AdjType: 643, AdjAmt: 10 }],
    },
  ],
  [],
  words,
);
const transaction = (more: Partial<rows.Transaction> = {}): rows.Row => ({
  is: "transaction",
  of: {
    CardTransactionNum: 95,
    Reference: "OP95",
    Kind: "Sale",
    Source: "PayConnect",
    State: "Approved",
    AccountState: "Written",
    ActionReasons: [],
    PatNum: 663,
    ClinicNum: 0,
    Amount: 75.5,
    ComputerName: "FRONT-1",
    UserNum: 1,
    DateTimeStarted: "2026-12-31T08:47:00-08:00",
    ...more,
  },
});
const save = (more: Partial<rows.Save> = {}): rows.Save => ({
  LedgerSaveNum: 88,
  Operation: "createPayment",
  State: "Stopped",
  UserNum: 1,
  DateTimeStarted: "2026-12-31T08:50:00-08:00",
  PatNums: [440],
  StepsDone: ["Payment"],
  StepsMissing: ["Splits"],
  Resources: ["/payments/7400"],
  Amount: 145,
  TypeDefNum: 643,
  RecordDate: "2026-12-31",
  PatNum: 440,
  ...more,
});

test("the status says what became of a card, and of its payment", () => {
  const status = (more: Partial<rows.Transaction>) => rows.statusOf(transaction(more));
  expect(status({})).toBe("Approved");
  expect(status({ State: "InDoubt" })).toBe("Not known");
  expect(status({ AccountState: "NeedsPerson" })).toBe("Approved, not on account");
  expect(status({ AccountState: "Unfinished" })).toBe("Approved, being recorded");
  expect(status({ AccountState: "Unfinished", ActionReasons: ["Unfinished"] })).toBe("Approved, recorded in part");
  expect(status({ ActionReasons: ["LateApproval"] })).toBe("Approved, to check");
  expect(status({ VoidedByTransactionNum: 96 })).toBe("Voided");
  expect(status({ AccountState: "PaymentDeleted" })).toBe("Approved, payment deleted");
  expect(status({ Kind: "Authorize" })).toBe("On hold");
  expect(rows.amountCell(transaction({ Kind: "Refund" }))).toBe("-75.50");
});

test("one in doubt says where to look, and that the card isn't run again", () => {
  const { first, lines } = rows.toldOf(transaction({ State: "InDoubt", ActionReasons: ["InDoubt"] }), names);
  expect(first).toBe("Nobody knows whether this card was charged.");
  expect(lines.join(" ")).toContain("Look for it at PayConnect: $75.50, 12/31/2026 8:47 AM, order number OP95.");
  expect(lines.at(-1)).toMatch(/cannot be run again for this patient/);
});

test("each reason says what to do, the more urgent one first", () => {
  const row = transaction({
    AccountState: "NeedsPerson",
    ActionReasons: ["RefundAdjustments", "NeedsPerson"],
    PossiblePayNum: 7300,
    KeptAdjNums: [5, 6],
  });
  const all = row.is === "transaction" ? rows.toDoOf(row.of, names) : [];
  expect(all[0]).toBe("The card was charged. That is not on the account.");
  expect(all[2]).toBe("The amounts differ. Approved: $75.50. On the account: $110.00.");
  expect(all.at(-1)).toBe("12/30/2026, Credit card, $10.00");
  const other = transaction({ ActionReasons: ["SomethingNew" as never] });
  expect(rows.toldOf(other, names).first).toMatch(/Somebody has to look/);
});

test("the list has each payment once, and saves that stopped only where one settles", () => {
  const filter: rows.Filter = {
    isToSettle: true,
    status: "All",
    company: null,
    clinics: new Set(),
    patient: null,
    from: "2026-12-31",
    to: "2026-12-31",
  };
  const list = { Items: [transaction({ PayNum: 7001, LedgerSaveNum: 90 })], ActionCount: 1 };
  const answer = { Items: list.Items.flatMap((one) => (one.is === "transaction" ? [one.of] : [])), ActionCount: 1 };
  const all = {
    saves: [save(), save({ LedgerSaveNum: 89, Operation: "recordCardTransactionResult" }), save({ LedgerSaveNum: 90 })],
    portal: [],
  };
  expect(rows.rowsOf(answer, all, filter)).toMatchObject({ toSettle: 2 });
  expect(rows.rowsOf(answer, all, filter).rows.map(rows.keyOf)).toEqual(["save 88", "transaction 95"]);
  expect(rows.rowsOf(answer, all, { ...filter, patient: 5 }).toSettle).toBe(1);
  const online = (PayNum: number) =>
    ({ PayNum, Processor: "XWeb", DateTime: "2026-12-31T07:00:00-08:00" }) as rows.Portal;
  const shown = rows.rowsOf(
    answer,
    { saves: [], portal: [online(7001), online(7002)] },
    { ...filter, isToSettle: false },
  );
  expect(shown.rows.map(({ is }) => is)).toEqual(["transaction", "portal"]);
});

test("a save that stopped says what is there and what is missing", () => {
  const { first, lines } = saves.toldOf(save(), names, { who: "Front Desk", when: "12/31/2026 8:50 AM" });
  expect(first).toBe("This payment was saved only in part.");
  expect(lines[0]).toBe(
    "$145.00, Credit card, 12/31/2026. Front Desk saved it on 12/31/2026 8:50 AM, and the connection or the server stopped.",
  );
  expect(lines[1]).toBe("On the account: the payment. Missing: its splits.");
  expect(saves.payNumOf(save())).toBe(7400);
  const since = save({ EnteredSince: "/payments/7300", StepsDone: [], Resources: [] });
  expect(saves.statusOf(since)).toBe("Not finished, entered since");
  expect(saves.enteredText(since, names)).toBe("$110.00, 12/30/2026");
  const hidden = save({
    EnteredSince: "/payments/7300",
    References: [{ Kind: "Payment", Num: 7300, Text: "payment 7300", Withheld: true }],
  });
  expect([saves.payNumOf(hidden), saves.enteredText(hidden, names)]).toEqual([null, "a payment"]);
  expect(saves.whatHappened(save({ Operation: "deleteAdjustments", StepsDone: [] }), false)).toBe(
    "These adjustments were not deleted.",
  );
});

test("each case has its question, and sends what its answer means", () => {
  const given = { number: " T-1 ", amount: 7550, PayNum: null };
  const doubt = transaction({ State: "InDoubt", ActionReasons: ["InDoubt"] });
  const question = settle.questionOf(doubt, names);
  expect(question?.question).toBe("Was this card charged? Look it up first at PayConnect.");
  expect(question && settle.missingFor(question, { ...given, number: "" })).toMatch(/transaction number/);
  expect(question && settle.missingFor(question, { ...given, amount: 0 })).toMatch(/amount/);
  expect(settle.sendingOf(doubt, true, given)).toMatchObject({
    body: { Action: "Charged", TransactionID: "T-1", Amount: 75.5 },
  });
  expect(settle.sendingOf(doubt, false, given)).toMatchObject({ body: { Action: "NotCharged" } });
  const notThere = transaction({ AccountState: "NeedsPerson", ActionReasons: ["NeedsPerson"] });
  expect(settle.sendingOf(notThere, true, { ...given, PayNum: 7300 })).toMatchObject({
    body: { Action: "Link", PayNum: 7300 },
  });
  expect(settle.sendingOf(notThere, false, given)).toMatchObject({ body: { Action: "Write" } });
  const inPart = transaction({ AccountState: "Unfinished", ActionReasons: ["Unfinished"], LedgerSaveNum: 9 });
  expect(settle.sendingOf(inPart, true, given)).toEqual({ to: "save", LedgerSaveNum: 9, body: { Action: "Close" } });
  // The same one closes the save; two finish it.
  const since: rows.Row = { is: "save", of: save({ EnteredSince: "/payments/7300" }) };
  expect(settle.sendingOf(since, true, given)).toMatchObject({ body: { Action: "Close" } });
  expect(settle.sendingOf({ is: "save", of: save() }, true, given)).toMatchObject({ body: { Action: "Finish" } });
  expect(settle.questionOf(transaction(), names)).toBeNull();
});

test("the payments that it may be: the server's guess first, then the nearest day", () => {
  const payment = (PayNum: number, PayAmt: number, PayDate: string) => ({ PayNum, PayAmt, PayDate });
  const all = [
    payment(1, 75.5, "2026-12-01"),
    payment(2, 75.5, "2026-12-30"),
    payment(3, 75.5, "2026-12-31"),
    payment(4, -75.5, "2026-12-31"),
    payment(5, 20, "2026-12-31"),
  ];
  const nums = (row: rows.Row) => settle.paymentsFor(row, all, new Set([3])).map(({ PayNum }) => PayNum);
  expect(nums(transaction({ PossiblePayNum: 5 }))).toEqual([5, 2, 1]);
  expect(nums(transaction({ Kind: "Refund" }))).toEqual([4]);
  // Charged in the evening of the 30th, which is the 31st in UTC.
  knowZone((at) => nowIn("America/Los_Angeles", at));
  const evening = rows.startedAt(transaction({ DateTimeStarted: "2026-12-31T01:30:00.000Z" }));
  const twoDays = [payment(6, 75.5, "2026-12-30"), payment(7, 75.5, "2026-12-31")];
  const nearest = settle.paymentsFor(transaction({ DateTimeStarted: evening }), twoDays, new Set());
  expect(nearest.map(({ PayNum }) => PayNum)).toEqual([6, 7]);
  expect(settle.nextDue("2027-01-05", "2026-12-31")).toBe("The card is due again on 01/05/2027.");
});
