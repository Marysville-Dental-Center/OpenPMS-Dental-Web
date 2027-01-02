# Claim (`claim`, `claim-create`, `claim-payment`)

Opened from [the account](account.md): a claim with its procedures, what it sends and what insurance paid. New Claim begins there ([2.3](account.md#23-each-action-in-its-order)).

![A claim as one page: how far it is, its procedures, its history and its payments](../images/page-claim.png)

**Status.** 2027-01-01. The Windows app's windows are read (`FormClaimEdit`, `ClaimL`, `ClaimPayEntry`, `FormClaimCreate`, `FormClaimResend`). Built in `web/src/modules/account`: the page,
Enter Payment, Finalize Payment, and the panels Edit Claim and Add Status, against made-up answers; not yet tried with the API's trial server. New Claim and Create New Claim are built too.
What is missing stands under [Not built](#not-built).

**Address** `/claims/{ClaimNum}`, with `?enter=payment` when Enter Payment is to be open already, `attachments`, `image` or `paste` for the attachments (as they are, with the patient's images, with what was copied), and `paper` for the claim on its form. The account goes there from a claim's row and from what opens below it. What can't be done with the claim now is said. It needs `ClaimView`.

| File | What it knows |
|---|---|
| `new-claim.ts` | Which procedures New Claim and its menu take, why there is no claim, and what is sent |
| `making.ts`, `useGoOn.ts` | What comes after the first claim: it opens, Unearned, the claims of the other plans |
| `other-plan.ts` | Create New Claim: the plans in order, the relationships |
| `claim-rows.ts` | The list of the procedures, and its sums |
| `claim-state.ts` | How far a claim is; for each action why it can't be done now; the questions before deleting; splitting |
| `claim-save.ts` | What a save sends, what has to be put right first, what is asked |
| `claim-payment.ts` | Enter Payment, and the comparison with the EOB |
| `payment-row.ts`, `PaymentProcedure.tsx` | Edit Claim Procedure on a row of a payment that is being entered, also for the ERA's |
| `finalize.ts` | The insurance payment (check) behind it |
| `saves.ts` | All saves, with version, key and questions |
| `claim-facts.ts` | What the cards say |
| `useHold.ts`, `HoldBar.tsx` | Who has the claim open |
| `seat.ts`, `SeatBar.tsx` | A claim that waits until its work is seated |
| `ortho-banding.ts` | Ortho payments that belong to the claim with the banding |
| `narrative.ts`, `NarrativeBar.tsx` | The narrative that isn't in the note yet: how much room there is, and the file |
| `useClaimPaper.ts` | The claim on its form |
| `useNewClaim.tsx`, `useFreshClaim.ts` | New Claim from the account, and the new claim on its page |

## The page

| Part | What |
|---|---|
| Title row | The kind of claim and its fee; Print, Resend, and the strong button: Send, or Enter Payment with its three ways. All else is under **...**, and says why it can't be done now |
| First card | The three steps; plan, relationship, claim form, other coverage, days, providers. **Edit** opens the panel Edit Claim beside the page |
| Procedures | The list below. A double click or Enter opens **Edit Claim Procedure**. Selected rows are those for Split Claim, By Procedure and Supplemental. **Enter Payment** takes its place, with the comparison with the EOB below |
| Status History | What somebody noted, the oldest first. **Add** needs `UpdateCustomTracking` |
| Insurance Payments | The checks; or what is expected, or what was entered and has no check yet. Below them Reasons underpaid, which the patient's bill shows: changed there and saved by itself, with the permission that Edit needs |
| General, Attachments, Misc | What goes along with the claim |

**Enter Payment** begins by procedure with what is expected, or as a total for a capitation plan. After Save the panel **Finalize Payment** opens for the check, unless the practice does that for all claims at once
(`ClaimPaymentBatchOnly`). **Later** leaves the amounts without one. Save there makes the insurance payment, writes the check, then the day on which insurance paid. When a step after the first fails, Save goes
on from it, and Later takes the payment back.

On a claim that is received then, `createIncomeTransfer` with `ClaimReceived` moves what the patient paid too much on it, where the practice wants that ([Income Transfer](income-transfer.md)).

**Correct Payment** (under **...**) opens what was entered for the selected procedures, or for all, and sends only what is different (`receiveClaimPayment` with `InPlace`). In the Windows app one types into the list itself. It needs
`ClaimProcReceivedEdit` and `InsPayEdit` by the days of each payment. One that is on a check is taken off the check first. No transfer and no check follows. So a payment that was entered wrongly is set to 0.00, and then the
claim can be deleted.

**Print** and **Preview** show the claim on its form, filled in from today's records, in the [viewer](../web-server.md#papers); of a claim that was sent the page says so, with the day, and where the payer may have it already, that too.
After Print it asks whether the claim printed: with Yes it counts as sent today (`markClaimsPrinted`). Both need `ClaimSend`.

**Attachments** opens what goes along with the claim: pictures (JPEG, PNG, GIF) and PDFs, from the patient's images, from this computer, or pasted. A picture of the patient goes as it shows in Imaging, turned and cropped. A file is
given to the practice's store as it is added (`uploadClaimAttach`), and is on the claim with Save (`saveClaimEdit` with the whole list, version). An upload whose answer was lost is sent again with the same key, and stored once. From the moment a file
is chosen the panel asks before it closes without it, and Save waits for it; once the panel is closed no further file goes to the store. What is added counts as enclosed
radiographs, as in the Windows app. The narrative is there too.

**Ins Overpaid or Underpaid** (two buttons in the Windows app) keeps what insurance is expected to take back or to pay yet, by procedure: a row of its own that waits (`setPendingSupplementalClaimProc`, `deleteClaimProc`). Each row
is a save of its own; when one fails, Save sends the rest. **To Supplemental** makes payments of them, after a question.

**A claim that waits for its seat** (`Claim.SeatHold`) says above the procedures for which codes and teeth, when it was prepared and whether the seat is booked. **Keep Waiting** is for a patient who comes back later (`waitClaimSeatHold`), **Send on Prep Date** sends it without the seat, after a question, and **Date on Seat** dates it on a completed seat procedure that one chooses (`getClaimEdit` with `Parts` `SeatProcedures`, `releaseClaimSeatHold`). They need `ClaimSend`, and nothing that is typed and not saved. Where only a part of it was seated, that part is on a claim of its own then, and the page leads there. Until then its status stays. Afterwards one line says on what it was dated, and who released it.

**Ortho payments on one claim.** Where the practice (`OrthoInsPayConsolidated`) or the carrier has the insurance payments of a treatment together, By Procedure on the procedure of Auto Ortho asks whether to go to the claim with the banding: with Yes the row here is received with 0.00 (`updateClaimProc`, `Context` `OrthoAutoZero`), this claim too once none of its procedures is open (`saveClaimEdit`, then the transfer as after a payment), and there a supplemental payment opens on the banding procedures (`?enter=banding`, `OrthoPlacementProcsList`). The estimates of the next insurance's claim are worked out anew with `ClaimPrimaryReceivedRecalcSecondary` (`saveClaimEdit`, `Context` `NextInsuranceRecalc`), and that it waits is said. A row that is refused is named with its reason, and the way to the other claim stands beside it. As a total or supplemental it can't be entered on a claim that has nothing else.

**Add Adjustment** (under **...**, with `AllowProcAdjFromClaim`) is for the one marked procedure, once it is completed.

**Label** has the address of the carrier, on the practice's first layout for it (`fillSheet`).

**Total Payment** (under **...**, or a double click on its row) opens a payment that was entered as a total: amounts, day, provider, pay tracking, payment plan, remarks; **Delete** takes it off the claim. It needs `ClaimProcReceivedEdit` and `InsPayEdit`, by their
days. On an insurance check its amount and day stay, and it can't be deleted; the write-off needs `InsWriteOffEdit`.

**The narrative.** Where a payer wants one, a claim is sent only once all of it stands in Claim Note, by its letters and digits, or goes along as a file whose name begins with "Narrative". While neither is so the page of a claim that isn't sent says it. **Copy the narrative into the note** opens General with the note as it is and the narrative behind it, as one paragraph with plain quotes and dashes; Save keeps it. A note has 400 characters, and of an electronic medical claim 80 reach the payer: the narrative is never cut, the page says how many characters it has and how many of them reach the payer, and the note can have it up to its 400. **Attach it as a file** makes a PDF of it among the attachments, where they don't go by mail; letters that the PDF can't show are named before, also when the text comes from **Write Narrative**. A preauthorization waits for no narrative. When the claim isn't sent because attachments of its procedures aren't finished (`attachments_incomplete`), the words lead to each of them.

**Write Narrative**, at General, where the practice uses drafts: the narrative is written from the chart beside the claim ([visit-summary.md](visit-summary.md#two-more-of-the-same-kind)), and then goes into Claim Note or along as a file in the same two ways.

**Primary EOB**, in the attachments of a secondary claim whose files go with it, shows the scans of the checks that the first insurance paid with (`listClaims`, `listClaimProcs`, `listClaimPayments`, `listEobAttaches`), and how many other patients a check pays. One is looked at and then attached, under a name by which it is known as the EOB. A PDF that can have pages of other patients isn't attached.

**The EOB of a preauthorization** belongs to the claim: **Add EOB**, then **View EOB**, opens it beside the claim, where more are added and deleted.

**View EOB** of another claim leads to the insurance payment and its EOB, **View ERA** to the ERA, **History** to what was sent last; an insurance payment opens with a double click. Of several EOBs or ERAs one chooses.

**One person at a time.** Who may change the claim holds it while the page is open (`takeClaimEditLock`, `keepClaimEditLock`, `giveBackClaimEditLock`). For others the page shows it, says who has it since when, and looks again; once it is
free, **Edit now** takes it, never the page by itself. With `SecurityAdmin` there is **Release**, after a question. Without an answer of the server the claim opens as without a hold, and `If-Match` guards each save.

**A new claim** opens on its page with a bar: **Save** keeps it, **Cancel** takes it back. Then the next new claim opens, or the claims of the other plans are made, and one is back in the account. Nothing else can be done with it before. Who
goes to another page is asked; the claim then stays as the API made it. After the page is loaded anew it is a claim like any other, and the claims of the other plans are made with Secondary.

**Edit Claim** opens in four parts, each from its card, as the Windows app has its tabs:

| Part | What |
|---|---|
| Claim | Status, relationship, **Other Coverage** with its relationship, days, providers, form, clinic, and all of General |
| General | Place of Service, employment, accident, **Crown, Bridge, or Denture** with the prior date, referring provider and referral number, ortho with its date and months, predeterm number, note |
| Attachments | What is sent separately: numbers of radiographs, oral images and models, EOB, narrative, perio chart, misc; by mail or electronically; the attachment ID. Not where the clearinghouse takes attachments itself |
| Misc | Correction, identifiers, special program, share of cost; Med/Dent, ordering provider, illness and other condition with their days, outside lab; for a medical or institutional claim the UB04 with its value and condition codes |

**The place and the prosthesis** are kept on the claim's procedures too. Save changes those first (`updateProcedures` with `Source` `EditClaim`), only where they are another, and then the claim. When the claim isn't taken, its procedures get their places back. Initial or
Replacement is shown as it follows from the crowns, bridges and dentures on the claim; one that has not chosen takes the claim's own. A new claim begins with the place of its first procedure that has a site.

## The procedures

Columns in the order of the Windows app: #, Date, Prov, Code, Tth, Description, Fee, Billed to Ins, Deduct, Allowed, Ins Est, Ins Pay, Write-off, Pat Resp (preference `ClaimEditShowPatResponsibility`), Status, Pmt, Pay Tracking
(`ClaimEditShowPayTracking`), Remarks.

| | |
|---|---|
| Date | "Not Final" while insurance paid something and it is on no insurance payment yet |
| A row without a procedure | "Total Payment", or "Estimate" before it is received; its day is that of the payment |
| Status | Recd, NotRec, PndSup (an overpayment that is expected), PreA, Supp, Txfr, Cap |
| Pat Resp | Fee less write-off less insurance payment. In a supplemental row the fee doesn't count again |
| Sums | `Totals` of `getClaimEdit`. While somebody types, the sums of what is typed |

## Edit Claim Procedure

The panel `claim-procedure` (`FormClaimProc`): one procedure for one insurance, on a claim or as an estimate. A procedure on the claim's list opens it with a double click; Edit Procedure can open it too, with `{ ClaimProcNum, from: "procedure" }`.

| Part | What |
|---|---|
| First | Plan, procedure, whether it is on a claim; **Do Not Bill to This Insurance** (not on a claim), Status, Provider, Payment Date, Pay Tracking, insurance payment plan, remarks |
| **On the claim** | Code sent, fee billed, deductible, estimated payment, what insurance paid, write-off. Opened from the procedure they are only read |
| **Estimate** | What was worked out, and beside it what one types over it: allowed amount, copay, deductible, percentage, what other insurance pays, the estimate itself, the write-off estimate. Emptied, what was worked out counts again. A moment after the last key the API works it out anew (`previewClaimEstimates`, `OnlyRow`), and once more for just what is saved. Below it the patient's part, the note, the substitution code and the fee schedules |
| **Blue Book Log** | What the blue book changed, and what it changes with Save |

A capitation estimate has only fee, copay and write-off, and its write-off follows the copay. Insurance history has only its days. A pending over- or underpayment opens **Ins Overpaid** in its place, a total payment its own panel.

**Who may:** `ClaimProcReceivedEdit` by the day it was entered, `ClaimSentEdit` on a claim that was sent, `InsPayEdit` by the payment's day, and from the procedure the right to change that. Without one of them it is to be read, and says why. `InsPayCreate`, `InsWriteOffEdit`, `ClaimProcClaimAttachedProvEdit` and `ClaimProcFieldsBilledToInsEdit` hold single fields. On an insurance check the amount and the day stay. **Delete** asks; not on a check, nor without `InsWriteOffEdit`.

**Said before it is saved:** a percentage that is none, a payment date in the future, a write-off below 0 that is no supplemental payment's or makes the procedure's sum negative, an estimate of a procedure in an ortho case, and a status that doesn't go with the plan, the claim or the check.

**Save** (`saveClaimProc`, version of the row) sends what was changed, with what the API worked out from it. Where the procedure itself had "Do Not Bill to Ins" and one bills it here again, that is taken back too (`saveProcedure`).

**On a row of Enter Payment** (`PaymentProcedure.tsx`) the same form opens with a press on the procedure's name or a double click on the row, a total payment's row too; not where a payment is put right, as its row is on the claim's list. It stores nothing: **Take into the payment** gives back what was changed, the sums follow, and all is saved with the payment. Save Payment waits while the form is open. The status is only read, as the payment itself gives it: received, supplemental or a preauthorization. Only the total of a capitation plan can also be a capitation claim. The payment plan can be chosen. The overrides of copay and percentage are only read there, as `receiveClaimPayment` has no member for them. Another way to pay, or another total that is spread over the procedures, makes the rows anew: when the form is open or something came back from it, that is asked first. **Delete** takes a row that the payment makes out of it again; without its total row a payment As Total receives the procedures with no amount. What the rows of a claim have already is deleted on the claim.

**On a row of an ERA's payment** it stores nothing and gives back what was changed: [ERAs](eras.md#edit-claim-procedure-on-a-row).

**Edit Allowed Amt** changes the fee of this code in the plan's fee schedule for allowed amounts, or in that of a PPO plan (`Setup`), for every patient with it: `logFeeWindowOpened`, then `createFee`, `updateFee` or, emptied, `deleteFee`. It needs `FeeSchedEdit`, and `ProviderFeeEdit` for a provider's own fee. Not with the blue book, nor in a hidden schedule.

## How far it is

Three steps: Waiting to Send (or why it waits), Sent, Received, with their days. The strong button is Send before it is sent and Enter Payment after that; a received claim has none.

| Action | Not now |
|---|---|
| Split | While a payment is typed that isn't saved yet |
| Save, Recalculate, Split, payments | Sent or received: needs `ClaimSentEdit`, by the day it was sent; a preauthorization `PreAuthSentEdit` |
| Send, Resend | `ClaimSend`. A claim whose work isn't seated yet waits |
| As Total | Not for a preauthorization, nor for a PPO plan; with `ClaimPayByTotalSplitsAuto` not once a procedure is received |
| By Procedure | Not for a capitation plan |
| Supplemental | Only for procedures that are received |
| All three | `InsPayCreate` (not for a preauthorization). Not on a new claim, nor on one that is held for In Process |
| Finalize Payment | `InsPayCreate`. Nothing received; only in Batch Insurance with `ClaimPaymentBatchOnly` |
| Delete | `ClaimDelete`, by the day it was made; not with a check, a payment or the status Received |

## What it saves

Every save goes with an `Idempotency-Key`. "Version" is the `If-Match` of the claim as it was read.

| Action | Operation | Sent |
|---|---|---|
| Each claim of New Claim | `createClaimsFromProcedures` | [The account](account.md#52-saves-of-this-place) |
| Cancel on a new claim | `cancelNewClaim`, version | That claim alone; the others stay |
| Save | `saveClaimEdit`, version | Only the fields that were changed. Received: the day, if there is none, and every procedure that is still open, as received today. Sent by hand: the first day of sending. Another clinic: that of the procedures too. A new claim also without a change, with `IsNew` |
| Reasons underpaid | `saveClaimEdit`, version | `ReasonUnderPaid` alone |
| Recalculate Estimates | `saveClaimEdit`, version | `Recalculate`, and no field |
| Send | `sendClaims` | The claim, `Context` `EditClaim` |
| Resend | `resendClaim`, version | `AsReplacement` |
| Enter Payment | `receiveClaimPayment`, the version at which one began to enter it | The amounts of each row, what it becomes (`Status`) and its `SecDateTEdit`; `InsPayEst`, Allowed, Remarks, Pay Tracking and what was changed in Edit Claim Procedure (provider, day, code, fee billed, the other overrides) only where they were changed, and of a correction only the amounts that are others. The payment plan where one is asked for; supplemental and corrected rows keep theirs. As Total: one new row, or the amount spread over the procedures with `ClaimPayByTotalSplitsAuto`. Supplemental: a new row for each chosen procedure |
| Mark all as received, after By Procedure left rows open | `updateClaimProc` for each, with its version | `Context` `MarkAllReceived`, `Status` |
| Total Payment: Save, Delete | `saveClaimProc`, `deleteClaimProc`, version of the row | Only what was changed; `Context` `ClaimProcWindow` |
| EOB of a preauthorization | `attachEob`, `deleteEobAttach` | `ClaimNumPreAuth` |
| Split | `splitClaim` | The procedures that go to a claim of their own |
| Status History, Add | `updateClaimsCustomTracking` | Status, error, note. A status has to be chosen; None asks first, and isn't there with `ClaimTrackingStatusExcludesNone`. With `ClaimTrackingRequiresError` an error code too, where the practice has some |
| Status History, a line by double click | `updateClaimTracking`, its version | The same. Needs `ClaimHistoryEdit`, by the day of the line |
| Delete | `deleteClaimWithProcedures`, version | `Context` `EditClaim` |
| Finalize Payment | What stands on the check with its group, and where the practice makes deposits by itself (`ShowAutoDeposit`) the deposit's day, batch and account; a field that the practice requires and that is empty is asked about. `createClaimPaymentBatch`, then `updateClaimPayment` with its version, then `finalizeClaimPaymentDates` | This claim only, or all that wait. Cancel takes the new payment back: `deleteClaimPayment` |

**Questions** of the API (409 `question`) are asked in its words, and the same is sent again with the answers. **Typed while somebody else saves:** the version that goes along is the one on which one began, and only what was changed is sent. Where the API has no version, for the pending supplementals, the page reads the claim before it saves, and says what stands there now. **A lost answer** (`save_in_doubt`) is shown and never sent again by the page. A payment that
somebody sends again is the same save, with the same key and version, so it is entered once; also when the claim on the screen has changed by then. After a change the version is an old one, and the API refuses it.
The check has no version: until its answer is there, the page is closed and only that save can go again ([design.md](../design.md#7-two-people-one-record)).

Write-offs are changed with `InsWriteOffEdit`, by the day on which the oldest of the procedures was entered.

**Spreading a total** is the one thing that is worked out here, as the Windows app does it in its window before anything is saved: each procedure gets what is missing to its estimate, in order; the rest fills them up to their
fees; and what is left then goes to the first. It stands in the fields, and somebody confirms or changes it.

## Not built

| | |
|---|---|
| The panel for a new claim that another module opens (`openPanel("claim", …)`), and a preauthorization from the treatment plan | With the treatment plan |
| Of attachments: single pages of a PDF with the primary's EOB where it pays other patients too, a perio chart as a picture, a part cut out of the screen by the program itself | Later. Until then a page is scanned by itself, and a picture is pasted |
| Sending attachments alone to DentalXChange or EDS, and Attachment History | In the Windows app. The program itself talks to these two and signs in there; the API records it and gives the sign-in to that program only |
| The status of a total payment, and the Canadian part | Later |
| Canada: paying lab fees with their procedure | With the claims for Canada |
| A name for the browser's window in the hold | The hold goes by the address of the computer, with "Web" before it ([G15](../parity.md#operations-that-are-missing)). Two pages of one person at one computer share it |
