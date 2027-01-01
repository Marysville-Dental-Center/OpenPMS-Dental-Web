# Ortho Auto Claims (`ortho-claims`)

**Address** `/insurance/ortho-claims` · **size** M · **phase** 5 · [parity.md](../parity.md#manage)

The periodic orthodontic claims that are due, and one button that generates them. The window is `FormOrthoAutoClaims`.

## What it shows

| What | Rule | Read in |
|---|---|---|
| A row | A coverage whose next claim date is today or before: patient, carrier, months of treatment, banding, what remains, how many were sent and when, the next date | `FormOrthoAutoClaims` |
| MonthsRem | Months and days until the banding plus the months of treatment. Empty without a banding | `FormOrthoAutoClaims` |
| Clinic | Of the banding, where the practice has clinics. At first the one worked in, at the headquarters all | `FormOrthoAutoClaims` |

## What staff do

`ClaimView` opens the page and generates.

| To do | Rule |
|---|---|
| Generate Claims | Asks with how many and how much is billed. Then for each marked row a completed procedure without a fee, and its claim into Send Claims |
| Go to Account | On a row, also with a double click |

What happens to a row:

| Case | What the page does |
|---|---|
| No longer due, or due for another day by now | No claim, and it says so |
| The procedure's code is in a hidden category | No claim, and it names the code |
| No provider, as the ortho procedures were deleted | No claim, and it names the patient |
| An earlier try left the procedure | It goes on with that procedure. No second one is made |
| The claim is refused | The procedure that was made for it is taken back. The reason stands beside the patient |
| Nobody knows whether the claim was made | It waits under a question, and the same goes again. Who leaves: the procedure stays, and generating it again makes nothing twice |

Rows without a claim stay marked. A second click does nothing while the first is under way.

## Operations

| For | Operation |
|---|---|
| The list, and each row once more before its claim | `listOrthoAutoClaims` |
| The procedure and the claim | `createProcedures`, `createClaimsFromProcedures` |
| Taking a procedure back | `cancelNewProcedure` |

**Differs from the window, on purpose**

| What | Why |
|---|---|
| All rows are marked at first | Most of the time all are generated. The question says how many |
| The question has the sum | So that one sees it before |

**Keys:** arrows move, Space marks, Ctrl+A marks all, Enter opens the account.

**Tablet:** patient, carrier, number sent, next claim. **Phone:** looking only.

## Related

[claims-send.md](claims-send.md), [billing-home.md](billing-home.md)
