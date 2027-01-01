# CC Recurring Charges (`recurring-cards`)

**Address** `/billing/recurring-cards`, History `?view=history`, a run `&run=…` · **size** M · **phase** 5 · [parity.md](../parity.md#manage)

Saved cards and bank accounts that are due, their charging, and what was charged before. The windows are `FormCreditRecurringCharges` and
`FormRecurringChargesHistory`.

Charging has only been seen with made-up answers, never with a card company itself.

## What it shows

| What | Rule | Read in |
|---|---|---|
| The cards due | As the server works them out: family balance, payment plan due, repeating amount, and what would be charged | `FormCreditRecurringCharges` |
| Clinics | All at first | `FormCreditRecurringCharges:103` |
| The card | Its last four digits, never more | |
| Marked | All at first, and all again with other clinics. A card that comes later is not marked by itself | `FormCreditRecurringCharges` |
| A highlighted row | In doubt: an earlier charge may have gone out, and nobody knows its outcome | `FormCreditRecurringCharges` |
| The processors | A column for each, with more than one | `FormCreditRecurringCharges` |
| Force Duplicates | Where a processor knows it, ticked as the practice has set it up | `FormCreditRecurringCharges` |
| History | A month at first, and the clinic worked in, at the headquarters what has none; the reason stands below a charge that failed | `FormRecurringChargesHistory` |

## What staff do

`AccountModule` opens the page. Charging, settling and deleting need `PaymentCreate` for today.

| To do | Rule |
|---|---|
| A mistyped date in the filter | Nothing is charged until it is right or blank: the list would go by another date than the one that stands there |
| Charge | The button says how many marked cards and how much. The steps are below |
| Stop | After the card at which it is. Cards not reached are not charged |
| Settle one in doubt | It was charged, with the processor's transaction number; or it was not |
| Open Payment | In the history, while the payment exists |
| Delete Pending Charge | Only while it is pending, after a question |
| Go to Account | On a row, also with a double click |

### Charge

1. The list is read anew. Only cards that are marked and still due go on.
2. Each one in doubt is asked about. Cancel leaves it, and it is not charged.
3. Inactive cards, and those whose processor is not set up, are left out. The page says how many.
4. The last question: how many cards and how much.
5. The run: how many were charged and how much, how many failed, how many are in doubt.

Nothing can be started twice: Charge is busy from the first step until the run has ended, and the server holds a card while it charges it. Without an
answer to the start, or after a fault of the server, the page waits: only the very same start goes again, the server answers it with the run that there is, and the page follows that.
Who leaves instead and comes back finds a run that still goes refused, and afterwards only the cards that are still due.

## Operations

| For | Operation |
|---|---|
| The list | `listDueRecurringCharges` |
| Charge, stop | `runRecurringCharges`, `getBillingChargeRun`, `cancelWorkflowRun` |
| In doubt | `resolveRecurringChargeInDoubt` |
| History | `listRecurringChargeHistory`, `deletePendingRecurringCharge` |

## The page

- Send is called **Charge**. The two windows are views of one page.
- PatNum, PayPlan Due and Total Due are among the columns that one can show.

**Differs from the window, on purpose**

| What | Why |
|---|---|
| A last question with the count and the sum | Cards are charged, and that can't be undone here |
| The run goes on when one leaves the page | The window stops it. Here one comes back to it, and Stop ends it |

**Keys:** arrows move, Space marks, Ctrl+A marks all, Enter opens the account.

**Tablet:** name, date, charge, note. **Phone:** looking only.

## On paper

**Print List**, under `…`: the cards that are due, across (`FormCreditRecurringCharges:354`). The line in the audit trail goes first; without it nothing is printed.

## Related

[billing-home.md](billing-home.md), [billing-charges.md](billing-charges.md)
