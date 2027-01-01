# Payment (`payment`)

Opened from [the account](account.md): what a patient pays, and which charges it pays. One enters an amount, sees at once what it pays and what is owed afterwards, and saves it, all on one page.

**Status.** 2027-01-01. The Windows app's windows are read (`FormPayment`, `FormPaySplitEdit`, `FormPayPlanSelect`, `PaymentEdit`). The rules are built in `web/src/modules/account/payments`; the page follows.

| File | What it knows |
|---|---|
| `splits.ts` | What is owed, what of it this payment takes, what is proposed for an amount, and what a split can't be |
| `rows.ts` | The filter of the list, and the groups of Group By |
| `allocate.ts` | Allocate Unearned: which splits move the money |
| `pay-plans.ts` | Attach to payment plan: one plan, several, a closed one |
| `payment-save.ts` | The fields, what has to be put right first, what is sent, and why something can't be done with a payment now |

## What an amount pays

What is left of each charge comes from the API (`AccountCharges` of `getNewPaymentEdit` and `getPaymentEdit`, without this payment's own splits). The page takes off only the splits that are on the screen.

| | |
|---|---|
| A new payment | What was selected in the account first, then the oldest, each up to what is left of it. What remains is Unearned (`PrepaymentUnearnedType`), on no provider |
| Never by itself | Planned work, and a payment plan's charge for planned work |
| Who splits by hand (`RigorousAccounting` is 2) | Nothing is proposed. What is on no charge goes to the patient's provider |
| Money given back, or no amount | Nothing is proposed |
| A charge of a payment plan | The split is on who pays the plan; with `PayPlansVersion` 4 on the patient |
| Planned work that one checks | The split gets the type `TpUnearnedType` |

A change of the amount proposes anew, until somebody changes a split. From then on the splits stay, and the rest that is left becomes Unearned when one saves. In the Windows app Save refuses a payment with something left; with more
splits than money both refuse it.

**Allocate Unearned** is a payment of 0. What the account shows as Unearned goes to the charges that one checks: each part is a split that takes it from Unearned, with the charge's own provider first, and one that puts it on the charge. Only what is attached counts there, as in any transfer
(`IsTransfer`). The Windows app also lets other credits that are on nothing pay first; here one sees what is attached, and the API asks when a charge would be overpaid.

## Before it is saved

In this order, in the words of the Windows app: a day; none after today (`FutureTransDatesAllowed`, `AccountAllowFutureDebits`); 0 for a transfer, else an amount or splits; a payment type; each split on something, where the practice enforces that; the splits as much as the payment.
What only the account knows is asked by the API (409 `question`): a charge that would be overpaid, Unearned below 0, a payment plan that gets more than it is owed (its answer goes into `PlanOverpayment`).

| Action | Not now |
|---|---|
| Save a new one | `PaymentCreate`, by its day |
| Save, change the amount | `PaymentEdit`, by the day of the payment. On a deposit the amount stays. With `SplitCreatePastLockDate` alone splits can be added, and nothing else |
| Delete | `PaymentEdit`; not on a deposit, unless it is 0 |
| Refund | `PaymentCreate`; not with a split below 0, nor with one on a payment plan |
