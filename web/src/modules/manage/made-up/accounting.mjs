// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up books: a small chart of accounts, transactions that balance, and a reconcile of the checking account. The rules are only as true as
// the pages need them: the real ones are the API's.
import { addDays } from "./card.mjs";

const plus = { Asset: 1, Expense: 1, Liability: -1, Equity: -1, Income: -1 };
const order = Object.keys({ Asset: 0, Liability: 0, Equity: 0, Income: 0, Expense: 0 });
const cents = (amount) => Math.round(amount * 100);

export function makeAccounting({ now, refuse, change = () => {} }) {
  const today = now().slice(0, 10);
  const day = (count) => addDays(today, count);
  let next = 900;
  const number = () => {
    next += 1;
    return next;
  };
  const account = (AccountNum, AcctType, Description, more) => ({
    AccountNum,
    AcctType,
    Description,
    BankNumber: "",
    Inactive: false,
    AccountColor: -1,
    IsRetainedEarnings: false,
    ...more,
  });
  const accounts = [
    account(1, "Asset", "Checking Account", { BankNumber: "00-1234" }),
    account(2, "Asset", "Savings Account", { BankNumber: "00-1235", AccountColor: -3342388 }),
    account(3, "Asset", "Old Checking Account", { Inactive: true }),
    account(4, "Liability", "Credit Card"),
    account(5, "Equity", "Retained Earnings", { IsRetainedEarnings: true }),
    account(6, "Income", "Patient Income"),
    account(7, "Expense", "Lab Fees"),
    account(8, "Expense", "Dental Supplies"),
  ];
  const transactions = [];
  let entries = [];
  const nameOf = (num) => accounts.find(({ AccountNum }) => AccountNum === num)?.Description ?? "";
  const put = (transaction, DateDisplayed, lines) => {
    const own = lines.map((line) => ({
      JournalEntryNum: line.JournalEntryNum ?? number(),
      TransactionNum: transaction.TransactionNum,
      DateDisplayed,
      Memo: "",
      CheckNumber: "",
      Payee: "",
      Notes: "",
      NeedsReview: false,
      ReconcileNum: null,
      SecUserNumEntry: 1,
      SecUserNumEdit: null,
      ...line,
    }));
    for (const one of own)
      one.Splits = own
        .filter((other) => other !== one)
        .map(
          (other) =>
            nameOf(other.AccountNum) + (own.length > 2 ? `  ${(other.DebitAmt || other.CreditAmt).toFixed(2)}` : ""),
        )
        .join("\r\n");
    entries = [...entries.filter((one) => one.TransactionNum !== transaction.TransactionNum), ...own];
  };
  const enter = (TransactionNum, when, from, to, amount, words, more) => {
    const transaction = {
      TransactionNum,
      DateTimeEntry: `${when}T16:02:00${now().slice(19)}`,
      UserNum: 1,
      DepositNum: null,
      PayNum: null,
      TransactionInvoiceNum: null,
      SecUserNumEdit: null,
      SecDateTEdit: null,
      NeedsReview: false,
      ...more,
    };
    transactions.push(transaction);
    put(transaction, when, [
      { AccountNum: from, DebitAmt: 0, CreditAmt: amount, ...words },
      { AccountNum: to, DebitAmt: amount, CreditAmt: 0, ...words },
    ]);
    return transaction;
  };
  enter(101, day(-40), 6, 1, 5200, { Memo: "Deposit" });
  enter(102, day(-6), 6, 1, 2418.6, { Memo: "Deposit" }, { DepositNum: 61 });
  enter(103, day(-5), 1, 7, 1365, { Memo: "Sample bite", CheckNumber: "2071", Payee: "Placeholder Lab" });
  enter(104, day(-3), 1, 8, 318.4, { Memo: "Gloves and masks", CheckNumber: "2072", NeedsReview: true });
  put(enter(105, day(-2), 1, 7, 1, {}), day(-2), [
    { AccountNum: 1, DebitAmt: 0, CreditAmt: 500, Memo: "Card paid" },
    { AccountNum: 4, DebitAmt: 480, CreditAmt: 0, Memo: "Card paid" },
    { AccountNum: 8, DebitAmt: 20, CreditAmt: 0, Memo: "Fee" },
  ]);
  const reconciles = [
    { ReconcileNum: 81, AccountNum: 1, StartingBal: 0, EndingBal: 5200, DateReconcile: day(-20), IsLocked: true },
  ];
  for (const one of entries) if (one.TransactionNum === 101 && one.AccountNum === 1) one.ReconcileNum = 81;
  let lock = null;
  let setup = {
    DepositAccountNums: [1],
    IncomeAccountNum: 6,
    PayTypes: [{ PayType: 641, AccountNums: [1, 2] }],
    CashIncomeAccountNum: 6,
  };
  const invoices = new Map();

  const tagOf = (one) =>
    `"${[...JSON.stringify(one)].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7)}"`;
  const found = (list, key, wanted) => {
    const one = list.find((row) => row[key] === wanted);
    if (!one) throw refuse(404, "not_found", "It is gone");
    return one;
  };
  const check = (one, ifMatch) => {
    if (ifMatch !== tagOf(one)) throw refuse(412, "etag_mismatch", "It was changed meanwhile");
  };
  const typeOf = (num) => accounts.find(({ AccountNum }) => AccountNum === num)?.AcctType;
  const worthOf = (one) => plus[typeOf(one.AccountNum)] * (cents(one.DebitAmt) - cents(one.CreditAmt));
  const balance = (AccountNum, until) => {
    const isYearly = ["Income", "Expense"].includes(typeOf(AccountNum));
    const from = isYearly ? `${until.slice(0, 4)}-01-01` : "";
    const own = entries.filter(
      (one) => one.AccountNum === AccountNum && one.DateDisplayed <= until && one.DateDisplayed >= from,
    );
    return own.reduce((sum, one) => sum + worthOf(one), 0) / 100;
  };
  const wholeOf = (TransactionNum) => ({
    Transaction: found(transactions, "TransactionNum", TransactionNum),
    Entries: entries.filter((one) => one.TransactionNum === TransactionNum),
  });
  const reconcileOf = (ReconcileNum) => ({
    Reconcile: found(reconciles, "ReconcileNum", ReconcileNum),
    JournalEntryNums: entries.filter((one) => one.ReconcileNum === ReconcileNum).map((one) => one.JournalEntryNum),
  });
  const byDay = (one, other) =>
    one.DateDisplayed.localeCompare(other.DateDisplayed) || one.JournalEntryNum - other.JournalEntryNum;
  const tell = (Type, Key) => change({ Type, Key });

  function save({ TransactionNum, DateDisplayed, NeedsReview, Entries, Invoice, DepositNum }, ifMatch) {
    const old = TransactionNum && wholeOf(TransactionNum);
    if (old) check(old, ifMatch);
    if (lock && (DateDisplayed <= lock || old?.Entries[0]?.DateDisplayed <= lock))
      throw refuse(409, "accounting_locked", "Locked");
    const sum = (side) => Entries.reduce((all, one) => all + cents(one[side]), 0);
    if (sum("DebitAmt") !== sum("CreditAmt")) throw refuse(422, "not_balanced", "Debits and Credits must be equal.");
    const transaction = old?.Transaction ?? {
      TransactionNum: number(),
      DateTimeEntry: now(),
      UserNum: 1,
      DepositNum: null,
      PayNum: null,
    };
    if (!old) transactions.push(transaction);
    else Object.assign(transaction, { SecUserNumEdit: 1, SecDateTEdit: now() });
    if (DepositNum !== undefined) transaction.DepositNum = DepositNum;
    if (Invoice !== undefined) {
      transaction.TransactionInvoiceNum = Invoice && number();
      if (Invoice) invoices.set(transaction.TransactionInvoiceNum, Invoice);
    }
    const before = (num) => old?.Entries.find((one) => one.JournalEntryNum === num);
    put(
      transaction,
      DateDisplayed,
      Entries.map((one) => ({ ...before(one.JournalEntryNum), ...one, DateDisplayed, NeedsReview })),
    );
    tell(old ? "transaction.updated" : "transaction.created", transaction.TransactionNum);
    return wholeOf(transaction.TransactionNum);
  }

  return {
    accounts,
    entries: () => entries,
    reconciles,
    transactions,
    lock: () => lock,
    setup: () => setup,
    lists: {
      Defs: [
        { DefNum: 641, Category: "PaymentTypes", ItemName: "Check", ItemValue: "", ItemOrder: 0, IsHidden: false },
        { DefNum: 642, Category: "PaymentTypes", ItemName: "Cash", ItemValue: "", ItemOrder: 1, IsHidden: false },
      ],
    },
    routes: {
      "GET /accounts/Choices": ({ given: { DateAsOf, IncludeInactive } }) => ({
        Items: accounts
          .filter((one) => String(IncludeInactive) === "true" || !one.Inactive)
          .sort(
            (one, other) =>
              order.indexOf(one.AcctType) - order.indexOf(other.AcctType) ||
              one.Description.localeCompare(other.Description),
          )
          .map((one) => ({
            ...one,
            ETag: tagOf(one),
            Balance: DateAsOf || one.AcctType === "Asset" ? balance(one.AccountNum, DateAsOf ?? "9999-12-31") : null,
          })),
      }),
      "POST /accounts": ({ body }) => {
        accounts.push(account(number(), "", "", body));
        tell("account.created");
        return accounts.at(-1);
      },
      "PUT /accounts/{}": ({ nums: [wanted], body, ifMatch }) => {
        const one = found(accounts, "AccountNum", wanted);
        check(one, ifMatch);
        tell("account.updated", wanted);
        return Object.assign(one, body);
      },
      "DELETE /accounts/{}": ({ nums: [wanted], ifMatch }) => {
        const one = found(accounts, "AccountNum", wanted);
        check(one, ifMatch);
        if (entries.some((entry) => entry.AccountNum === wanted)) throw refuse(409, "account_has_entries", "In use");
        accounts.splice(accounts.indexOf(one), 1);
        tell("account.deleted", wanted);
        return null;
      },
      "GET /accounts/{}/Register": ({ nums: [wanted], given: { DateFrom = "", DateTo = "9999-12-31" } }) => {
        const own = entries.filter((one) => one.AccountNum === wanted).sort(byDay);
        let sum = own.filter((one) => one.DateDisplayed < DateFrom).reduce((all, one) => all + worthOf(one), 0);
        const starting = {
          Kind: "Starting",
          DateDisplayed: DateFrom,
          DebitAmt: 0,
          CreditAmt: 0,
          Balance: sum / 100,
          Entry: null,
        };
        const rows = own
          .filter((one) => one.DateDisplayed >= DateFrom && one.DateDisplayed <= DateTo)
          .map((Entry) => {
            sum += worthOf(Entry);
            const { DateDisplayed, DebitAmt, CreditAmt } = Entry;
            return { Kind: "Entry", DateDisplayed, DebitAmt, CreditAmt, Balance: sum / 100, Entry };
          });
        const Items = starting.Balance ? [starting, ...rows] : rows;
        return { Account: found(accounts, "AccountNum", wanted), Items, Count: Items.length, Offset: 0, Next: null };
      },
      "GET /transactions/{}/Edit": ({ nums: [wanted] }) => {
        const whole = wholeOf(wanted);
        const { DepositNum, TransactionInvoiceNum } = whole.Transaction;
        const reconciled = whole.Entries.find((one) => one.ReconcileNum);
        return {
          Transaction: whole.Transaction,
          WholeETag: tagOf(whole),
          Entries: whole.Entries.map((one) => ({
            ...one,
            AccountDescription: nameOf(one.AccountNum),
            AcctType: typeOf(one.AccountNum),
          })),
          UserName: "Fran Dummy",
          UserNameEdit: null,
          IsReconciled: Boolean(reconciled),
          DateReconcile: reconciled ? found(reconciles, "ReconcileNum", reconciled.ReconcileNum).DateReconcile : null,
          Deposit: DepositNum && { DepositNum, DateDeposit: day(-6), Amount: 2418.6 },
          Payment: null,
          InvoiceFileName: invoices.get(TransactionInvoiceNum)?.FileName ?? null,
          Covers: { PatNums: [] },
        };
      },
      "POST /transactions/Save": ({ body, ifMatch }) => save(body, ifMatch),
      "DELETE /transactions/{}": ({ nums: [wanted], ifMatch }) => {
        const whole = wholeOf(wanted);
        check(whole, ifMatch);
        entries = entries.filter((one) => one.TransactionNum !== wanted);
        transactions.splice(transactions.indexOf(whole.Transaction), 1);
        tell("transaction.deleted", wanted);
        return null;
      },
      "GET /transactioninvoices/{}": ({ nums: [wanted] }) => invoices.get(wanted),
      "GET /journalentries/NextCheckNumber": ({ given: { AccountNum } }) => ({
        CheckNumber: String(
          Math.max(
            1000,
            ...entries
              .filter((one) => one.AccountNum === Number(AccountNum))
              .map((one) => Number(one.CheckNumber) || 0),
          ) + 1,
        ),
      }),
      "GET /reconciles/Shown": ({ given: { AccountNum } }) => {
        const Items = reconciles.filter((one) => one.AccountNum === Number(AccountNum));
        return { Items, Count: Items.length, Offset: 0, Next: null };
      },
      "GET /reconciles/Edit": ({ given: { ReconcileNum, AccountNum, Unlocked } }) => {
        const whole = ReconcileNum && reconcileOf(Number(ReconcileNum));
        const of = whole?.Reconcile.AccountNum ?? Number(AccountNum);
        const withFree = !whole?.Reconcile.IsLocked || String(Unlocked) === "true";
        const isIn = (one) => (one.ReconcileNum ? one.ReconcileNum === whole?.Reconcile.ReconcileNum : withFree);
        const Items = entries.filter((one) => one.AccountNum === of && isIn(one)).sort(byDay);
        return {
          Reconcile: whole?.Reconcile ?? null,
          WholeETag: whole ? tagOf(whole) : null,
          Account: found(accounts, "AccountNum", of),
          Items,
          Count: Items.length,
          Next: null,
        };
      },
      "POST /reconciles/Save": ({ body: { ReconcileNum, JournalEntryNums, Unlock: _, ...fields }, ifMatch }) => {
        const old = ReconcileNum && reconcileOf(ReconcileNum);
        if (old) check(old, ifMatch);
        const taken = entries.find(
          (one) =>
            JournalEntryNums.includes(one.JournalEntryNum) && one.ReconcileNum && one.ReconcileNum !== ReconcileNum,
        );
        if (taken) throw refuse(409, "entry_taken", "Taken");
        const one = old?.Reconcile ?? { ReconcileNum: number() };
        if (!old) reconciles.push(one);
        Object.assign(one, fields);
        for (const entry of entries) {
          if (JournalEntryNums.includes(entry.JournalEntryNum)) entry.ReconcileNum = one.ReconcileNum;
          else if (entry.ReconcileNum === one.ReconcileNum) entry.ReconcileNum = null;
        }
        tell("reconcile.updated", one.ReconcileNum);
        return reconcileOf(one.ReconcileNum);
      },
      "DELETE /reconciles/{}": ({ nums: [wanted], ifMatch }) => {
        const whole = reconcileOf(wanted);
        check(whole, ifMatch);
        for (const entry of entries) if (entry.ReconcileNum === wanted) entry.ReconcileNum = null;
        reconciles.splice(reconciles.indexOf(whole.Reconcile), 1);
        tell("reconcile.deleted", wanted);
        return null;
      },
      "POST /transactions/LockDate": ({ body: { DateLock } }) => {
        lock = DateLock;
        return null;
      },
      "GET /accountingautopays/Setup": () => setup,
      "POST /accountingautopays/SaveSetup": ({ body, ifMatch }) => {
        check(setup, ifMatch);
        setup = body;
        return setup;
      },
    },
    /** Only what the tests ask: on the made-up server these belong to others. */
    shared: {
      "GET /deposits/List": () => ({
        Items: [
          {
            DepositNum: 62,
            DateDeposit: day(-1),
            Amount: 950,
            Memo: "",
            ClinicNums: [],
            TransactionNum: null,
            IsDraft: false,
          },
        ],
        ItemsNext: null,
      }),
      "POST /preferences/Save": ({ body }) => ({ Changed: body.Items, ProgramSettingsChanged: [] }),
    },
    etagFor: (name, body) => (/accountingautopays\/Setup$/.test(name) ? tagOf(body) : undefined),
  };
}
