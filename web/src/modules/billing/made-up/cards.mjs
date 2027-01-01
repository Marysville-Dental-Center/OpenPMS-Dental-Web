// SPDX-License-Identifier: AGPL-3.0-or-later
// Cards that were run, and saves of an account that stopped: made up. No card of these exists, and no company was asked.
import { before } from "./claims.mjs";

export function cardAnswers(today, Refusal) {
  const person = (PatNum, LName, FName) => ({ PatNum, LName, FName, MiddleI: "", Preferred: "" });
  const people = [
    person(663, "Mock", "Hugo"),
    person(669, "Sketch", "Rita"),
    person(912, "Demo", "Ines"),
    person(667, "Dummy", "Paul"),
    person(821, "Example", "Eva"),
    person(533, "Test", "Gina"),
    person(105, "Pattern", "Dan"),
    person(440, "Model", "Carla"),
  ];
  const at = (back, time) => `${before(today, back)}T${time}:00-08:00`;
  const run = (CardTransactionNum, PatNum, State, AccountState, Amount, back, time, more = {}) => ({
    CardTransactionNum,
    Reference: `OP${CardTransactionNum}`,
    Kind: "Sale",
    Source: "PayConnect",
    State,
    AccountState,
    ActionReasons: [],
    PatNum,
    ClinicNum: 0,
    Amount,
    AmountApproved: State === "Approved" ? Amount : null,
    TransactionID: State === "Approved" ? `T-${CardTransactionNum}` : "",
    CardBrand: "Visa",
    CardLast4: "0042",
    ComputerName: "FRONT-1",
    UserNum: 1,
    DateTimeStarted: at(back, time),
    PayNum: AccountState === "Written" ? 7000 + CardTransactionNum : null,
    ...more,
  });
  let items = [
    run(95, 663, "InDoubt", "Nothing", 75.5, 0, "08:47", { ActionReasons: ["InDoubt"] }),
    run(94, 912, "Approved", "Written", 50, 0, "08:32"),
    run(93, 667, "Declined", "Nothing", 130, 0, "08:31"),
    run(92, 669, "Approved", "NeedsPerson", 120, 1, "16:20", {
      ActionReasons: ["NeedsPerson"],
      PossiblePayNum: 7300,
      CardBrand: "Mastercard",
      CardLast4: "0017",
    }),
    run(91, 533, "Approved", "Written", 46, 0, "08:12", { Kind: "Refund" }),
    run(90, 105, "Approved", "Written", 142, 1, "09:05", { ActionReasons: ["LateApproval"] }),
  ];
  let saves = [
    {
      LedgerSaveNum: 88,
      Operation: "createPayment",
      State: "Stopped",
      UserNum: 1,
      DateTimeStarted: at(0, "08:50"),
      PatNums: [440],
      StepsDone: ["Payment"],
      StepsMissing: ["Splits", "Aging"],
      Resources: ["/payments/7400"],
      Amount: 145,
      TypeDefNum: 641,
      RecordDate: today,
      PatNum: 440,
      ClinicNum: 0,
      References: [],
      EnteredSince: null,
    },
  ];
  const recurring = [
    {
      RecurringChargeNum: 61,
      CreditCardNum: 504,
      PatNum: 663,
      ClinicNum: 0,
      Source: "PayConnect",
      Reference: "RC61-1",
      ChargeAmt: 32,
      DateTimeCharge: at(1, "02:00"),
      UserNum: null,
    },
  ];
  const portal = [
    {
      Processor: "PayConnect",
      Number: 5,
      PatNum: 821,
      PatientName: person(821, "Example", "Eva"),
      DateTime: at(0, "07:55"),
      Type: "Payment",
      IsPartial: false,
      IsDeclined: false,
      Amount: 100,
      CardNumberMasked: "XXXXXXXXXXXX0042",
      CardExpiration: "12/29",
      ClinicNum: 0,
      TransactionID: "P-5",
      PayNum: 7500,
      PaymentExists: true,
      PayDate: today,
      PayAmt: 100,
      CanVoid: true,
    },
  ];
  const payment = (PayNum, PatNum, PayAmt, back, PayType = 643) => ({
    PayNum,
    PatNum,
    PayAmt,
    PayType,
    PayDate: before(today, back),
    SecUserNumEntry: 1,
  });
  const payments = [payment(7300, 669, 120, 1), payment(7301, 669, 32, 30), payment(7302, 663, 75.5, 0)];
  const listOf = (some) => ({
    Items: some,
    ActionCount: items.filter((one) => one.ActionReasons.length > 0).length + recurring.length,
    RecurringChargesInDoubt: recurring,
    Patients: people,
    Payments: [
      ...some.filter((one) => one.PayNum).map((one) => ({ PayNum: one.PayNum, PayDate: today, PayAmt: one.Amount })),
      { PayNum: 7300, PayDate: before(today, 1), PayAmt: 120 },
    ],
    Adjustments: [],
    UnfinishedSaveCount: saves.length,
  });
  return Object.entries({
    "GET /cardtransactions": ({ query }) => {
      const has = (name) => query.get(name);
      const some = items.filter(
        (one) =>
          (has("NeedsAction") !== "true" || one.ActionReasons.length > 0) &&
          (!has("State") || one.State === has("State")) &&
          (!has("PatNum") || one.PatNum === Number(has("PatNum"))) &&
          (!has("DateFrom") || one.DateTimeStarted.slice(0, 10) >= has("DateFrom")),
      );
      return listOf(some);
    },
    "GET /ledgersaves": () => ({ Items: saves, Patients: people }),
    "GET /cardtransactions/Portal": () => ({
      Items: portal,
      Count: portal.length,
      Offset: 0,
      Next: null,
      Covers: { PatNums: [821] },
    }),
    "GET /payments": ({ query }) => {
      const some = payments.filter(({ PatNum }) => PatNum === Number(query.get("PatNum")));
      return { Items: some, Count: some.length, Offset: 0, Next: null, ServerDateTime: at(0, "09:08") };
    },
    "POST /cardtransactions/{}/Settle": ({ nums, body }) => {
      const found = items.find((one) => one.CardTransactionNum === nums[0]);
      if (!found) throw new Refusal(404, "not_found", "The transaction does not exist");
      if (body.Action === "Charged" && !body.PayNum && !body.Answers)
        throw new Refusal(409, "question", "A question", {
          question: {
            code: "payment_exists",
            text: "A payment may be this one already. Put another one on the account?",
            choices: ["Yes", "No"].map((value) => ({ value, label: value })),
          },
        });
      const now = { ...found, ActionReasons: [], State: body.Action === "NotCharged" ? "NotCharged" : "Approved" };
      items = items.map((one) => (one === found ? now : one));
      return now;
    },
    "POST /ledgersaves/{}/Settle": ({ nums, body }) => {
      const found = saves.find((one) => one.LedgerSaveNum === nums[0]);
      saves = saves.filter((one) => one !== found);
      return { ...found, State: body.Action === "Finish" ? "Finished" : "Closed" };
    },
  });
}
