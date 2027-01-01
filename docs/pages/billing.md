# Billing (`billing`)

**Address** `/billing/statements`, Billing Options `/billing/statements?view=options` · **size** L · **phase** 5 · [parity.md](../parity.md#manage)

The practice's statements: whose are made, which of them wait, and what became of them when they were sent. The windows are `FormBilling` and
`FormBillingOptions`.

## What it shows

### The Billing List

| What | Rule | Read in |
|---|---|---|
| Unsent, Sent | Unsent ones all at once. Sent ones by day, beginning with today | `FormBilling` |
| A row | Name, billing type, mode, last statement, balance, insurance estimate, amount due, payment plan due | `FormBilling` |
| Amount due | Not with `BalancesDontSubtractIns` | `FormBilling` |
| SF | The column for super families, with `ShowFeatureSuperfamilies` | `FormBilling` |
| The order | By billing type or by name, as the server gives it | `FormBilling` |
| How many | The first 1,000; more on demand. The number is that of all | |

### Billing Options

| What | Rule | Read in |
|---|---|---|
| Whose | Clinics, billing types, age of the account, not billed since, balance less than, filing codes left out, and seven yes or no | `FormBillingOptions` |
| What stands on them | The days: last 30, 45, 90, all, or chosen; who stands together; since zero; Service Date View; the general message | `FormBillingOptions` |
| Defaults | The practice's. With one clinic chosen its own, as far as it has any. With several each may have its own | `FormBillingOptions` |
| Dunning messages | Of the chosen clinics; the lower one counts | `FormBillingOptions` |

## What staff do

`Billing` opens the page.

| To do | Rule |
|---|---|
| Save As Default | The filter, the message and Service Date View as they stand, for the practice; or for the one chosen clinic, as its own. Not with several. Only what changed is written |
| Create List | Aging first, when it wasn't done today. It says how many were made, and which accounts have to be corrected first. When none fits, the choices stay |
| New email statements | Offered to be sent, or sent at once, as `StatementAutoSendEmail` says |
| Send | All that are shown, or the marked ones, after a question. Electronic ones with the whole account are asked about |
| While it sends | How far it is. One can go on working; Stop ends the run, and what is done stays done |
| Afterwards | How many went each way, who got none and why, and a button to print the rest |
| Print | One file. "Did every statement print?": only with Yes they count as sent. Until then they wait in Print Batches |
| Edit, Edit Selected | Status, mode, days, who stands together, notes. Only what one changes is written. One about chosen entries is edited alone |
| Undo a billing | Show the sent ones, mark them, and set their status back to unsent |
| Delete all unsent | Asks, and says how many of them wait to be printed |
| Go to Account | On a row |

## Operations

| For | Operation |
|---|---|
| The list | `getBillingList` |
| Create, send | `createBillingStatements`, `sendStatements`, `getStatementRun`, `cancelWorkflowRun` |
| Files for the statement service | `getStatementRunFile` |
| Change, delete | `updateStatements`, `deleteStatements` |
| Print | `listStatementMailings`, `getStatementMailingDocument`, `markStatementMailingPrinted` |
| Dunning messages | `listDunnings` |
| Save As Default | `savePreferences`, `setClinicPrefs` |

## The page

- Send says how many go. Nothing marked means all.
- A send goes on beside the list, and its results stay there until they are closed.
- All and None are the box at the top of the list.
- Under `…`: **Print Batches**, **Refresh**, **Delete all unsent**.

**Keys:** arrows move, Space marks, Enter opens a statement to change it.

**Tablet:** name, mode, amount due. **Phone:** looking only.

## What is missing

| What | Why |
|---|---|
| Email From | The server sends from the address of each clinic |
| Print List, Defaults | In the Windows app for now |
| Texting the new statements | No texting provider for statements yet. The page says so where the practice has it on |
| The barcode for an inserting machine | In the Windows app |

## Related

[billing-home.md](billing-home.md), [insurance-payments.md](insurance-payments.md)
