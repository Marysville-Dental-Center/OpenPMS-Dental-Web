# Charges (`billing-charges`)

**Address** `/billing/charges`, Repeating Charges `?view=repeating`, a run `&run=…` · **size** M · **phase** 5 ·
[parity.md](../parity.md#manage)

Charges for many accounts at once, each kind with its run. The windows are `FormFinanceCharges`, `FormLateCharges`, `FormChargeRun`
(Charges Not Finished), `FormRepeatChargesUpdate` and `FormRepeatChargeEditMulti`.

## What it shows

| What | Rule | Read in |
|---|---|---|
| Finance or Billing Charge | The practice's last choice first, with the saved APR and amounts | `FormFinanceCharges` |
| Whose accounts | All billing types at first; not billed since the last run; pending insurance as in Billing Options | `FormFinanceCharges` |
| Late charge settings | The saved defaults. With `ShowFeatureLateCharges` they stand in place of finance and billing charges: a practice has the one or the other | `FormLateCharges`, `FormOpenDental` |
| Repeating charges | Not with `EasyHideRepeatCharges` | `FormOpenDental` |
| Date last run | Of this kind. It is also the day that Undo takes back | `FormFinanceCharges`, `FormLateCharges` |
| Repeating charges | What a run does, with or without backdating | `FormRepeatChargesUpdate` |
| A run | How far it is, with Stop. Then how many charges and how much | `FormChargeRun` |
| Charges Not Finished | What was made, what was not and why, patient by patient | `FormChargeRun` |

## What staff do

`Setup` runs and undoes finance, billing and late charges, `RepeatChargeTool` the repeating ones.

| To do | Rule |
|---|---|
| Open the page | Aging runs first, unless it was done today. Until it is over, and when it failed, nothing can be run |
| Run | The page checks the fields, then asks with the settings of the run |
| A field that can't be read | Nothing runs, and no amounts are changed: an empty field means no limit, or everybody. A billing charge needs its amount |
| Charged less than 25 days ago, a very low APR | The server asks |
| Undo | Asks with the day. A charge with a payment or on a payment plan stays, and its patient is listed |
| Go On | Makes the charges that are missing, with the settings of the first run. Nobody is charged twice |
| Open Unfinished Save | On a patient whose charge was saved in part: it opens in Card Transactions |
| Stop | After the account at which it is. What is done stays done |
| Save As Default | The late charge settings. An empty field stays empty |
| Update many amounts | First how many repeating charges and whose, then a question, then the change and the list |

Nothing can be started twice: Run is busy from the first question until the run has ended, and the server takes one run at a time. Without an answer to
the start, or after a fault of the server, the page waits: only the very same start goes again, the server answers it with the run that there is, and the page follows that.

## Operations

| For | Operation |
|---|---|
| Run, undo | `runFinanceCharges`, `undoFinanceCharges`, `runLateCharges`, `undoLateCharges`, `runRepeatingCharges` |
| A run | `getBillingChargeRun`, `cancelWorkflowRun` |
| Runs that did not get to their end | `listWorkflowAlerts` |
| Aging | `runAging`, `getAgingRunProgress` |
| Save As Default | `savePreferences` |
| Update many amounts | `updateRepeatChargeAmounts` |

## The page

- The windows are views of one page. A run stands above the fields and in the address, so that it is there again after a reload.
- A run that did not get to its end is found when the page opens.

**Differs from the window, on purpose**

| What | Why |
|---|---|
| Each run is asked about once more, with its settings | A page is easier to click by mistake than a window of its own |
| The page stays after a run, with what it did | The window closes |
| The changed repeating charges are a list on the page, and a file where one wants it | The window always writes the file |

**Keys:** Tab goes from field to field, Enter on a patient opens the account.

**Tablet:** the cards stand below each other. **Phone:** looking only.

## What is missing

| What | Why |
|---|---|
| How many accounts and how much, before a run | With the server after 1.0.0. Until then the question says that it is shown only after the run |

## Related

[billing-home.md](billing-home.md), [collections.md](collections.md)
