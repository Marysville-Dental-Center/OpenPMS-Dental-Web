# Deposits (`deposits`)

**Address** `/deposits`, one slip `/deposits?deposit=…` · **size** M · **phase** 5 · [parity.md](../parity.md#manage)

Deposit slips: the old ones, the payments that a new one takes, and the slip itself. The windows are `FormDeposits` and `FormDepositEdit`.

Sending to QuickBooks Online has only been seen with made-up answers, never with Intuit itself.

## What it shows

| What | Rule | Read in |
|---|---|---|
| The list | Date and amount; the clinics where the practice has them; QuickBooks while a send isn't settled, and with QuickBooks Online **Not sent** for each that isn't | `FormDeposits` |
| Clinics | Above the list, for its slips only: at first the one worked in, at the headquarters those with a payment of no clinic. A slip without any payment is always there | `FormDeposits:49` |
| Payments of a new slip | From the start date on, not on a slip yet, of the types that go on slips | `FormDepositEdit` |
| Patient payments | Date, patient, type, check number, bank-branch, amount | `FormDepositEdit` |
| Insurance payments | Date, carrier, type, check number, bank-branch, amount | `FormDepositEdit` |
| Amount, Item Count | Of the marked ones, at once | `FormDepositEdit` |
| Bank Account Info | The practice's, or the clinic's | `FormDepositEdit` |
| Auto Deposit Account | With `ShowAutoDeposit` | `FormDepositEdit` |
| Deposit into Account | For a new slip, when deposits are linked to the accounting of the program | `FormDepositEdit` |

## What staff do

`DepositSlips` opens the page. Saving and deleting need it for the day that the slip has, and for a new day.

| To do | Rule |
|---|---|
| Choose payments | All are marked at first. What one takes out stays out when the list is read anew |
| Start Date | Kept for the next slip |
| Types | None chosen means all. Without the payments of insurances: the box at the top of their list |
| Clinic | At first the one worked in, at the headquarters all (`FormDepositEdit:121`). Another clinic brings its bank account; what is typed elsewhere on the slip stays |
| Find a payment | By a part of the check number or of the amount. What is found is bold, and the list goes there |
| Save | At least one payment. More than a slip has lines for is asked about |
| A stored slip | Its payments and its amount stay. Date, batch, bank account info, memo and the auto deposit account may change |
| Email PDF | The slip on paper goes along with a new message. It is about no patient, and one types to whom. It goes out from the address of the clinic one works in, else of the practice, also when one has an address of one's own (`FormDepositEdit:887`, `:905`) |
| Send QBO | Where QuickBooks Online is the deposit software: accounts and class, those of its setup (`FormDepositEdit:447`, `FormQBAccountSelect`). One that was sent already goes again only after a question. When no clear answer came it is **Check QBO**: the page looks at once what is there of the same date and amount, and says so when it can't. One that was made before the slip was sent is another deposit and can't be chosen; of one without a time the page says that it isn't known, and it can be chosen. Once it has answered, or can't be asked, a person says whether it is there, and nothing goes again before that. After Save of a new slip it opens by itself (`FormDepositEdit.Routed`, `SaveRouted`), and a slip that isn't sent says **Not sent to QuickBooks Online yet** as long as that is so. From two weeks before the connection ends each slip says on which day (`WarnIfQboConnectionExpiresSoon`) |
| Delete | Asks first. Refused, with the reason, once accounting has locked or reconciled it. The payments can be deposited again |

## Operations

| For | Operation |
|---|---|
| The list | `getDepositList` |
| A new slip | `getNewDepositEdit`, `saveDeposit`; the start date `savePreferences` |
| A stored one | `getDepositWhole`, `saveDeposit`, `deleteDeposit` |
| Print, Email PDF | The web server's paper; `logPrinting` for a print |

## The page

- List, payments and slip stand beside each other. The new slip is the first line of the list, with its sum.
- The newest stands first. The Windows app has it at the end and scrolls there.
- When somebody else takes a payment meanwhile, a line says so, with **Refresh**. The marks stay.

**Keys:** arrows move, Space marks, Ctrl+A marks all.

**Tablet:** the old slips stand below. **Phone:** one below the other.

## What is missing

| What | Why |
|---|---|
| Send to QuickBooks Desktop | It runs on a computer, so it is for the Windows app. With QuickBooks Online a slip is saved first, and sending it is asked about then |

## Related

[insurance-payments.md](insurance-payments.md), [billing-home.md](billing-home.md)
