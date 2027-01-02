// SPDX-License-Identifier: AGPL-3.0-or-later
// Statements that wait or were sent, the runs that make and send them, and what is to be printed: made up.
import { before } from "./claims.mjs";

export function statementAnswers(today, Refusal) {
  const row = (StatementNum, LName, FName, PatNum, BillingType, Mode_, last, BalTotal, InsEst, more = {}) => ({
    StatementNum,
    ETag: '"1"',
    PatNum,
    LName,
    FName,
    MiddleI: "",
    Preferred: "",
    ClinicNum: null,
    BillingType,
    IsSent: false,
    DateSent: today,
    Mode_,
    StatementType: "NotSet",
    LimitedCustomFamily: "None",
    SuperFamily: null,
    DateLastStatement: last === null ? null : before(today, last),
    BalTotal,
    InsEst,
    PayPlanDue: 0,
    ...more,
  });
  let rows = [
    row(901, "Demo", "Jay", 911, 631, "Electronic", 30, 424.8, 212.4),
    row(902, "Blank", "Otto", 2013, 631, "Mail", 30, 180, 0),
    row(903, "Draft", "Lena", 2011, 631, "Email", null, 96, 48),
    row(904, "Dummy", "Paul", 2014, 631, "Electronic", 45, 260, 130),
    row(905, "Example", "Eva", 821, 632, "Email", 30, 1200, 0, { PayPlanDue: 100 }),
    row(906, "Mock", "Hugo", 2010, 631, "Electronic", 30, 75.5, 0),
    row(907, "Model", "Carla", 440, 631, "Mail", 45, 310, 155),
    row(908, "Pattern", "Dan", 105, 633, "Mail", 30, 88, 0),
    row(909, "Proof", "Vera", 2015, 631, "Electronic", null, 540, 410),
    row(910, "Sketch", "Rita", 2016, 631, "Email", 30, 240, 120),
    row(911, "Specimen", "Finn", 702, 632, "Electronic", 30, 860, 310, { PayPlanDue: 75 }),
    row(912, "Test", "Ben", 655, 631, "Electronic", 30, 142, 0),
    row(890, "Test", "Gina", 533, 631, "Email", 77, 64, 0, { IsSent: true }),
  ];
  const options = (one) => ({
    HidePayment: false,
    SinglePatient: false,
    Intermingled: true,
    IsReceipt: false,
    ShowTransSinceBalZero: false,
    IsServiceDateView: false,
    DateRangeFrom: before(today, 45),
    DateRangeTo: today,
    Note: one.StatementNum % 2 ? "Thank you for your visit this year." : "",
    NoteBold: "",
  });
  let batches = [];
  const runs = new Map();
  const start = (RunNum, more) => {
    const run = {
      RunNum,
      JobNum: 1,
      State: "Succeeded",
      StatementsTotal: 0,
      StatementsDone: 0,
      Created: 0,
      Printed: 0,
      Emailed: 0,
      SentElectronically: 0,
      Skipped: [],
      ...more,
    };
    // At first it waits; whoever asks again finds it done.
    runs.set(RunNum, run);
    return { ...run, State: "Running", Step: run.Kind, StatementsDone: 0 };
  };
  const mark = (nums) => {
    rows = rows.map((one) => (nums.includes(one.StatementNum) ? { ...one, IsSent: true, DateSent: today } : one));
  };
  const list = (Items) => ({ Items, Next: null, ServerDateTime: `${today}T09:00:00-08:00` });
  const numbers = (query, name) => query.getAll(name).flatMap((one) => one.split(",").map(Number));
  return Object.entries({
    "GET /statements/BillingList": ({ query }) => {
      const nums = numbers(query, "StatementNums");
      const isSent = query.get("IsSent") === "true";
      const found = rows
        .filter((one) =>
          nums.length > 0
            ? nums.includes(one.StatementNum)
            : one.IsSent === isSent &&
              one.DateSent >= (query.get("DateFrom") ?? "") &&
              one.DateSent <= (query.get("DateTo") ?? "9999"),
        )
        .toSorted((a, b) => `${a.LName}, ${a.FName}`.localeCompare(`${b.LName}, ${b.FName}`));
      const Items = query.get("Parts") ? found.map((one) => ({ ...one, Options: options(one) })) : found;
      return { ...list(query.get("Limit") === "0" ? [] : Items), Count: found.length, Covers: { PatNums: [] } };
    },
    "GET /statements/{}": ({ nums: [StatementNum] }) => {
      const one = rows.find((row) => row.StatementNum === StatementNum);
      return { ...one, DocNum: one?.IsSent ? 4000 + StatementNum : 0, IsInvoice: false };
    },
    "POST /statements/{}/Document": ({ nums: [StatementNum] }) => ({ StatementNum, DocNum: 4000 + StatementNum }),
    "POST /statements/{}/DeleteDocument": ({ nums: [StatementNum] }) => ({ StatementNum, DocNum: 0 }),
    "POST /statements/UpdateMany": ({ body }) => {
      const { IsSent, Mode_, DateSent } = body.Changes;
      const more = { ...(IsSent !== undefined && { IsSent }), ...(Mode_ && { Mode_ }), ...(DateSent && { DateSent }) };
      rows = rows.map((one) => (body.StatementNums.includes(one.StatementNum) ? { ...one, ...more } : one));
      const Updated = body.StatementNums.map((StatementNum) => ({ StatementNum, ETag: '"2"', DateRangeFrom: null }));
      return { Updated, NotUpdated: [] };
    },
    "POST /statements/Delete": ({ body }) => {
      rows = rows.filter(({ StatementNum }) => !body.StatementNums.includes(StatementNum));
      return { Deleted: body.StatementNums, NotDeleted: [] };
    },
    "POST /workflow/statements/Send": ({ body }) => {
      const some = rows.filter(({ StatementNum }) => body.StatementNums.includes(StatementNum));
      const by = (...modes) =>
        some.filter(({ Mode_ }) => modes.includes(Mode_)).map(({ StatementNum }) => StatementNum);
      const [electronic, email, mail] = [by("Electronic"), by("Email"), by("Mail", "InPerson")];
      const lacks = email.slice(0, 1);
      mark([...electronic, ...email.slice(1)]);
      if (mail.length > 0)
        batches = [
          {
            MailingNum: 71,
            RunNum: 41,
            State: "Waiting",
            StatementNums: mail,
            Pages: mail.length + 1,
            // As the server writes the times of its own work: in UTC.
            DateTimeCreated: `${today}T17:10:00Z`,
          },
          ...batches,
        ];
      return start(41, {
        Kind: "Send",
        StatementsTotal: some.length,
        StatementsDone: some.length,
        Printed: mail.length,
        Emailed: email.length - lacks.length,
        SentElectronically: electronic.length,
        Skipped: lacks.map((StatementNum) => ({ StatementNum, PatNum: 0, Reason: "NoAddress" })),
        MailingNum: mail.length > 0 ? 71 : null,
      });
    },
    "POST /workflow/statements/Create": ({ body }) => {
      const isNone = body.ExcludeLessThan >= 10_000;
      if (!isNone) rows = [...rows, row(920, "Trial", "Nora", 2012, 631, "Email", 30, 310, 168)];
      return start(42, {
        Kind: "Create",
        Created: isNone ? 0 : 1,
        StatementNumsCreated: isNone ? [] : [920],
        StatementNumsForEmail: isNone ? [] : [920],
      });
    },
    "GET /workflow/statementruns/{}": ({ nums }) => {
      const run = runs.get(nums[0]);
      if (!run) throw new Refusal(404, "not_found", "No such run");
      return run;
    },
    "POST /workflow/runs/{}/Cancel": ({ nums }) => {
      runs.set(nums[0], { ...runs.get(nums[0]), State: "Cancelled" });
      return { RunNum: nums[0], State: "Cancelled" };
    },
    "GET /workflow/statementmailings": () => list(batches),
    "GET /workflow/statementmailings/{}/document": () => "%PDF-1.4\n",
    "POST /workflow/statementmailings/{}/MarkPrinted": ({ nums }) => {
      const batch = batches.find(({ MailingNum }) => MailingNum === nums[0]);
      batches = batches.filter((one) => one !== batch);
      mark(batch?.StatementNums ?? []);
      return { ...batch, State: "Printed" };
    },
    "GET /dunnings": () =>
      list([
        {
          DunningNum: 1,
          DunMessage: "A payment would be welcome.",
          BillingType: null,
          AgeAccount: 30,
          InsIsPending: "Unknown",
        },
        {
          DunningNum: 2,
          DunMessage: "Your account is 60 days past due.",
          BillingType: 631,
          AgeAccount: 60,
          InsIsPending: "Unknown",
          MessageBold: "Please call us",
        },
        {
          DunningNum: 3,
          DunMessage: "Your account is 90 days past due.",
          BillingType: 631,
          AgeAccount: 90,
          InsIsPending: "No",
          MessageBold: "Final notice",
          EmailSubject: "Your account",
        },
      ]),
  });
}
