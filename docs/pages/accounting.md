# Accounting (`accounting`)

**Address** `/accounting`, with `?asof=` and `inactive=1`; `?account=` for the history of one account, with `from` and `to`; `?transaction=` for one transaction, as a deposit or a payment
names it · **size** L · **phase** 6 · [parity.md](../parity.md#manage)

The practice's own books: the chart of accounts, the history of each, transactions, and reconciling with the bank. The windows are `FormAccounting`, `FormJournal`,
`FormTransactionEdit`, `FormJournalEntryEdit`, `FormReconciles`, `FormReconcileEdit`, `FormAccountPick`, `FormAccountingSetup`, `FormAccountingAutoPayEdit`, `FrmAccountEdit` and
`FrmAccountingLock`.

**Status.** 2027-01-01. Built, with tests, in `web/src/modules/manage/accounting`, but for what stands under [What is missing](#what-is-missing). QuickBooks Online has only been seen with made-up answers, never with Intuit itself.

| What | Rule | Code |
|---|---|---|
| Who | `Accounting` to look. `AccountingCreate` for a new transaction and `AccountingEdit` for a stored one, each by the day on which it stands. Accounts, reconciles and the setup need `AccountingEdit`, whatever days it reaches. **Lock** needs `SecurityAdmin` | `useAccounts.ts` |
| Chart of Accounts | By type, with the balances on a day. Income and expenses are those of that day's year. New: the sum of each type, and the income less the expenses | `Chart.tsx`, `ledger.ts` |
| Reports | General Ledger Detail, Balance Sheet, Profit and Loss are in Reports | |
| Add, Edit | Description, type, bank number, inactive, color. A new name changes the splits of the transactions, so it is asked first. The retained earnings account keeps its type | `AccountPanel.tsx` |
| Lock | Up to and with that day nothing is entered, changed or deleted. Reconciling goes on | `LockPanel.tsx` |
| Transaction History | The newest first. Assets, liabilities and equity from the year before, income and expenses from January 1. The balances are the API's, and stay while one looks for a text or an amount: one amount exactly, two from the first to the second | `Journal.tsx`, `ledger.ts` |
| Simple | One amount between this account and another one: less than 0 goes out. Only two entries with the same memo, payee and notes, none of them reconciled | `transaction.ts` |
| Splits | Each entry in its place, with a debit or a credit. Debits and credits have to be equal. **Same for all** keeps memo, payee and notes alike. On a reconcile the account and the amounts stay | `TransactionPanel.tsx`, `transaction.ts` |
| Check number | **Next** proposes the one after the highest of that account. Nothing is reserved | `TransactionPanel.tsx` |
| Sources | A deposit is attached or detached, a payment only detached. An invoice is attached where the practice keeps them in the database; one that lies on a computer of the office can't be opened by a browser, and the page says where it is | `TransactionPanel.tsx` |
| Nothing before Save | A new transaction or reconcile that is closed leaves nothing. After a lost answer the same one goes out again, never a second | |
| Reconcile | Of an asset. Entries are marked until the difference between the statement's change and their sum is 0; only then it can be locked. All of its entries are read, however many, as what is left out would be free again | `Reconciles.tsx`, `reconcile.ts` |
| Somebody was faster | When another reconcile has cleared an entry meanwhile, the entries are read again, the marks stay, and the lock is taken off | `Reconciles.tsx` |
| Setup Accounting | The software for deposits, whether invoices go to the database, the accounts of deposits, and for each payment type those that staff may choose | `SetupPanel.tsx` |

A card number that somebody types into a memo, a payee or a note is masked by the API before it is stored.

**Operations:** `listAccountChoices`, `createAccount`, `updateAccount`, `deleteAccount`, `getAccountRegister`, `getTransactionEdit`, `saveTransaction`, `deleteTransaction`,
`getTransactionInvoice`, `getNextCheckNumber`, `getDepositList`, `listReconcilesShown`, `getReconcileEdit`, `saveReconcile`, `deleteReconcile`, `setAccountingLockDate`,
`getAccountingSetup`, `saveAccountingSetup`, `savePreferences`.

## Print Check

For a transaction out of an asset account (`FormTransactionEdit:737`, `CheckSheets`). It needs exactly one entry that takes money out of the account, a payee and a check number: what lacks is said before
anything is saved. Then the transaction is saved as it stands, and the check is printed of what is stored, on the practice's layout for checks; with several one is chosen, without one it is the one that
every practice has. The name and address on it are those of the clinic one works in, at the headquarters the practice's. Every field stands exactly where the layout has it, as the paper is printed already. **Print** can be pressed again when it didn't come out: the number stays the same. Who may not
change the transaction prints it as it was saved.

## QuickBooks Online Setup

Under `…`, with `AccountingEdit`; switching it on or off needs `Setup`, the secret `ManageHighSecurityProgProperties` (`FormQuickBooksOnlineSetup`). [Program Links](program-links.md) leads here.

- The server talks to Intuit, and no key or token comes to the page. Where the server isn't set to do it, the page says so and connects nothing.
- **Connect** saves what was changed, then shows a link to Intuit's page, which opens in a tab of its own. The person signs in there and copies the address at which the browser ended. The page
  takes it only when it belongs to this attempt. Another company than before is asked about, as its accounts go.
- Another environment or client ID disconnects first, after a question. **Disconnect** says when Intuit didn't confirm it.
- Offered for a deposit are the accounts and classes that were chosen here. They are known by their numbers, so a new name at Intuit shows by itself, and one that is gone says so.

## On paper

The history of an account with its days, and a reconcile with the practice, its day and its two balances, as they stand (`FormJournal:256`, `FormReconcileEdit:397`). The line in the audit trail goes first; without it nothing is printed.

## What is missing

| What | Why |
|---|---|
| Setup of QuickBooks | QuickBooks Desktop runs on a computer, so it needs the helper |
| A try of QuickBooks Online with a real account at Intuit | It was built against made-up answers. The Windows app catches the address of the sign-in by itself, over a port of its computer; a browser can't, so it is copied |
| More than 1,000 rows of a history at once | The newest are shown, and how many lie before them. Other days show those |
