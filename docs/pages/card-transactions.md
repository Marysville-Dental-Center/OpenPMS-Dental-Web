# Card Transactions (`card-transactions`)

**Address** `/billing/card-transactions`, all of some days `?view=all`, one save that stopped `?save=…` · **size** M · **phase** 5 ·
[parity.md](../parity.md#manage)

Every card that was run, at the desk, in the patient portal or by a recurring charge, and what somebody has to settle. The windows are
`FormCardTransactions`, `FormCardTransactionSettle` and the patient portal's `FormXWebTransactions`.

## What it shows

| What | Rule | Read in |
|---|---|---|
| To settle | What somebody has to act on, of all days: cards of which nobody knows whether they were charged, approvals that are not on the account, recurring charges in doubt, and saves of an account that stopped | `FormCardTransactions` |
| All | Of some days, beginning with today, with the patient portal's payments. One that was run at the desk through a web page is there once | `FormCardTransactions` |
| What comes first | To settle, when there is something. Otherwise today | `FormCardTransactions` |
| The card below the list | What happened, where to look for it, and what to do | `FormCardTransactions` |
| The card | Its brand and last four digits, never more | |
| Filters | Card company, clinics, patient; for All also days and status | `FormCardTransactions` |

## What staff do

`AccountModule` opens the page. Settling a card needs `PaymentCreate` for today. A save that stopped needs the permission that it had needed itself.

| To do | Rule |
|---|---|
| Settle | A question and its answers. None is chosen beforehand |
| Open Payment, Go to Account | On a row |
| Refresh | The list is read anew |

| The question | Its answers |
|---|---|
| Was this card charged? | It was, with the company's number and the amount: the payment goes on the account. Or it was not, asked once more |
| Is the payment on the account already? | Yes: one chooses which, those of the same amount first. Or no: it goes on the account now |
| Is the account right now? | For one that is there in part: somebody has put it right by hand |
| Is this done? | For what somebody had to look at |
| A save that stopped: finish it? | The server does what is missing, or leaves the account as it is |
| Is it the same one, or are there two? | When another one was entered since |

When an account has a payment already that may be this charge, the page shows it and asks whether it is this one. Without an answer of the server the page
says that it may be settled by now, and does not send it again by itself.

## Operations

| For | Operation |
|---|---|
| The lists | `listCardTransactions`, `listLedgerSaves`, `listPortalPayments` |
| Settle | `settleCardTransaction`, `resolveRecurringChargeInDoubt`, `settleLedgerSave` |
| The payments to choose from | `listPayments` |

**Keys:** arrows move, Enter opens the account.

**Tablet:** status, patient, amount, when, payment. **Phone:** looking only.

## What is missing

| What | Why |
|---|---|
| Void and Return of a portal payment | With the payment by card. Until then in the Windows app |
| CareCredit, Online Payments, X-Charge Reconcile | In the Windows app for now. They are views of this page where a practice uses them |
| An answer that a computer keeps | The server asks the card company for the web page, so no computer has one |

## Related

[recurring-cards.md](recurring-cards.md), [billing-charges.md](billing-charges.md)
