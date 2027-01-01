# Claim (`claim`, `claim-create`, `claim-payment`)

Opened from [the account](account.md): a claim with its procedures, what it sends and what insurance paid. New Claim begins there ([2.3](account.md#23-each-action-in-its-order)).

**Status.** 2027-01-01. The Windows app's windows are read (`FormClaimEdit`, `ClaimL`, `ClaimPayEntry`, `FormClaimCreate`, `FormClaimResend`). Built in `web/src/modules/account/claims`, as functions with tests
and without a page: everything below, except what stands under [Not built](#not-built).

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
| The pages | They come with the shared look |
| Attachments, the history, ERA, labels, the print of a claim | With the page |
| Canada: paying lab fees with their procedure | With the claims for Canada |
| The income transfer after a claim was received | With Income Transfer |
| Who has the claim open | `takeClaimEditLock` needs the computer's name ([G15](../parity.md#operations-that-are-missing)). The page never sends one: the web server will fill it in. Until then a claim opens without a hold, as the operation allows, and `If-Match` guards each save. What is lost: the server's own sending doesn't wait for a claim that is open in the web app |
