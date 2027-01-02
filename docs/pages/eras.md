# ERAs (`eras`)

**Address** `/insurance/eras`, one ERA `/insurance/eras?era=…` · **size** L · **phase** 5 · [parity.md](../parity.md#manage)

![An ERA with its eight claims; two that don't fit are named above the list](../images/page-era.png)

What payers sent electronically about their payments. The list, one ERA with its claims, and the payment of one claim. The windows are
`FormEtrans835s`, `FormEtrans835Edit`, `FormEtrans835ClaimEdit`, `FormEtrans835ClaimPay`, `FormEtrans835ClaimSelect`, `FormEtrans835ProcEdit` and
the two lists to pick from, `FormEtrans835PickEob` and `FormEtrans835PickEra`.

## What it shows

### The list

| What | Rule |
|---|---|
| Which | The last seven days at first, of all clinics. The newest 1,000; older ones on demand |
| Filters | Days, statuses and clinics, each one or several together, carrier, check or trace number, amounts, control ID. Open, Finalized and All are the statuses most asked for; under `…` Automatable Carriers Only |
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
| What is on the claim already | "Look" beside Yes or No, and above the claims the amounts: insurance has paid something on a claim on which this payment isn't entered, or a claim counts as entered and has less than the payer's message says. The page says the amounts, a person decides |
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
| Auto Process | One or several, only while not finalized; `InsPayCreate` for today, and `DepositSlips` when deposits are made by themselves. Afterwards it says how many claims were entered, whether the payment was made, and what is left: whose claim it is, and why |
| Open a claim | One that is entered opens the claim (`ClaimView`). One with a match opens its payment. One without: pick the patient's claim |
| Pick a claim | The patient's claims, newest first. The one that is likely is marked. Another fee, or a day outside the payer's, is asked about |
| Claims that the payer split | The parts are matched together |
| Detach Claim | Also several. It takes no payment back, and says so when a claim is received |
| Find Claim Matches | For claims that are detached: looked for again, and what is found is stored |
| Go to Account, EOB Details | On a row |
| Add Tracking Status | On a row. A claim that isn't matched is picked first, and is matched by it. The note begins with what the payer remarks. With an error code the claim is detached again (`FormEtrans835Edit:469`) |
| Enter a payment | The rows are proposed by the server. Deductible puts all of it on one row, Write-off what the payer leaves open, each after the amounts were checked |
| Edit Claim Procedure | On a row: its name, or a double click beside the fields. The same form as on the claim, with the row as it stands in the payment. It stores nothing: what was changed comes back into the row with **Take into the payment**, and is stored with the payment ([below](#edit-claim-procedure-on-a-row)) |
| Split Claim | Procedures without a payment go on a claim of their own. Greyed, with the reason, where the claim was received before without this ERA, with money or with 0.00; the claim is read once more at the click. While a procedure is marked and not split off, the payment can't be saved; Cancel, or the mark taken away, puts back what was set to 0 for it |
| Payment typed before its ERA came | Somebody entered the payer's paper by hand. Opening the payment then says what stands on the claim already and whether it is from another ERA, what the claim has with this payment, and what the payer's message says: in the server's question, and above the rows, where it goes along with what one types. By the claim's own rows (`getClaimEdit`); without `ClaimView` by the claim's sum |
| Which payment it is | With `TypedPayments` the server asks it, and the amounts stand above its words: what stands on the claim already, what this ERA pays, what **Same payment** adds, and what the claim has with **Another payment**. Nothing is chosen at first, and the keyboard begins at Cancel. The same payment enters only what is missing of each procedure, beside what is there already; where nothing is missing, Save notes whose the payment is. Not offered where the claim has more for a procedure than the ERA says: the procedure is named |
| Mark as finished | An ERA with money on no claim stays among the open ones. The list says how much, the ERA at which claims. Who may enter payments (`InsPayCreate`) enters the rest, or marks the ERA as finished; who did, when and how much was missing stands there, and it can be opened again |
| Paid short | Beside Open, Finalized and All, with a server that has `EnteredShort`: claims on which less insurance payment stands than their finalized ERAs pay, over two years at first, with what the ERAs pay, what is entered, what is missing and how it came about. Above it stands what no ERA can tell. A person enters what is missing in the claim, or says **Right as it is** (`InsPayCreate`), with who and when; it holds for that amount, and can be taken back. The foot has the count, the sum, and how many aren't listed and why |
| Save | Asked when the sums aren't the payer's, and before anything is paid twice: these questions begin at No. Then the next claim follows |
| Finalize Payment | Once each claim is entered or detached, and once (a server with `TypedPayments` says itself whether there is anything to finalize, and the page reads no claim for it): it is closed when everything that was entered is on a payment already, as the server would make a second one of 0.00. The status doesn't tell that: it counts a claim as paid also by an earlier check. Of an ERA that counts as finalized the claims are read when the button is pressed, and it says so then. Where the ERA counts as finalized and something is on no payment yet, it asks: that may be another check's. So it does where the claims can't be read. Where a claim is received but not entered from this ERA it asks first, and begins at No. It makes the insurance payment; its data and its claims come next. Until it is saved, **Cancel: delete this payment** under `…` takes it away again |
| Delete | Not with received claims; asks |
| Note | Saved with the page |
| Raw Message | As it came, to read |

### Edit Claim Procedure on a row

| What | Rule |
|---|---|
| The sums | Deductible, allowed amount, payment, write-off and fee billed come back into the row, and the sums follow. The overrides of the estimate (deductible, other insurance, the estimate itself, its write-off) change the estimate alone, and no sum |
| Limits | An allowed amount above the fee, and a deductible above the estimate, come back as the API limits them, where it works the row out anew (`InsEstRecalcReceived` for a received one) |
| The days | It opens with today as the day of the payment and of its entry, as the payment gives them, and `InsPayEdit` and `ClaimProcReceivedEdit` are asked for today. Of a claim that the payer split, a procedure beside the payment keeps its own |
| An amount that can't be read | Stays empty in the row until somebody types one; a 0 counts |
| Provider, payment date, code sent, pay tracking, remarks | Go with the payment when they were changed, each with its own permission |
| Only to read | Status and payment plan: the payment gives them. The plan is the one that this payment takes; a further payment keeps that of the one it follows. Copay and percentage: a payment doesn't take their overrides; they are changed on the claim |
| Write-off | Only while write-offs are included |
| Delete | A row that the payment makes is left out of it, after a question. A stored row is deleted on the claim |
| To open a row that the payment makes | Also needs `ClaimView` |

## Operations

| For | Operation |
|---|---|
| The list | `getEraList`, `getEraAutoProcessedReport` |
| One ERA | `getEraEdit` with `Parts` `Sums` for what is on each claim and `Print` for paper, `getEtransMessageText`, `updateEtransNote`, `deleteEra` |
| Matches | `getEraClaimChoices`, `attachEraClaim`, `detachEraClaim` |
| Payments | `getClaimEdit` for what is on the claim, `previewEraClaim`, `receiveEraClaim`, `splitEraClaim`, `autoProcessEra` |
| Edit Claim Procedure on a row | `getClaimProcEditData`; for a row that isn't stored yet `getClaimEdit` and `getNewClaimProcEditData`; `previewClaimEstimates` with `OnlyRow` |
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

**Little room** (a panel on a tablet, or with Split, the days, Pay Tracking or Remarks): each procedure of a payment has two lines, what it is and below it its amounts, so that Ins Pay and Writeoff never leave the view. The payer's own table above has them in the same places.

**Tablet:** patient, state, paid. **Phone:** looking only.

## Walked on a real server

On January 1, 2027, with made-up data: three ERAs with nine claims, posted by Auto Process and by hand, and finalized. Each payment was booked once, also when the answer of Auto Process, of Save, of
Finalize Payment and of the next insurance's claims was lost, and the checks and the patients' balances came to the amounts worked out beforehand. Two people at one ERA: the second is asked before the
payment is entered again. Auto Process posted nothing on a claim that had been paid by hand before with another amount. Most of these ERAs stay open for a person. One whose check number was typed, with
a write-off or an allowed amount and with less money than the payer's message says, counts as finalized: the page of the ERA says then how much isn't on the claim.

## What is missing

| What | Why |
|---|---|
| On the list, an ERA that counts as finalized and has money on no claim | Needs a server with `TypedPayments`, for ERAs that it receives from then on. Else the ERA's own page says it |
| Print and Preview of an ERA, of one of its claims and of a procedure | The server draws them, and gives its drawing out in a later version. Until then the page says so at its foot |

## Related

[claims-send.md](claims-send.md), [insurance-payments.md](insurance-payments.md)
