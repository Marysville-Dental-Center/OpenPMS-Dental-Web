# Billing (`billing`)

**Address** `/billing/statements`, Billing Options `/billing/statements?view=options` · **size** L · **phase** 5 · [parity.md](../parity.md#manage)

The practice's statements: whose are made, which of them wait, and what became of them when they were sent. The windows are `FormBilling`,
`FormBillingOptions`, and, beside both, `FormBillingDefaults` with `FrmStatementSendSetup`.

## What it shows

### The Billing List

| What | Rule | Read in |
|---|---|---|
| Unsent, Sent | Unsent ones all at once. Sent ones by day, beginning with today | `FormBilling` |
| A row | Name (or "No patient" and the number, where the patient's record is gone), billing type, mode, last statement, balance, insurance estimate, amount due, payment plan due | `FormBilling` |
| Amount due | Not with `BalancesDontSubtractIns` | `FormBilling` |
| SF | The column for super families, with `ShowFeatureSuperfamilies` | `FormBilling` |
| Clinic | At first the one worked in; at the headquarters all, as the program looks there whether any clinic has statements that wait. After Create List those of whom they were made | `ControlManage:124`, `FormBillingOptions:696` |
| The order | By billing type or by name, as the server gives it | `FormBilling` |
| How many | The first 1,000; more on demand. The number is that of all | |

### Billing Options

| What | Rule | Read in |
|---|---|---|
| Whose | Clinics (at first the one worked in with its own defaults, at the headquarters all), billing types, age of the account, not billed since, balance less than, filing codes left out, and seven yes or no | `FormBillingOptions` |
| What stands on them | The days: last 30, 45, 90, all, or chosen; who stands together; since zero; Service Date View; the general message | `FormBillingOptions` |
| Defaults | The practice's. With one clinic chosen its own, as far as it has any. With several each may have its own | `FormBillingOptions` |
| Dunning messages | Of the chosen clinics; the lower one counts | `FormBillingOptions` |

### Billing Defaults

Under `…` of the list and of the options. It opens beside them.

| What | Rule | Read in |
|---|---|---|
| Statements | Start Date Last ... Days (0 to 255), intermingled, single patient, since zero, the barcode for an inserting machine. For the whole practice | `FormBillingDefaults` |
| Send new statements by themselves | By e-mail and by text: Never, Ask or Always. An Always that was never saved in this program asks first, and the page says so | `FrmStatementSendSetup` |
| Messages, Email Statements | General Message, Invoice Note, type, subject and body of the e-mail, autograph. HTML is written with the [editor of the e-mails](email-compose.md#formatted-text) and its preview. For the practice, or for a clinic | `BillingDefaultsByClinic` |
| A clinic | What it has no value of its own for follows the practice's. "Use the practice defaults" takes its own values away | `BillingDefaultsByClinic` |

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
| Preview and Print | On a row. One that was sent is shown as it was filed; without an archived image, and one that waits, is drawn now, and the page says which. "Did the statement print?": with Yes one that waits is filed in the patient's documents and counts as sent; an e-mail then becomes "InPerson" |
| Edit, Edit Selected | Status, mode, days, who stands together, notes. Only what one changes is written. One about chosen entries is edited alone |
| Undo a billing | Show the sent ones, mark them, and set their status back to unsent |
| Delete all unsent | Asks, and says how many of them wait to be printed |
| Go to Account | On a row |

In Billing Defaults: `Billing` changes them; since zero and sending by themselves need `Setup`.

| To do | Rule |
|---|---|
| Save | Only what was changed, the practice first, then each clinic. What was saved before a fault stays saved |
| Refused | Intermingled and single patient together; a number of days that is none; an e-mail in HTML whose tags don't close, or with one that is its own end (`<br/>`) |
| A clinic that leaves the practice's defaults | Starts with a copy of all six |
| How the e-mail looks | Below its body, for HTML and raw HTML: tags, colors, fonts, lists and tables. The page makes its own elements of the words, so nothing of a text gets in as markup (`web/src/app/formatted.ts`). Markup is read as for the message that goes out (`web/src/app/markup`), and what can't become one is said with its line, also at Save |
| The body of an e-mail and its type | Are saved together |
| Afterwards | Billing Options choose their days, who stands together, and the message anew |

**Differs from the window, on purpose**

| What | Why |
|---|---|
| Statement Send Setup is a part of it | One window less |

## Operations

| For | Operation |
|---|---|
| The list | `getBillingList` |
| Create, send | `createBillingStatements`, `sendStatements`, `getStatementRun`, `cancelWorkflowRun` |
| Files for the statement service | `getStatementRunFile` |
| Change, delete | `updateStatements`, `deleteStatements` |
| Print | `listStatementMailings`, `getStatementMailingDocument`, `markStatementMailingPrinted` |
| One statement on paper | `getStatement`, `createStatementDocument`, `deleteStatementDocument`, `updateStatements`, `logPrinting` |
| Dunning messages | `listDunnings` |
| Save As Default, Billing Defaults | `savePreferences`, `setClinicPrefs` |

## The page

- Send says how many go. Nothing marked means all.
- A send goes on beside the list, and its results stay there until they are closed.
- All and None are the box at the top of the list.
- Under `…`: **Print Batches**, **Defaults**, **Refresh**, **Delete all unsent**.

**Keys:** arrows move, Space marks, Enter opens a statement to change it.

**Tablet:** name, mode, amount due. **Phone:** looking only.

## On paper

**Print List**, under `…`: the list as it stands, across, and how many of how many when not all are shown. The line in the audit trail goes first; without it nothing is printed.

## What is missing

| What | Why |
|---|---|
| Email From | The server sends from the address of each clinic |
| Texting the new statements | No texting provider for statements yet. The page says so where the practice has it on |
| Printing the barcode for an inserting machine | In the Windows app. Billing Defaults turns it on |
| The pictures, the links and the practice's template in the look of an e-mail | The look shows where they stand. The server puts them in when it sends |

## Related

[billing-home.md](billing-home.md), [insurance-payments.md](insurance-payments.md)
