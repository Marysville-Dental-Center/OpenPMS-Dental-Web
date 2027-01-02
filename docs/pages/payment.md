# Payment (`payment`)

Opened from [the account](account.md): what a patient pays, and which charges it pays. One enters an amount, sees at once what it pays and what is owed afterwards, and saves it, all on one page.

![A new payment of $85.00, and which charges it pays](../images/page-payment.png)

**Status.** 2027-01-01. The Windows app's windows are read (`FormPayment`, `FormPaySplitEdit`, `FormPayPlanSelect`, `PaymentEdit`). The page is `web/src/modules/account/pages/payment.tsx`; its parts and rules are in `web/src/modules/account/payments`. Paying by card and with CareCredit has only been seen with made-up answers, never with a card company or CareCredit itself.

**Address** `/payments/{PayNum}`; `/payments/new?patient={PatNum}` for a new one, with `&allocate=1` for Allocate Unearned; `?refund=1` opens Refund. What was selected in the account comes along in memory, not in the address, and is gone when the page is loaded anew. Where the app opens a payment as a panel, as its New menu does, the panel leads to the page.

| File | What it knows |
|---|---|
| `splits.ts` | What is owed, what of it this payment takes, what is proposed for an amount, and what a split can't be |
| `rows.ts` | The filter of the list, and the groups of Group By |
| `allocate.ts` | Allocate Unearned: which splits move the money |
| `pay-plans.ts` | Attach to payment plan: one plan, several, a closed one |
| `usePaymentWindow.ts`, `saves.ts` | What is read; the three saves with their keys, versions and questions |
| `PaymentForm.tsx` | The page: the cards Payment and Splits, and beside them what is owed afterwards |
| `SplitList.tsx`, `EditSplit.tsx`, `SelectPayPlan.tsx`, `Refund.tsx` | The list; one split beside it; which payment plan; money given back |
| `OpenCard.tsx` | A card that was used for the payment, and whose end isn't known yet: [cards.md](cards.md#charging-a-card) |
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
| Planned work that one checks | The split gets the type `TpUnearnedType`. **Treat Plan** is there with `PrePayAllowedForTpProcs` |
| A payment split by hand that has no split when one saves | More than the payer owes: "Apply part of payment to other family members?" gives each what they owe, the payer first and with the rest. Else one split for the payer, on a payment plan that one chooses where there are plans |
| **Prepay** | One split for the whole amount, as Unearned, in place of all others, and it is saved |

A change of the amount proposes anew, until somebody changes a split. From then on the splits stay, and the rest that is left becomes Unearned when one saves. In the Windows app Save refuses a payment with something left; with more
splits than money both refuse it.

**Allocate Unearned** is a payment of 0. What the account shows as Unearned goes to the charges that one checks: each part is a split that takes it from Unearned, with the charge's own provider first, and one that puts it on the charge. Only what is attached counts there, as in any transfer
(`IsTransfer`). The Windows app also lets other credits that are on nothing pay first; here one sees what is attached, and the API asks when a charge would be overpaid.

## Before it is saved

