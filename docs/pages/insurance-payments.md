# Batch Insurance (`insurance-payments`)

**Address** `/insurance/payments`, one payment `/insurance/payments?payment=…` · **size** L · **phase** 5 · [parity.md](../parity.md#manage)

Checks and transfers of insurance companies, each with the claims that it pays. The windows are `FormClaimPayList`, `FormClaimPayBatch` and
`FormClaimPayEdit`.

## What it shows

| What | Rule |
|---|---|
| The list | The last ten days at first, of all clinics, oldest first, the newest in view. Clinic and payment group; the newest 1,000, older ones on demand |
| A row | Date, type, amount, partial, carrier, group, clinic, note, whether the EOB is scanned |
| A payment | Its data, and how much of its amount is attached |
| Attached claims | Number, service date, clinic, status, carrier, patient, fee, payment, in the order of the EOB |
| Outstanding claims | Sent claims and received ones with an amount that is on no payment. Carriers that begin with the payment's stand first |

## What staff do

Whoever may open the list may open a payment.

| To do | Rule |
|---|---|
| Add | `InsPayCreate`. Type, amount, date, date issued, check number, bank-branch, carrier, group, note. The clinic is at first the one worked in, at the headquarters "Unassigned" (`FormClaimPayList:113`). Then the claims are attached |
| What must be there | A date, not in the future unless `AllowFutureInsPayments`; a carrier; an amount, also 0.00; a type. Fields that the practice requires are asked about |
| Deposit | With `ShowAutoDeposit` one is made with the payment (`DepositSlips`), but not for a type that is left out of deposits |
| Attach | The marked outstanding claims, below the others. Only what is received has an amount |
| Enter payment | Opens a claim that is not received yet. Back on this page it is attached |
| Order | Up and Down, also for several |
| Detach | Asks; the claim is outstanding again |
| Save | Off until the claims come to the amount. Then the payment is locked, and claims of a further insurance are named, unless `PromptForSecondaryClaim` asks for them elsewhere |
| A locked payment | `InsPayEdit` for its date. Another amount is asked about, and makes the payment partial again |
| EOB | Look at it (also from the claim), add a file, delete it. A file whose answer was lost is asked about before it is added again, and is there only once |
| Delete | Asks. Not with an EOB, and not on a deposit. One that was just made from a claim or an ERA goes with its EOBs |
| Go to Account | On a claim's row |

## Operations

| For | Operation |
|---|---|
| The list | `listInsurancePayments` |
| A payment | `getClaimPaymentEdit`, `listOutstandingClaims` |
| EOB | `listEobAttaches`, `getEobFile`, `attachEob`, `getEobAttach`, `deleteEobAttach` |
| Save | `createClaimPayment`, `updateClaimPayment`, `deleteClaimPayment` |
| Claims | `attachClaimsToClaimPayment`, `detachClaimsFromClaimPayment`, `setClaimPaymentRowOrder` |
| After a payment made from a claim or an ERA | `finalizeClaimPaymentDates` |
| Aging | `updateFamiliesAging` with `AgingCalculateOnBatchClaimReceipt` |

## The page

- Payments whose claims don't come to their amount can be shown alone.
- A new payment is typed at the right, beside the list. **Save and attach claims** opens it.
- Under the amount stands what is attached and what is still missing.
- The outstanding claims are looked for by carrier, name or claim ID.
- Clinics only where there are any.

**Keys:** arrows move, Space marks, Enter opens the claim.

**Tablet:** date, carrier, amount, partial. **Phone:** looking only.

## A payer's card

**Charge card...** in the data of a payment, once it has an amount, a date that the practice takes and a carrier, as a charge isn't taken back (`FormClaimPayEdit:316`). All that Save needs is checked before the
panel opens: also the payment type, the date of the deposit that is made with the payment, and the permissions for both days. Another amount or clinic of a payment that is stored is saved first, as it
can be refused: the amount on a deposit, the clinic once claims are attached. The panel is that of a patient's
card ([cards.md](cards.md#charging-a-card)), at a terminal or on the card company's page. No patient pays and no card is kept. What the company answered goes into the note, and the page says that the
payment has to be saved now: nothing else knows of the charge but [Card Transactions](card-transactions.md). Such a charge has only been seen with made-up answers, never with a card company itself. Before a card is charged once more for the same payment the page asks, also when nobody knows yet how the
first charge ended.

## What is missing

| What | Why |
|---|---|
| Scanning an EOB from the page | With the scanners in the network. A file can be added now |
| A payer's card with X-Charge or PaySimple | Their programs run on a computer: the Windows app |

## Related

[eras.md](eras.md)
