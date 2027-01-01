# Card Transactions (`card-transactions`)

**Address** `/billing/card-transactions`, all of some days `?view=all`, one save that stopped `?save=…`,
`?view=online`, `?view=carecredit`, `?view=xcharge` · **size** M · **phase** 5 ·
[parity.md](../parity.md#manage)

Every card that was run, at the desk, in the patient portal or by a recurring charge, and what somebody has to settle. The windows are
`FormCardTransactions`, `FormCardTransactionSettle`, the patient portal's `FormXWebTransactions`, and, each as a view, `FormOnlinePayments`,
`FormCareCreditTransactions` and `FormXChargeReconcile`.

Returns and voids, those of portal payments too, and CareCredit's refund page have only been seen with made-up answers, never with a card company or CareCredit itself.

## What it shows

| What | Rule | Read in |
|---|---|---|
| To settle | What somebody has to act on, of all days: cards of which nobody knows whether they were charged, approvals that are not on the account, recurring charges in doubt, and saves of an account that stopped | `FormCardTransactions` |
| All | Of some days, beginning with today, with the patient portal's payments. One that was run at the desk through a web page is there once | `FormCardTransactions` |
| What comes first | To settle, when there is something. Otherwise today | `FormCardTransactions` |
| The card below the list | What happened, where to look for it, and what to do | `FormCardTransactions` |
| The card | Its brand and last four digits, never more | |
| Filters | Card company, clinics (all at first), patient; for All also days and status | `FormCardTransactions` |

### The other views

CareCredit and X-Charge show only where the practice uses them.

| View | What it shows | Read in |
|---|---|---|
| Online Payments | What patients paid online: at first those that wait, of the last 30 days. By status, source and clinic: at first the one worked in, at the headquarters all | `FormOnlinePayments` |
| CareCredit | Transactions; the QuickScreens of the batch by state; its errors, with or without the acknowledged ones. At first of the clinic worked in, at the headquarters those without one | `FormCareCreditTransactions` |
| X-Charge | Transactions without a payment, payments without a transaction, batch totals that differ, and all of both | `FormXChargeReconcile` |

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

In the other views:

| To do | Rule |
|---|---|
| Open Payment | In the payment itself staff mark it as processed. Online Payments need `PaymentCreate` for today |
| Reprocess | The marked batches that expired are asked for once more |
| Acknowledge | The marked errors. It says how many may not be tried again, as the merchant is closed |
| Import Transactions | The report of X-Charge, read on this computer; of a card's number only the last four digits are sent. A line that is not as X-Charge writes it refuses the file. The same file can be imported again. Needs `Accounting`, as the whole view |

When an account has a payment already that may be this charge, the page shows it and asks whether it is this one. Without an answer of the server the page
says that it may be settled by now, and does not send it again by itself.

## What goes back

- **A portal payment by X-Web:** Void and Return in the menu of its row, for the day's `PaymentCreate`. It goes the way of any card ([cards.md](cards.md#charging-a-card)), by X-Web's own number of it, so no card is
  looked for (`PortalPaymentL`). What is returned belongs to the clinic that the payment has by now; a void goes by that of the portal's charge.
- **A purchase with CareCredit:** Process Refund, for the day's `PaymentCreate`, opens CareCredit's page in a tab of its own, and one at a time. Its result is asked for when somebody says that they are done, or closes the panel, and is said either way; the server's job asks
  again later (`CareCreditL.RefundTransaction`).

## Operations

| For | Operation |
|---|---|
| The lists | `listCardTransactions`, `listLedgerSaves`, `listPortalPayments` |
| Settle | `settleCardTransaction`, `resolveRecurringChargeInDoubt`, `settleLedgerSave` |
| The payments to choose from | `listPayments` |
| Online Payments | `listOnlinePayments` |
| CareCredit | `listCareCreditResponses`, `reprocessCareCreditBatches`, `acknowledgeCareCreditErrors` |
| X-Charge | `listXChargeDifferences`, `importXChargeTransactions` |

**Differs from the windows, on purpose**

| What | Why |
|---|---|
| X-Charge's five reports are one list with a choice | Each row leads to the account or the payment |

**Keys:** arrows move, Enter opens the account.

**Tablet:** status, patient, amount, when. **Phone:** looking only.

## What is missing

| What | Why |
|---|---|
| Void and Return of what PayConnect's portal took | That portal is no longer supported, in no program. The entry says where it is done |
| An answer that a computer keeps | The server asks the card company for the web page, so no computer has one |

## Related

[recurring-cards.md](recurring-cards.md), [billing-charges.md](billing-charges.md)
