// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for saved cards and for charging one. No card company is asked and nobody is charged: each charge is approved after a few seconds,
// and one of 13.13 is declined. Of a card there are only four digits, and those are invented.
const day = () => new Date().toLocaleDateString("en-CA");
const inYears = (years) => `${Number(day().slice(0, 4)) + years}-08-31`;

export function cardAnswers({ patients, plansOf, refuse, change }) {
  let last = 9900;
  const versions = new Map();
  const tagOf = (number) => `"card ${versions.get(number) ?? 1}"`;
  const card = (CreditCardNum, PatNum, four, more) => ({
    CreditCardNum,
    PatNum,
    ClinicNum: null,
    ItemOrder: 0,
    CCSource: "PayConnect",
    HasToken: true,
    TokensFor: ["PayConnect"],
    IsTokenShared: false,
    CCNumberMasked: `XXXXXXXXXXXX${four}`,
    CCExpiration: inYears(1),
    CardHolderName: "Ines Demo",
    Address: "12 Example Street",
    Zip: "97000",
    Note: "",
    PaymentType: null,
    ChargeAmt: 0,
    DateStart: null,
    DateStop: null,
    PayPlanNum: null,
    ChargeFrequency: null,
    Procedures: [],
    ExcludeProcSync: false,
    CanChargeWhenNoBal: false,
    IsRecurringActive: true,
    ...more,
  });
  let cards = [
    card(9801, 912, "0142", {
      ChargeAmt: 70,
      DateStart: "2026-03-10",
      DateStop: inYears(1),
      PayPlanNum: 3501,
      ChargeFrequency: { DaysOfMonth: [10] },
    }),
    card(9802, 912, "0177", { CCSource: "EdgeExpressCNP", TokensFor: ["GlobalPaymentsV1"] }),
  ];
  const shown = (one) => ({ ...one, IsRecurring: Boolean(one.DateStart && one.ChargeAmt && one.ChargeFrequency) });
  const of = (PatNum) => cards.filter((one) => one.PatNum === PatNum).map(shown);
  const stored = (number) => {
    const one = cards.find(({ CreditCardNum }) => CreditCardNum === Number(number));
    if (!one) throw refuse(404, "not_found", "The card has been deleted.");
    return one;
  };
  const isSeen = ({ request }, number) => {
    if (request.headers["if-match"] !== tagOf(Number(number)))
      throw refuse(412, "precondition_failed", "Somebody else changed it");
  };
  const wholeNumber = (body) => {
    if (/\d{12}/.test(String(body?.CCNumberMasked ?? "").replace(/[ -]/g, "")))
      throw refuse(422, "card_number", "A whole card number is never stored.");
  };
  const put = (number, changes) => {
    cards = cards.map((one) => (one.CreditCardNum === number ? { ...one, ...changes } : one));
    versions.set(number, (versions.get(number) ?? 1) + 1);
    return shown(stored(number));
  };
  const list = (PatNum) => ({
    Items: of(PatNum),
    PayPlans: plansOf(PatNum),
    Patients: patients
      .filter((one) => one.PatNum === PatNum)
      .map(({ PatNum, LName, FName }) => ({ PatNum, LName, FName })),
    Covers: { PatNums: [PatNum] },
  });

  const transactions = new Map();
  const charges = {
    of: (PayNum) =>
      [...transactions.values()].filter((one) => one.PayNum === PayNum).map(({ start: _, ...one }) => one),
  };
  /** As the card company would have it by now. */
  function seen(number) {
    const one = transactions.get(Number(number));
    if (!one) throw refuse(404, "not_found", "No such card transaction");
    if (one.State !== "Sent" || Date.now() - Date.parse(one.DateTimeSent) < 4000) return one;
    const { start } = one;
    one.DateTimeResult = new Date().toISOString();
    if (one.Amount === 13.13) {
      Object.assign(one, { State: "Declined", ResultCode: "Declined", ResultText: "Made-up refusal" });
      return one;
    }
    Object.assign(one, {
      State: "Approved",
      AmountApproved: one.Amount,
      AuthCode: "004417",
      CardLast4: "0142",
      CardBrand: "Made-up",
    });
    const original = transactions.get(start.OriginalTransactionNum);
    const payment =
      one.Kind === "Sale"
        ? charges.write(start.Payment, one.Amount)
        : one.Kind === "SaveCard"
          ? null
          : charges.back(original?.PayNum ?? start.OriginalPayNum, one.Amount);
    if (one.Kind === "Void" && original) original.VoidedByTransactionNum = one.CardTransactionNum;
    if (start.SaveCardChosen || one.Kind === "SaveCard") cards.push(card(++last, one.PatNum, "0199"));
    Object.assign(one, { PayNum: payment?.PayNum ?? null, AccountState: payment ? "Written" : "Nothing" });
    change({ Type: "payment.created", Resource: "payments", Key: one.PayNum, PatNum: one.PatNum });
    return one;
  }
  const answerOf = ({ start: _, Page: __, ...one }) => one;

  const answers = [
    [/^GET \/api\/v1\/creditcards$/, (_, query) => list(Number(query.get("PatNum")))],
    [
      /^GET \/api\/v1\/creditcards\/(\d+)$/,
      ({ answer }, _, number) => {
        answer?.setHeader?.("ETag", tagOf(Number(number)));
        return shown(stored(number));
      },
    ],
    [
      /^POST \/api\/v1\/creditcards$/,
      (_, { PatNum, CopyOfCreditCardNum, Answers, ...body }) => {
        wholeNumber(body);
        const from = CopyOfCreditCardNum
          ? stored(CopyOfCreditCardNum)
          : { HasToken: false, TokensFor: [], CCSource: "None" };
        const made = card(++last, PatNum, "", {
          ...from,
          ...body,
          CreditCardNum: last,
          IsTokenShared: Boolean(CopyOfCreditCardNum),
        });
        cards.push(made);
        return shown(made);
      },
    ],
    [
      /^PUT \/api\/v1\/creditcards\/(\d+)$/,
      (session, { Answers, ...body }, number) => {
        isSeen(session, number);
        wholeNumber(body);
        return put(Number(number), body);
      },
    ],
    [
      /^DELETE \/api\/v1\/creditcards\/(\d+)$/,
      (session, _, number) => {
        isSeen(session, number);
        const gone = stored(number);
        cards = cards.filter((one) => one !== gone);
      },
    ],
    [
      /^POST \/api\/v1\/creditcards\/(\d+)\/Move$/,
      (session, { PatNum }, number) => {
        isSeen(session, number);
        if (shown(stored(number)).IsRecurring) throw refuse(409, "recurring_charge", "It has a recurring charge.");
        return put(Number(number), { PatNum });
      },
    ],
    [
      /^POST \/api\/v1\/creditcards\/Order$/,
      (_, { PatNum, CreditCardNums }) => {
        cards.sort(
          (one, other) => CreditCardNums.indexOf(one.CreditCardNum) - CreditCardNums.indexOf(other.CreditCardNum),
        );
        return list(PatNum);
      },
    ],
    [
      /^GET \/api\/v1\/payterminals$/,
      () => ({
        Items: [
          { PayTerminalNum: 1, Name: "Front desk", ClinicNum: null, TerminalID: "T1", CCIntegration: "PayConnect" },
        ],
        Next: null,
        ServerDateTime: new Date().toISOString(),
      }),
    ],
    [
      /^POST \/api\/v1\/cardtransactions\/Start$/,
      (_, { Answers, ...start }) => {
        const CardTransactionNum = ++last;
        const { Kind, Source, PatNum, ClinicNum, Amount, ComputerName } = start;
        const known = {
          CardTransactionNum,
          Reference: `made-up-${CardTransactionNum}`,
          Kind,
          Source,
          PatNum,
          ClinicNum,
          Amount,
          ComputerName,
        };
        const one = {
          ...known,
          State: "Prepared",
          AccountState: "Nothing",
          RunBy: "Server",
          IsTest: true,
          UserNum: null,
        };
        transactions.set(CardTransactionNum, { ...one, DateTimeStarted: new Date().toISOString(), start });
        return { CardTransaction: one };
      },
    ],
    [
      /^POST \/api\/v1\/cardtransactions\/(\d+)\/Run$/,
      (_, __, number) => {
        const one = transactions.get(Number(number));
        if (one.State !== "Prepared") return answerOf(one);
        Object.assign(one, { State: "Sent", DateTimeSent: new Date().toISOString(), Progress: "AtTerminal" });
        const { TerminalID, CreditCardNum, OriginalTransactionNum, OriginalPayNum } = one.start;
        const isOnPage = !TerminalID && !CreditCardNum && !OriginalTransactionNum && !OriginalPayNum;
        const Page = {
          Url: "https://cards.example.com/made-up",
          DateTimeEnds: new Date().toISOString(),
          IsTestGateway: true,
        };
        return { ...answerOf(one), ...(isOnPage && { Progress: "PageOpen", Page }) };
      },
    ],
    [/^GET \/api\/v1\/cardtransactions\/OpenApprovals$/, () => ({ Items: [] })],
    [/^GET \/api\/v1\/cardtransactions\/(\d+)$/, (_, __, number) => answerOf(seen(number))],
    [
      /^POST \/api\/v1\/cardtransactions\/(\d+)\/Leave$/,
      (_, __, number) => {
        const one = transactions.get(Number(number));
        if (one.State === "Sent") one.DateTimeLeft = new Date().toISOString();
        return answerOf(one);
      },
    ],
    [
      /^POST \/api\/v1\/cardtransactions\/(\d+)\/Sign$/,
      (_, __, number) => {
        const one = seen(number);
        one.IsSigned = true;
        return answerOf(one);
      },
    ],
  ];
  return { answers, of, charges };
}
