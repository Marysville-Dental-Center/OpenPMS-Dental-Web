# Claim (`claim`, `claim-create`, `claim-payment`)

Opened from [the account](account.md): a claim with its procedures, what it sends and what insurance paid. New Claim begins there ([2.3](account.md#23-each-action-in-its-order)).

**Status.** 2027-01-01. The Windows app's windows are read (`FormClaimEdit`, `ClaimL`, `ClaimPayEntry`, `FormClaimCreate`, `FormClaimResend`). Built in `web/src/modules/account`: the page,
Enter Payment, Finalize Payment, and the panels Edit Claim and Add Status, against made-up answers; not yet tried with the API's trial server. New Claim and Create New Claim are built too.
What is missing stands under [Not built](#not-built).

**Address** `/claims/{ClaimNum}`, with `?enter=payment` when Enter Payment is to be open already; **Enter payment** of a claim that is opened in the account goes there. It needs `ClaimView`.

| File | What it knows |
|---|---|
| `new-claim.ts` | Which procedures New Claim and its menu take, why there is no claim, and what is sent |
| `making.ts` | What comes after the first claim: it opens, Unearned, the claims of the other plans |
| `other-plan.ts` | Create New Claim: the plans in order, the relationships |
| `claim-rows.ts` | The list of the procedures, and its sums |
| `claim-state.ts` | How far a claim is; for each action why it can't be done now; the questions before deleting; splitting |
| `claim-save.ts` | What a save sends, what has to be put right first, what is asked |
| `claim-payment.ts` | Enter Payment, and the comparison with the EOB |
| `finalize.ts` | The insurance payment (check) behind it |
| `saves.ts` | All saves, with version, key and questions |
| `claim-facts.ts` | What the cards say |
| `useNewClaim.tsx`, `useFreshClaim.ts` | New Claim from the account, and the new claim on its page |

## The page

| Part | What |
|---|---|
| Title row | The kind of claim and its fee; Print, Resend, and the strong button: Send, or Enter Payment with its three ways. All else is under **...**, and says why it can't be done now |
| First card | The three steps; plan, relationship, claim form, other coverage, days, providers. **Edit** opens the panel Edit Claim beside the page |
| Procedures | The list below. Selected rows are those for Split Claim, By Procedure and Supplemental. **Enter Payment** takes its place, with the comparison with the EOB below |
| Status History | What somebody noted, the oldest first. **Add** needs `UpdateCustomTracking` |
| Insurance Payments | The checks; or what is expected, or what was entered and has no check yet. Below them Reasons underpaid, which the patient's bill shows: changed there and saved by itself, with the permission that Edit needs |
| General, Attachments, Misc | What goes along with the claim |

**Enter Payment** begins by procedure with what is expected, or as a total for a capitation plan. After Save the panel **Finalize Payment** opens for the check, unless the practice does that for all claims at once
(`ClaimPaymentBatchOnly`). **Later** leaves the amounts without one. Save there makes the insurance payment, writes the check, then the day on which insurance paid. When a step after the first fails, Save goes
on from it, and Later takes the payment back.

**A new claim** opens on its page with a bar: **Save** keeps it, **Cancel** takes it back. Then the next new claim opens, or the claims of the other plans are made, and one is back in the account. Nothing else can be done with it before. Who
goes to another page is asked; the claim then stays as the API made it. After the page is loaded anew it is a claim like any other, and the claims of the other plans are made with Secondary.

**Edit Claim** doesn't change Place of Service and Crown, Bridge, or Denture, and says so: in the Windows app the claim's procedures change with them, and `saveClaimEdit` doesn't do that ([G16](../parity.md#operations-that-are-missing)).
They show on the page.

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

## How far it is

Three steps: Waiting to Send (or why it waits), Sent, Received, with their days. The strong button is Send before it is sent and Enter Payment after that; a received claim has none.

| Action | Not now |
|---|---|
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
| Enter Payment | `receiveClaimPayment`, version | The amounts of each row with its `SecDateTEdit`; `InsPayEst` only where it was changed. As Total: one new row, or the amount spread over the procedures with `ClaimPayByTotalSplitsAuto`. Supplemental: a new row for each chosen procedure |
| Split | `splitClaim` | The procedures that go to a claim of their own |
| Status History, Add | `updateClaimsCustomTracking` | Status, error, note |
| Delete | `deleteClaimWithProcedures`, version | `Context` `EditClaim` |
| Finalize Payment | `createClaimPaymentBatch`, then `updateClaimPayment` with its version, then `finalizeClaimPaymentDates` | This claim only, or all that wait. Cancel takes the new payment back: `deleteClaimPayment` |

**Questions** of the API (409 `question`) are asked in its words, and the same is sent again with the answers. **A lost answer** (`save_in_doubt`) is shown and never sent again by the page.

**Spreading a total** is the one thing that is worked out here, as the Windows app does it in its window before anything is saved: each procedure gets what is missing to its estimate, in order; the rest fills them up to their
fees; and what is left then goes to the first. It stands in the fields, and somebody confirms or changes it.

## Not built

| | |
|---|---|
| The panel for a new claim that another module opens (`openPanel("claim", …)`), and a preauthorization from the treatment plan | With the treatment plan |
| Allocate Unearned after a new claim | With the payment. Until then a message says how much is unearned |
| Attachments, View EOB, the history, ERA, labels, the preview and print of a claim; Ins Overpaid and Ins Underpaid | Later; the buttons say so |
| Editing one procedure of the claim, an insurance payment that is there, the medical part (UB04), the Canadian part, Place of Service, Crown, Bridge, or Denture, Narrative | Later |
| Canada: paying lab fees with their procedure | With the claims for Canada |
| The income transfer after a claim was received | With Income Transfer |
| Who has the claim open | `takeClaimEditLock` needs the computer's name ([G15](../parity.md#operations-that-are-missing)). The page never sends one: the web server will fill it in. Until then a claim opens without a hold, as the operation allows, and `If-Match` guards each save. What is lost: the server's own sending doesn't wait for a claim that is open in the web app |
