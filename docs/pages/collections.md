# Collections (`collections`)

**Address** `/collections`, Sent `?view=sent`, Excluded `?view=excluded`, History `?view=history` · **size** L · **phase** 5 ·
[parity.md](../parity.md#manage)

Accounts that are late, and the collection agency. The windows are `FormArManager` (Accounts Receivable Manager) and `FormTsiHistory`.

## What it shows

| What | Rule | Read in |
|---|---|---|
| Sent, Excluded, Unsent | By the billing type of the guarantor: the one marked C, the one marked CE, all others | `FormArManager` |
| The columns | Those of Display Fields for each list, or the usual ones | `FormArManager` |
| =Patient | The balance without the insurance estimate. Minimum Balance looks at it | `FormArManager` |
| The filters | Account age, minimum balance, days since the last payment, providers; Unsent: billing types; Sent: last trans type; Unsent and Excluded: insurance pending, unsent procedures, bad addresses | `FormArManager` |
| A red row | The birth date is missing or the guarantor is under 18, or the address is not complete. The agency takes neither | `FormArManager` |
| Clinic | At first the one worked in; at the headquarters the accounts without a clinic. The history too | `FormArManager:75`, `FormTsiHistory` |
| The sums | Of the accounts shown | `FormArManager` |
| History | The messages of some days, beginning with yesterday and the selected patient's family; each message field by field | `FormTsiHistory` |

## What staff do

`Billing` opens the page.

| To do | Rule |
|---|---|
| Open the page | Aging runs first, unless it was done today. Nothing can be sent until it is over |
| Run Aging | Once more on the same day only after a question |
| Send to Agency | The marked accounts, by one service. The steps are below |
| Update Agency | Suspend or Cancel, with the billing type that the accounts have from then on. Before Suspend the agency's rules stand in the question |
| Mark Excluded, Mark Unsent | The family's billing type. Back it gets the one for accounts that are paid in full |
| Save As Default | The filters of all three lists, not the providers |
| Export | The list as it shows, with its sums, as .csv or .txt |
| Go to Account | On a row, also with a double click |

### Send to Agency

1. Outstanding claims: send anyway?
2. Left out, each with its reason: a clinic without the service, no valid birth date or under 18, a bad address.
3. Older than the service is meant for (Accelerator 180 days, Profit Recovery 365): send them too, or leave them out?
4. A balance of 0 or less: send them too, or leave them out?
5. How many accounts, how much, which service, and how many are left out. Only after this question anything goes out.
6. The server knows that one went out before: send it again, or leave it out?
7. What was sent, and what was not and why. These stay marked.
8. Restrict the scheduling of the families with outstanding claims?

Cancel at any question sends nothing. A second click does nothing while the first is on its way. Without an answer of the server the page says that the
accounts may have arrived, and does not send them again by itself.

## Operations

| For | Operation |
|---|---|
| The accounts | `listReceivableAccounts` |
| Aging | `runAging`, `getAgingRunProgress` |
| Send, suspend, cancel | `sendTransworldPlacements`, `updateTransworldAccountStatus` |
| Exclude | `setFamilyBillingType` |
| Scheduling | `restrictFamilySchedules` |
| History | `listTransworldHistory`, `getTransworldMessage` |
| Save As Default | `savePreferences` |

## The page

- The three boxes "Exclude" are one filter, and the three lists and the history are views of one page.
- **PayPlan Due** and **DateTime Suspended** are among the columns that one can show.

**Differs from the window, on purpose**

| What | Why |
|---|---|
| The connection to the agency is not tested before a send | The send itself says for each clinic whether its file arrived, and what did not arrive is not marked as sent |
| On opening there is no question when aging was done today | It is asked with Run Aging |
| All clinics at once, or one | The window has one at a time |
| Several accounts can be excluded at once | The window does it one by one |

**Keys:** arrows move, Space marks, Ctrl+A marks all, Enter opens the account.

**Tablet:** guarantor, over 90 days, what the patient owes, last payment. **Phone:** looking only.

## On paper

**Print**, under `…`: the accounts of the view as they stand, across, with the day (`FormArManager:1260`, `:1842`). The line in the audit trail goes first; without it nothing is printed.

## Related

[billing-home.md](billing-home.md)
