// SPDX-License-Identifier: AGPL-3.0-or-later
// Charging a card: only ways that the server itself can go, what it is asked, and what its answer is called.
import { expect, test } from "vitest";
import { nowIn } from "../../../app/clock";
import { listsOf } from "../testing";
import {
  draftOf,
  isAtEnd,
  longestWait,
  openApproval,
  originalOf,
  outcomeOf,
  saleBody,
  servedBy,
  type Transaction,
  undoBody,
  waysOf,
} from "./charge";
import { openText } from "./openCharges";

const parts = (...Features: string[]) =>
  [{ Name: "x", Resources: [{ Path: "/cardtransactions", Since: "1.0", Features }] }] as never;
const served = servedBy(
  parts("CardCallsByServer", "CardCallsByServer.PayConnect", "CardCallsByServer.PaySimple", "CardWaitsByServer"),
);
const lists = listsOf({ Programs: [{ ProgramNum: 1, ProgName: "PayConnect", Enabled: true }] } as never);
const card = (CreditCardNum: number, more: object) => ({
  CreditCardNum,
  PatNum: 1,
  ItemOrder: 0,
  CCSource: "PayConnect" as const,
  HasToken: true,
  CCNumberMasked: "XXXXXXXXXXXX0142",
  ...more,
});
const one = (more: Partial<Transaction>): Transaction =>
  ({
    CardTransactionNum: 5,
    Kind: "Sale",
    Source: "PayConnect",
    State: "Approved",
    AccountState: "Written",
    Amount: 85,
    AmountApproved: 85,
    ClinicNum: 0,
    ComputerName: "FRONT-1",
    ...more,
  }) as Transaction;

test("only what the server sends is offered: a card of another company would need its token in the page", () => {
  const ways = waysOf({
    served,
    terminals: [
      { PayTerminalNum: 1, Name: "Front desk", TerminalID: "T1", CCIntegration: "PayConnect", ClinicNum: null },
      { PayTerminalNum: 2, Name: "Other clinic", TerminalID: "T2", CCIntegration: "PayConnect", ClinicNum: 4 },
      { PayTerminalNum: 3, Name: "Not switched over", TerminalID: "T3", CCIntegration: "MeetInTheCloud" },
    ],
    cards: [
      card(11, { TokensFor: ["PayConnect"] }),
      card(12, { TokensFor: ["XCharge"], CCSource: "XServer" }),
      card(13, { TokensFor: ["PaySimple"], CCSource: "PaySimpleACH" }),
      card(14, { TokensFor: [] }),
    ],
    lists,
    ClinicNum: 0,
  });
  expect(ways.map(({ key, Source }) => [key, Source])).toEqual([
    ["terminal 1", "PayConnect"],
    ["card 11", "PayConnect"],
    ["card 13", "PaySimpleACH"],
    ["page PayConnect", "PayConnect"],
  ]);
});
test("an older server has no way at all, and one that can't wait has neither terminal nor page", () => {
  expect(servedBy(parts("CardCallsByServer.PayConnect")).sources.size).toBe(0);
  expect(servedBy([]).sources.size).toBe(0);
  const now = servedBy(parts("CardCallsByServer", "CardCallsByServer.PayConnect"));
  const ways = waysOf({
    served: now,
    terminals: [{ PayTerminalNum: 1, TerminalID: "T1" }],
    cards: [],
    lists,
    ClinicNum: 0,
  });
  expect(ways).toEqual([]);
});

const draft = draftOf({
  PatNum: 1,
  PayDate: "2027-01-01",
  PayType: 21,
  ClinicNum: null,
  PayAmt: 85,
  Splits: [],
  CheckNum: "",
} as never);
test("a sale names the payment that it makes, and that the server runs it", () => {
  const way = { key: "x", kind: "terminal", Source: "PayConnect", text: "", about: "", TerminalID: "T1" } as const;
  expect(saleBody(way, { draft, amount: 8500, served, ComputerName: "Web, FRONT-1", savesCard: true })).toEqual({
    Kind: "Sale",
    Source: "PayConnect",
    ClinicNum: 0,
    PatNum: 1,
    Amount: 85,
    TerminalID: "T1",
    SaveCardChosen: true,
    Payment: { PatNum: 1, PayDate: "2027-01-01", ClinicNum: null, Splits: [] },
    ComputerName: "Web, FRONT-1",
    CanRun: true,
    CanWait: true,
  });
});

test("the type is left to the card company's setup when none is chosen, and a stored payment keeps its note", () => {
  const body = {
    PatNum: 1,
    PayDate: "2027-01-01",
    PayType: null,
    ClinicNum: null,
    PayAmt: 85,
    Splits: [],
    PayNote: "x",
  };
  expect(draftOf(body as never)).toEqual({
    PatNum: 1,
    PayDate: "2027-01-01",
    ClinicNum: null,
    Splits: [],
    PayNote: "x",
  });
  expect(draftOf({ ...body, PayNum: 5 } as never)).not.toHaveProperty("PayNote");
  const typed = { ...body, PayType: 21 } as never;
  expect(draftOf(typed)).not.toHaveProperty("PayType");
  expect(draftOf(typed, { hasChosenType: true })).toMatchObject({ PayType: 21 });
});