In this order, in the words of the Windows app: a day; none after today (`FutureTransDatesAllowed`, `AccountAllowFutureDebits`); 0 for a transfer, else an amount or splits; a payment type (with `PaymentsPromptForPayType` none is chosen at the beginning); each split on something, where the practice enforces that; the splits as much as the payment.
**A payment plan is worked out by the server alone** (feature `PayPlanReckoning` on `/payplans`; the rule stands at `getPayPlanEdit` in the API's specification). The money of a plan pays its installments from the oldest on, and nobody chooses one. So a new split on a plan goes out with the plan, the work, the provider, the clinic and who pays the plan, and names no installment; a stored one goes back as it was read. Once nobody types for a moment, the page asks with `PreviewOnly` what the plans would show with the splits on the screen: **Payment plans with this payment** has what stays open of each, what is due now, and what is paid ahead. Without the feature everything is as it was.

**More than a plan has charged** is asked about at Save and before a card is charged, each time, about what this payment adds: "The patient pays $50.00 more than this plan has charged until now. What should happen with it?" **Keep it for the next payments**, **Pay down the plan now**, or **Back to the payment**. Of several plans it is one question with an answer for each (`PlanOverpayments`).

What only the account knows is asked by the API (409 `question`): a charge that would be overpaid, Unearned below 0, a payment plan that gets more than it is owed (its answer goes into `PlanOverpayment`).

| Action | Not now |
|---|---|
| Save a new one | `PaymentCreate`, by its day |
| Save, change the amount | `PaymentEdit`, by the day of the payment. On a deposit the amount stays. With `SplitCreatePastLockDate` alone splits can be added, and nothing else |
| Delete | `PaymentEdit`; not on a deposit, unless it is 0 |
| Refund | `PaymentCreate`; not with a split below 0, nor with one on a payment plan |

## On the page

| Part | |
|---|---|
| Payment | Payment Type, Amount (one begins there), Payment Date, Paid By, Clinic, Check #, Bank-Branch, Note, Entry Date. Surcharge Fee with PayConnect where the clinic charges one, and on a payment that has one; that of a card company is not changed. Who paid can be chosen for a new payment; in the Windows app it is fixed. "Prefer this patient" pays the payer's own charges first |
| The collection agency | With Transworld enabled and the guarantor in collections (`IsGuarantorInCollections` of `getNewAdjustmentEdit`; the payment's own window doesn't say it), one answers whom the money is from before Save (`IsFromCollections`) |
| Splits | Outstanding or Treat Plan, Group By None, Provider, Clinic and Provider, and a filter: days, patients, providers, clinics, types, an invoice, codes, amounts, **Show All Charges** for those with nothing left too, and only what this payment is on. A column head sorts. A check mark pays a charge as far as the money goes; an amount pays a part. An amount, of a charge or of a group, is laid when one leaves its field, presses Enter or saves, and not at each key; until then it counts as unsaved. Then the field shows what the payment has there, which is less where less was paid ahead. What is typed wrong goes when an amount or a check mark of the same charge or its group takes its place. In a group's own line an amount goes over its charges in the order of the list: each that owes gets what it has left without this payment, and what is more goes on the last of these. A negative amount goes to the credits in the same way. Where none has anything left the last charge takes it. Nothing is divided by shares, and a charge that gets nothing gets no split (the cases: `group-amount.json`). Whether a charge gets too much is asked when one saves, but not for a charge of an older payment plan, one that isn't dynamic. While some charges are marked, the line **Marked** above the total has their sum. **AmtEnd** is what is left before this payment. Below stand the splits that are on no charge. A long list shows its first 100 charges and all that the payment is on; the others wait below with their sum, 100 more at a time or all. **Hide Splits** leaves only the sum, with `PaymentWindowDefaultHideSplits` from the beginning. Another clinic of the payment can go to all its splits |
| Edit Payment Split | Beside the list: patient, provider, amount, **Remainder**, unearned type, clinic, another family, payment plan, and what it is attached to, with what remains there. What it is attached to holds its patient and type, and where the practice enforces splits its provider and clinic; **Edit Anyway** frees them, with `Setup`. Money paid ahead has no provider, unless `AllowPrepayProvider`: choosing one takes the other off. Its Save changes the page; nothing is stored before the page is saved |
| Attached to Payment Plan | The plans of whom the split is for, and those that its procedure or adjustment is on (`listPayPlans`); from another family those that this family pays; for a payment plan prepayment dynamic ones; never one of insurance. Attached to work that is on the plan too, it stays on it. Where the server works the plans out, the split becomes that of who pays the plan, and choosing somebody else asks: "The plan is paid by Alex Rivera. This payment would count on Sam Rivera's account, and on the plan."; the panel shows no installment |
| After this payment | The balance of the family as the account shows it, and as the splits change it. Hidden unearned types don't count. With a split on a payment plan it says that the balance shows after Save, as it depends on `PayPlansVersion`. Without the permission Account Module, or where the account can't be read, that stands in its place |
| Deposit | The deposit, the accounting entry and the recurring charge, to read |

After a new claim Allocate Unearned opens by itself (`ShowAllocateUnearnedPaymentPrompt`, something Unearned, and a part of the claim that the patient owes). The claims of the other plans are made when one saves or cancels it.

After Save a new payment stays open at its own address, with **Print Receipt**; Allocate Unearned leads back to the account. When somebody else has saved the payment meanwhile, what was typed stays, and one chooses when to see the newer one.

**The clinic of a new payment**, also of Allocate Unearned, goes by the preference `PaymentClinicSetting`, one rule in `app/paymentClinic.ts`: the clinic one works in, the patient's, or the one worked in and at the headquarters the
patient's. Without clinics it is none, also for a patient who still has one. In the Windows app who pays is fixed once the window is open. Here another **Paid By** can be
chosen, and takes its clinic along, as long as nobody has chosen one: a difference on purpose. Where it goes by the clinic one works in and that isn't known yet, no payment can be
begun, and the page says so.

**Pay into Account** shows where the practice books payments of this type by itself (`AccountingAutoPays`), for a new payment or one that gets another type; the first account is chosen. **Apply to Recurring Charge** names the payer's cards that have one, and then the day of the charge: this month's or the last one's, of several days in the month each one's last two, by the week those of two months. That day is the payment's too, unless the preference `RecurringChargesUseTransDate` says otherwise. **Mark as Processed** is for a payment from online. In a split **Remainder** makes the splits as much as the payment.

**None (Income Transfer)**, the last payment type of a new payment, makes it one of 0: each split takes money from where it is, below 0, or puts it where it belongs. Only what is attached counts there. [Income Transfer](income-transfer.md) finds such splits by itself.

**ACH status** stands beside the entry date of a payment that PaySimple takes from a bank account. **...** > **Check ACH status** asks PaySimple now (`checkPaySimpleAchPayment`); a new status and its line in the note are then on the page.

**Print Receipt** shows what the card company gave for the payment (`Payment.Receipt`) as a strip of paper, and prints it; the audit trail hears of it. **E-Mail Receipt**, where the practice allows it (`AllowEmailCCReceipt`), opens a new e-mail to the patient with the same paper, from the address of the patient's clinic, else of the practice, also when one has an address of one's own.

**Refund (work not performed)** is Refund with what comes off the account: for each split on a procedure or an adjustment an adjustment of the type `RefundAdjustmentType`, which one can change or leave out. Both go in one save.

**Charge card...** opens the panel Card, and Return and Void are for a payment by card: [cards.md](cards.md#charging-a-card).

## Not here yet

| | |
|---|---|
| Another account for a stored payment that keeps its type | The Windows app can't either |
| A filter for the splits of this payment (patient, provider, clinic, amount), which brings them to the top and colors them | It is to be built. What the payment is on always shows, and **Only what this payment is on** leaves nothing else |
| Taking **Apply to Recurring Charge** off a stored payment | It is to be tried with the server first |
| Making a stored payment of 0 an income transfer (**None**) | It is to be built. A new one can be |
