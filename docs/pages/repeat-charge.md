# Repeating charge (`repeat-charge`)

A charge that comes again each month, quarter or year, as for something that is sent by mail. It opens as a panel in [the account](account.md): a double click in the list Repeat Charges, **Add** there, or **Repeating Charge** under **...**.

**Status.** 2027-01-01. The Windows app's window is read (`FormRepeatChargeEdit`). Built in `web/src/modules/account/repeating`, against made-up answers; not yet tried with the API's trial server.

| File | What it knows |
|---|---|
| `repeating.ts` | The codes and types to choose from, what has to be right, what is sent, the sentence about what will happen |
| `EditRepeat.tsx` | The panel |
| `saves.ts` | The saves |

It needs `AccountModule`; **Manual** needs `ProcComplCreate` by today.

| What | Operation | To know |
|---|---|---|
| Open | `getRepeatCharge` | With the version |
| Save | `saveRepeatCharge`, version | A stored one sends what was changed. The API asks when the start is after the stop. It charges nothing: the run does ([Charges](billing-charges.md)) |
| Billing Cycle Day | In the same save | The patient's, and only where the practice bills by it (`BillingUseBillingCycleDay`). A new charge sends it as it stands: for a patient without one that runs, it begins with the day of today. Of a stored one it is sent when it was changed. No window of either program switches this setting; it is left as it is |
| Manual | `addRepeatChargeNow` | After a question: one completed procedure of today, as the fields stand. The stored charge doesn't change |
| Delete | `deleteRepeatCharge`, version | After a question. The procedures that it made stay |

A new one can have only a code for the whole mouth or for none of its parts. Its start can't be more than three days ago. **Calculate Charge Amount from a total** divides a total by the number of charges.

## Only for a distributor of the program

With the preference `DistributorKey`. Nobody else sees these fields, and a charge that has them keeps them when it is saved here.

| What | When | To know |
|---|---|---|
| PatNum, NPI, ErxAccountId, ProviderName | The code is Z and three digits or more | NPI has ten digits and has to be there. What a stored charge has is only read, as in the Windows app; what it lacks can be typed |
| Move To | The same, for a stored charge with a valid ErxAccountId | The charge goes to the other patient with Save (`PatNum`), and the billing day is then that patient's (`getPatient`). Manual waits until it is saved |
| Zipwhip Amount, Usage Rate (`ChargeAmtAlt`) | The codes 038 and 040, and 050 | Once set it can't be blank |
| Enabled, Creates Claim | Always | Only read |

## Not built

The ErxAccountId that the Windows app finds or makes for a new charge of Z100: the API has no operation that makes one. It is typed.

## Different from the Windows app

| What | Windows app | Here | Why |
|---|---|---|---|
| A new one | The list of the codes opens first | The code is chosen in the panel | One step less |
| Manual, Delete | At once | After a question | One charges something, the other can't be taken back |
| The second amount | In the window, but never shown | Shown to a distributor | The API takes it |
| The sentence below | | Says what will be charged, and when | Design |