test("an account that was chosen for a type goes along only when the charge gets that type", () => {
  const body = { PatNum: 1, PayType: 21, DepositAccountNum: 9, Splits: [] } as never;
  expect(draftOf(body, { typeOfCompany: 21 })).toMatchObject({ DepositAccountNum: 9 });
  expect(draftOf(body, { typeOfCompany: 22 })).not.toHaveProperty("DepositAccountNum");
  expect(draftOf(body, { typeOfCompany: 22, hasChosenType: true })).toMatchObject({ DepositAccountNum: 9 });
});

test("what goes back is the charge that the payment has", () => {
  const Payment = { PayNum: 70, PatNum: 1, PayAmt: 85, PaymentSource: "PayConnect" };
  const original = originalOf({
    Payment,
    CardTransactions: [one({ State: "Declined", CardTransactionNum: 4 }), one({})],
  } as never);
  expect(original).toMatchObject({ OriginalTransactionNum: 5, amount: 8500 });
  if (!original) throw new Error("none");
  const body = undoBody("Refund", original, { amount: 2000, served, ComputerName: "Web", note: "Made up" });
  expect(body).toMatchObject({ Kind: "Refund", Amount: 20, OriginalTransactionNum: 5, PayNote: "Made up" });
  expect(undoBody("Void", original, { amount: 2000, served, ComputerName: "Web", note: "" }).Amount).toBe(85);
  // From before there were card transactions.
  expect(originalOf({ Payment, CardTransactions: [] } as never)).toMatchObject({ OriginalPayNum: 70 });
  // Voided already, or itself a return.
  expect(originalOf({ Payment, CardTransactions: [one({ VoidedByTransactionNum: 9 })] } as never)).toBeUndefined();
  expect(originalOf({ Payment: { ...Payment, PayAmt: -85 }, CardTransactions: [] } as never)).toBeUndefined();
});

test("an approval is at its end once its payment is written", () => {
  expect(isAtEnd(one({}))).toBe(true);
  expect(isAtEnd(one({ AccountState: "Unfinished" }))).toBe(false);
  expect(
    ["Sent", "Prepared", "Declined", "NotSent", "InDoubt"].map((State) => isAtEnd(one({ State: State as "Sent" }))),
  ).toEqual([false, false, true, true, true]);
});
test("what became of it, in words", () => {
  expect(outcomeOf(one({ AuthCode: "004417", CardLast4: "0142" }), 8500)).toEqual({
    kind: "good",
    title: "Approved",
    text: "•••• 0142 · approval 004417",
  });
  expect(outcomeOf(one({ IsPartial: true, AmountApproved: 50 }), 8500).title).toBe(
    "Approved for only $50.00 of $85.00",
  );
  expect(outcomeOf(one({ AccountState: "NeedsPerson" }), 8500).kind).toBe("warning");
  expect(outcomeOf(one({ State: "InDoubt" }), 8500).text).toContain("Don't charge it again");
  expect(outcomeOf(one({ State: "Declined", ResultCode: "Declined", ResultText: "No funds" }), 8500)).toEqual({
    kind: "danger",
    title: "Declined",
    text: "The card was declined. PayConnect: No funds",
  });
  expect(outcomeOf(one({ State: "NotSent", ResultCode: "NothingSent" }), 8500).title).toBe("Not charged");
});
test("a page waits four minutes, and at a terminal two more than the terminal", () => {
  expect(longestWait(one({ DateTimeSent: "2027-01-01T18:00:00Z" }))).toBe(240_000);
  expect(longestWait(one({ DateTimeSent: "2027-01-01T18:00:00Z", DateTimeWaitEnds: "2027-01-01T18:04:00Z" }))).toBe(
    360_000,
  );
});

test("the day of what is open is the practice's, also in the evening, when it is tomorrow in UTC", () => {
  const inPractice = (moment: string) => nowIn("America/Los_Angeles", Date.parse(moment));
  const DateTimeStarted = "2027-01-01T00:30:00.000Z";
  const one = { Kind: "Sale", State: "Approved", Source: "PayConnect", Amount: 70, DateTimeStarted } as Transaction;
  expect(openApproval([one], inPractice)).toMatch(/^On 12\/31\/2026 a card /);
  expect(openApproval([{ ...one, DateTimeResult: "2027-01-01T08:01:00.000Z" }], inPractice)).toMatch(
    /^On 01\/01\/2027 /,
  );
  expect(openText([{ ...one, State: "Sent" }], inPractice)).toContain("$70.00, begun on 12/31/2026)");
});
