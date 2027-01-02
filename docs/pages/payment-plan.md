# Payment plan (`payment-plan`)

Opened from [the account](account.md): what a plan is for, its terms, what it has charged, what was paid on it and what is still to come.

**Status.** 2027-01-01. Built for dynamic plans (`FormPayPlanDynamic`, with `FormProdSelect` in it), and tried with made-up patients on the API, as are the plans with a fixed schedule. Plans with a fixed schedule (`FormPayPlan`) and insurance plans too, with what is left out below. What is missing is under [Left out](#left-out). The page is `web/src/modules/account/pages/payment-plan.tsx`; its parts and rules are in `web/src/modules/account/plans`.

**Address** `/payment-plans/{PayPlanNum}`; `/payment-plans/new?patient={PatNum}` for a new one, with `&kind=insurance` for an Insurance Payment Plan · **size** L

| File | What it knows |
|---|---|
| `terms.ts` | The terms, what is wrong with them, a template, and what a save sends |
| `plan-rows.ts` | The rows of Charges Due with their running balance, the totals until today, and the production |
| `fixed.ts`, `recalculate.ts`, `credits.ts` | A fixed schedule: how it is made, made anew and made smaller, and what it is for |
| `standing.ts` | How the plan stands, in words |
| `saves.ts` | The saves, each with the version that was read (`WholeETag`) |

## Who works out what

The charges, their interest and the amount of each payment are the API's. So the page shows no charges for terms that aren't saved: they show after Save (`Projected` of `getPayPlanEdit`), and the page says so. In the Windows app Create Schedule shows them before.

What the page works out is only from what it shows: the running balance (what was charged less what was paid, as in the Windows app), Current Totals until today, and how many payments are made.

## A new plan

| Step | |
|---|---|
| **Production** | The patient's own procedures and adjustments with something left and on no plan (`getAccountCharges` with `Transfer`, `Planned`, `Unattached`, without `Offsetting`); planned work counts with its tax. A check mark puts one on the plan, **Amount Override** only a part of it. Nothing at all is allowed: then the plan is for an amount alone. **Handle Treatment Planned:** await completion, or treat as complete |
| **Terms** | Date of Agreement (today), Date of First Payment (a month from now), Down Payment, APR, either Number of Payments or Payment Amount, Charge Frequency (monthly), Interest Start Date once there is an APR, Guarantor (one of the family), Category, Note, Locked |
| **Templates** | `listPayPlanTemplates`. Its terms take the place of those typed. With clinics each says whose it is. Of a stored plan the down payment stays: With an interest rate it needs the Date of First Payment. "You cannot change the downpayment. Would you like to apply everything else from the template?" |

Typing the number of payments takes the amount away, and the other way around.

**Interest** counts from a day that one types, or after the first payments: "No interest for the first … payments" gives the day by the first payment and the frequency. **Sheet** is there with `PayPlansUseSheets`.

**Before Save,** all that is wrong at once: "Please enter a payment amount." without production, "Please enter a term or payment amount first." with it; "Payment plan date cannot be set for the future." (`FutureTransDatesAllowed`); "Please choose either Number of Payments or Payment Amt."; "Down payment must be less than or equal to total amount."; "Payment plans with APR must be locked. Remove the APR or check the Locked box." (`PayPlanRequireLockForAPR`). The rest the API checks.

## A stored plan

| | |
|---|---|
| Figures | Balance, Accumulated Due, Paid so far, Principal paid so far, Total Cost of Loan (`Figures`). Overcharged: the page names the report that shows with what |
| **Charges Due** | One row for each day on which something is due, and one for each payment, with the balance after it; **Ungrouped** shows each procedure by itself, **Hide past activity** only what is to come (at first as `PayPlansExcludePastActivity` says). Which charge is paid, and how many, the page doesn't say by itself: that is for the API to say |
| How it stands | With the feature `PayPlanReckoning` on `/payplans` the server says it (`Standing`), and the page puts it into words: at each charge "Paid", "$50.00 paid, $50.00 left" or "Paid ahead"; above the list "Overdue since 11/01/2026" and "Paid ahead: $150.00. Covers 02/01/2027 and $50.00 of 03/01/2027." |
| **Move to …** | Money of the plan that was entered for another provider or clinic than it belongs to (`ToMove`): "$80.00 was entered for Dr. A and belongs to Dr. B." The button shows what would be moved and then moves it, on one payment of 0.00 of today (`createIncomeTransfer` with `PayPlan`); needs `PaymentCreate`. What the patient owes stays the same |
| What leads on | A payment opens from its row, one of insurance its claim. Patient and guarantor lead to their accounts |
| **Delete Charge** | Under "…" of a charge, after a question. Not one with a payment, nor a down payment. With `Standing` it goes by what is paid: in full it stays; in part the question says how much, "$50.00 of this installment is paid. That money goes on to the next one. Delete it?"; of a day with several procedures each goes by its own. Edit Charge the same, and the API asks. With a fixed schedule a charge with money on it stays |
| **Edit Charge** | Under "…" of a charge, and with a right click in the account: day, principal, interest, provider, clinic and note of one without a payment. Of several on one day each has its entry, where the Windows app shows a list to choose from. With a fixed schedule only day, principal and note; with an interest rate the day needs `PayPlanChargeDateEdit`, and the principal stays. A day on which a charge is still to come is said, as that one would not be made then |
| **Add Charge** | Under "…" of the plan: the next charge to come (`Projected`), made on the day and with the amounts that stand there. "No more charges can be created." when there is none |
| **Edit** at Terms | The down payment never changes, the first day and the guarantor not once something was charged. |
| **Add** at Production | The list of a new plan, with **Remove** at what is on the plan already: its charges go with it. What has a payment stays and is named |
| **Close Plan** | Asks: "Closing out this payment plan will remove interest from all future charges and make them due immediately. Do you want to continue?" A closed plan has **Reopen** in place of Save |
| **Unlock** | Under "…" of a locked plan, with `PayPlanUnlock`; it counts when one saves |
| **Delete** | Under "…", after a question. A plan with payments stays, in the API's words |

When the plan opens and something is due that wasn't charged yet (`ChargesDue`), the page has it charged once (`issueDynamicPayPlanCharges`), as the Windows app does. If that fails it says so and doesn't try again.

When somebody else has saved the plan meanwhile, what was typed stays, and one chooses when to see the newer one.

## A fixed schedule

Insurance payment plans, and the patient plans of earlier years (`FormPayPlan`). Here the schedule is the page's work, as the API takes every charge as it is sent (`fixed.ts`: the amount of each payment rounded up to the cent, interest to the even cent at a half, the rest on the last charge, at most 2,000).

| | |
|---|---|
| **About this plan** | Insurance Plan (all of the family's, `getInsPlansToChoose`) or Guarantor, Date of Agreement, Tx Completed Amt, Category, Provider, Clinic, Note. A new plan begins with what the patient owes as its Total Amount, a month from now |
| **Terms** | Total Amount, Date of First Payment, Down Payment, APR, Interest Start Date or so many first payments without interest, Number of Payments or Payment Amount, Charge Frequency. They count once **Create Schedule** has made the charges with them, which asks when there are some; the note then says with which terms. Save says so when terms wait. A plan that is stored with a number of payments and an amount keeps both until then, also after Clear |
| **Charges Due** | Edit and Delete at every charge, also those to come, **Add Charge** and **Clear** under "…". All of it is stored with Save |
| **Tx Credits** | Of a patient plan (`FormPayPlanCredits`): its procedures with what is left before the plan, each credit below its procedure with its day, its amount and what is left after it, and Total Tx Amt. **Add** at a procedure, **Add for what is left** for all that are ticked, **Add Unattached**; Edit and Delete under "…". Work that isn't done has no day. A procedure on a dynamic plan gets none. One whose day is in the locked time stays as it is, and none gets such a day (`SecurityLockDate`, `SecurityLockDays`, `SecurityLockIncludesAdmin`, `PayPlansIncludeInGlobalLock`). Where accounting is enforced each has a procedure, but for adjustments; Close Plan doesn't ask for it. What belongs to another provider than the plan is asked about at Save. Without a schedule Total Tx Amt can become the Total Amount with one button |
| **Recalculate** | Under "…" once the plan has begun (`FormPayPlanRecalculate`, `recalculate.ts`): the charges until today stay, those to come are made anew. What was paid ahead gets a charge of today, and then either pays the next ones (Prepay) or makes the principal smaller (Pay on principal); interest anew or as it was. What is paid ahead comes off the last charge as off any other, and the principal of all charges is always the plan's: what was paid beyond it stays a credit on the plan, for the interest that is kept. A charge that is paid ahead but for a part of its interest is no adjustment, and keeps that interest. Before the day from which the plan has interest none is charged: where interest that is kept falls away by that, the panel says how much, and why |
| **Negative Adjustment** | Under "…": comes off the last charges first, as a row of its own, at most what is still to be paid. The credits become as much less, and with **Also make line item in Account Module** the account gets it too (`AdjustmentCreate`, and the type of `PayPlanAdjType` must not be denied) |
| **Close Plan**, **Reopen**, **Delete** | As with the others, with the questions of this window |

Questions of the API, as when the amounts differ, are asked as they come.

## Operations

| | |
|---|---|
| Read | `getPayPlanEdit`, `getNewPayPlanEdit`, `getAccountCharges`, `listPayPlanTemplates`, `getPayPlanCharge` |
| Move | `createIncomeTransfer` with `PayPlan`, first with `PreviewOnly` |
| Save | `saveDynamicPayPlan` and `saveStaticPayPlan` (also Close Plan and Reopen), `removePayPlanProduction`, `deletePayPlan`, all with `If-Match`; `updatePayPlanCharge`, `issueNextPayPlanCharge`, also with `If-Match`; `deletePayPlanCharges`; `issueDynamicPayPlanCharges`; `logAuditLines` when a charge of a plan with interest is opened |

All saves but `issueDynamicPayPlanCharges` need `PayPlanEdit`; the API decides.

## Left out

| | Why |
|---|---|
| Print, Sign and Print | The API draws no paper for a plan yet (G17 in [the list](../parity.md#operations-that-are-missing)). The page shows whether the plan is signed |
| The print of the Tx credits | Comes with the papers of a plan |
| A new plan for a family that is with the collection agency | The Windows app also suspends the account there. Until the page does that too, such a plan is made there, and the page says so |
| A guarantor outside the family | The list has the family |
| The card that pays the plan | Comes with Saved cards |
