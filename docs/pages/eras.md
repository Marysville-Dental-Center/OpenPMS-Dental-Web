# ERAs (`eras`)

**Address** `/insurance/eras`, one ERA `/insurance/eras?era=…` · **size** L · **phase** 5 · [parity.md](../parity.md#manage)

What payers sent electronically about their payments. The list, one ERA with its claims, and the payment of one claim. The windows are
`FormEtrans835s`, `FormEtrans835Edit`, `FormEtrans835ClaimEdit`, `FormEtrans835ClaimPay`, `FormEtrans835ClaimSelect`, `FormEtrans835ProcEdit` and
the two lists to pick from, `FormEtrans835PickEob` and `FormEtrans835PickEra`.

## What it shows

### The list

| What | Rule |
|---|---|
| Which | The last seven days at first, of all clinics. The newest 1,000; older ones on demand |
| A row | Patient, or how many claims; carrier; status; date; amount, empty when it can't be read; clinic; payment method; control ID; note |
| Status | Unprocessed, Partial, NotFinalized, Finalized. `Finalized*`: some or all of its claims were detached |
| Clinic | That of its matched claims: "(Multiple)" for several, "Unassigned" for claims without one, empty while none is matched |
| Set up | `EraRefreshOnLoad` reads the list when the page opens, `EraShowStatusAndClinic` has the two columns, `EraShowControlIdFilter` the control ID |

### One ERA

| What | Rule |
|---|---|
| Several payments in one message | One is chosen first |
| The sums | The claims less the provider's adjustments must be the payment. The page says whether they are |
| A claim's state | Yes, No, a part, detached, or without a match. A part entered, and a payment that may be this one, say at once what to do |
| Columns | Those of the display fields for ERA claims. Recd and Patient are always there |
| A provider's adjustment | NPI, period, reason, reference, amount |
| What can't be read | Its words stand above. An amount that can't be read is empty, and so is each sum with it |
| One claim, one procedure | What the payer says of it: adjustments with their reasons, remarks, adjudication, supplemental amounts |

### The payment of a claim

What the payer wrote stands above, what goes on the account below. Columns: split, date, provider, code, tooth, description, fee, deductible,
allowed, payment, write-off, status, payment attached, pay tracking with `ClaimEditShowPayTracking`, remarks.

## What staff do

`InsPayCreate` opens the page.

| To do | Rule |
|---|---|
| Auto Process | One or several, only while not finalized; `InsPayCreate` for today, and `DepositSlips` when deposits are made by themselves. Afterwards it says how many claims were entered, whether the payment was made, and what is left |
| Open a claim | One that is entered opens the claim (`ClaimView`). One with a match opens its payment. One without: pick the patient's claim |
| Pick a claim | The patient's claims, newest first. The one that is likely is marked. Another fee, or a day outside the payer's, is asked about |
| Claims that the payer split | The parts are matched together |
| Detach Claim | Also several. It takes no payment back, and says so when a claim is received |
| Find Claim Matches | For claims that are detached: looked for again, and what is found is stored |
| Go to Account, EOB Details | On a row |
| Add Tracking Status | On a row. A claim that isn't matched is picked first, and is matched by it. The note begins with what the payer remarks. With an error code the claim is detached again (`FormEtrans835Edit:469`) |
| Enter a payment | The rows are proposed by the server. Deductible puts all of it on one row, Write-off what the payer leaves open, each after the amounts were checked |
| Split Claim | Procedures without a payment go on a claim of their own |
| Save | Asked when the sums aren't the payer's, and before anything is paid twice. Then the next claim follows |
| Finalize Payment | Once each claim is entered or detached. It makes the insurance payment; its data and its claims come next. Cancel takes the payment away again |
| Delete | Not with received claims; asks |
| Note | Saved with the page |
| Raw Message | As it came, to read |

## Operations

| For | Operation |
|---|---|
| The list | `getEraList`, `getEraAutoProcessedReport` |
| One ERA | `getEraEdit` with `Parts` `Print` for paper, `getEtransMessageText`, `updateEtransNote`, `deleteEra` |
| Matches | `getEraClaimChoices`, `attachEraClaim`, `detachEraClaim` |
| Payments | `previewEraClaim`, `receiveEraClaim`, `splitEraClaim`, `autoProcessEra` |
| The insurance payment | `finalizeEraPayment`, then [the insurance payment](insurance-payments.md) |
| Aging | `updateFamiliesAging` with `AgingCalculateOnBatchClaimReceipt` |

## The page

- Statuses are one choice of three: Open, Finalized, All. Single ones are under Status in `…`.
- **Refresh** and **Automatable Carriers Only** are there too.
- Marked ERAs are posted together; the bar says how many.
- Claims keep their place while the page is open.
- Finalize Payment is off until each claim is entered or detached. The reason is at the button.
- Who paid, and how, stands in two rows; the address and the note open below them.
- The payment of a claim stands beside the page. Typing begins in the payment, or in the allowed amount where the plan has a fee schedule for it.
  Pay Tracking and Remarks are under Columns, and the days show where they differ.
- The sums stand where the amounts are typed, and say **Equal** or which one isn't.

**Keys:** arrows move, Space marks, Enter takes the next step of a claim. In a payment, arrow up and down and Enter go to the same column of another row.

**Tablet:** patient, state, paid. **Phone:** looking only.

## What is missing

| What | Why |
|---|---|
| Print and Preview of an ERA, of one of its claims and of a procedure | The server draws them, and gives its drawing out in a later version. Until then the page says so at its foot |

## Related

[claims-send.md](claims-send.md), [insurance-payments.md](insurance-payments.md)
