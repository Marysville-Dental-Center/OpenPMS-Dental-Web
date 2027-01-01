# Income Transfer (`income-transfer`)

Opened from the menu of **Take payment** in [the account](account.md), where the practice shows it (`ShowIncomeTransferManager`). It moves money that is there to the provider, the patient or the procedure
that it belongs to. Nobody is charged, and what the family owes stays the same.

**Status.** 2027-01-01. The Windows app's window is read (`FormIncomeTransferManage`). Built in `web/src/modules/account`, against made-up answers, and tried with the API's trial server: preview, transfer, and the payment that it makes.

**Address** `/patients/{PatNum}/income-transfer`. It needs `AccountModule`; a transfer needs `PaymentCreate`, by the day that is chosen.

| File | What it knows |
|---|---|
| `transfer/income.ts` | The groups and their sums, why a transfer can't be made, what is sent, what the question says |
| `transfer/saves.ts` | The saves; also the transfer after a claim was received |
| `pages/income-transfer.tsx` | The page |

## The page

| Part | What |
|---|---|
| As of | The day of the transfer, and the last day that counts. At first today |
| Provider/Family Balances | By patient, provider and clinic what is owed, what is paid, and the rest. A group that comes to nothing isn't there. **Show Breakdown** adds the entries of each group |
| Existing Transfers | Payments of 0.00 without a type, of everybody in the family, with the clinic where the practice has clinics. Double click opens one as the payment that it is |
| Transfer | By what is attached to what |
| Transfer FIFO (under **...**) | The whole credit onto the oldest charges. Not where the practice enforces rigorous accounting fully |

When the API names a problem of the account, both can be pressed, and the API says what stands against the transfer.

## What is asked and sent

| What | Operation | When |
|---|---|---|
| The balances | `getAccountCharges` with `Scope=Family`, `Transfer` and `AsOf` | On opening, for each day, after a save |
| The transfers | `listPayments` with the family and `PayType=0` | As above |
| What insurance paid by total goes onto its procedures | `transferClaimsPayAsTotal` | Before the preview, when there is some, after a question, with `PaymentCreate` for today. A refusal is named, and the rest goes on |
| The preview | `createIncomeTransfer` with `PreviewOnly` | At Transfer. Nothing is written. What a prepayment has for a moment only isn't shown, and doesn't count in the sum |
| The transfer | `createIncomeTransfer` with the preview's `Basis`, and with the clinic that the question names | After Yes. With `account_changed` the preview is made and shown anew |
| After a claim was received | `createIncomeTransfer` with `Logic` `ClaimReceived` | After Enter Payment in [a claim](claim.md), before Finalize Payment begins. Who may not enter payments hears nothing of it |

**The clinic of a transfer** is that of any payment (`PaymentClinicSetting`, one rule in `app/paymentClinic.ts`): the one worked in, the patient's, or the one worked in and at the headquarters the patient's. Without
clinics it is none. The question names it. As long as the clinic one works in isn't known, and it goes by that, Transfer waits and says why. The transfer after a claim was received goes with the clinic one works in,
and the API applies the setting; where it isn't known nothing is moved, and the page says so.

Without an answer the page says that the transfer may be made already, and repeats nothing.

## Different from the Windows app

| What | Windows app | Here | Why |
|---|---|---|---|
| Before a transfer | Transfer moves the money at once | A question shows from where and to where how much goes | It is decided in the design that what moves money shows it first |
| Payments by total | They go onto the procedures when the window opens | At Transfer, after a question | Opening a page changes nothing |
| Existing Transfers | The oldest first, the view at the end | The newest first | As all lists of a page that is read from above |
