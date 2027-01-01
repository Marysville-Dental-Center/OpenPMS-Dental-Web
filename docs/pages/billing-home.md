# Billing, what waits (`billing-home`)

**Address** `/billing` · **size** S · **phase** 5 · [parity.md](../parity.md#manage)

All that waits for billing, in one place. In the Windows app these are buttons of the Manage module. The Billing List itself is
[billing.md](billing.md).

## What it shows

| Group | Lines |
|---|---|
| Claims | Send Claims, Claims held, Ortho Auto Claims |
| Patients | Statements, Charges, CC Recurring Charges, Collections |
| Insurance payments | ERAs, Batch Insurance |
| Money received | Card Transactions, Deposits |

At the top **Procs Not Billed** and **Outstanding claims** lead to these reports. Under `…`: **Import Ins Plans (834)**, and **Canadian claims** where
the practice is in Canada.

| What | Rule |
|---|---|
| A line | Opens its page. One can open it in a second tab |
| A missing permission | The line stays and names the permission |
| What isn't here yet | The line is marked "Windows app" |
| The number | How many statements wait |

## Operations

| For | Operation |
|---|---|
| Statements that wait | `getBillingList` with `Limit=0`: the count alone |

## What is missing

| What | Why |
|---|---|
| The other numbers, what is owed by age, and the last aging | They come together in one answer, with the server after 1.0.0. One request for each line would be about 14 |

**Keys:** Tab goes from line to line, Enter opens.

**Tablet and phone:** the groups stand below each other.
