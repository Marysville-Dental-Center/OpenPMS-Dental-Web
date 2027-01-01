# Adjustment (`adjustment`)

**Address** none: a panel beside any page, for an adjustment (`AdjNum`) or a new one of a patient (`PatNum`, and if known `AdjType`, `ProvNum`, `ClinicNum`) · **size** M · the window Edit Adjustment (`FormAdjust`), with Select Procedure (`FormProcSelect`) in it.

**Status.** 2027-01-01. Built (`web/src/modules/account/adjustment`), and tried on the API's trial server: one and several new ones, a change, Attach and Detach, the question about an overpaid procedure, Delete. What is missing is under [Left out](#left-out).

## Where it opens

| From | With |
|---|---|
| Account, **... > Adjustment** | Nothing selected: for the patient. One procedure: on it. Anything else among the selected: "You can only select procedures." |
| Account, **Add Adjustment** of a procedure, also in the Service Date View | That procedure. `ProcCompleteAddAdj` must reach its date |
| Account, an adjustment by double click or Enter | Its number |
| Another module | `openPanel("adjustment", …)` with the inputs above |

## What it shows

| Field | New | Rules |
|---|---|---|
| **Additions**, **Subtractions** | The type it was opened with, if one may choose it | The definitions of `AdjTypes` with "+" and "-", without hidden ones and those denied to every group of the person (`AdjustmentTypeDeny`). A stored one keeps its type, also a hidden one. That of a discount plan ("dp") can't be changed |
| **Only TSI excluded adjustment types** | On | Only when the family is with the collection agency and the practice has excluded types, by the guarantor's clinic or else for all. On: only those. Off: only the others |
| **Amount** | Empty | Without a sign; the type gives it |
| **Fixed Amount**, **% of Fee** | Fixed | Only with a procedure. 0 to 1000 percent with at most 2 decimals, of the procedure's fee, to the cent. Back to Fixed Amount keeps the dollars. On a new one a type brings the percent that the practice has given it |
| **Adjustment Date** | Today | Not later, unless `FutureTransDatesAllowed` |
| **Provider**, **Clinic** | The procedure's, else the patient's | The providers of the clinic, and the clinics that the person may choose; "Unassigned" isn't there for somebody who is limited to some. Where the practice enforces links fully (`RigorousAdjustments` 0) they stay the procedure's; **Edit Anyway** needs `Setup` |
| **Procedure Date** | Today | Only without a procedure |
| **Procedure** | | Fee, what was taken off, This Adjustment, and **Remaining**: what the API says is left for the patient, with this adjustment. **Attach**, **Detach** |
| **Note** | Empty | |
| **Entry Date** | | Of a stored one |

**Attach** lists the patient's completed procedures in the panel; one click takes one, with its provider and clinic unless the practice doesn't link them (`RigorousAdjustments` 2). **Credit Filter:** Only allocated, Include all (at first where links aren't enforced), Exclude all. Where credits count, procedures with nothing left are out. **Breakdown** of a procedure shows what came to it and was taken off it: adjustments, payment plans, what patient and insurance paid, write-offs, estimates.

## What it checks and asks

- At Save: "Please enter an amount.", "Please select a type first.", "You must attach a procedure to the adjustment." (`RigorousAdjustments` 0), "Adjustment date can not be in the future.", and for somebody who has only `AdjustmentEditZero` "Amount has to be 0.00 due to security permission."
- **In collections**, when it is opened from the account: who made the adjustment, the office or a payment received from TSI. It is a choice in the panel and must be made; the Windows app asks it before the window.
- What the API asks (`overpaid_procedure`, `collections_excluded`, `collections_synched`, `split_provider_changed`) is asked in its words, and the save goes again with the answer.
- **With a payment on it, or on a payment plan,** it can't be deleted, and its procedure can't be changed. The buttons say why.
- **Delete** asks once.
- **Somebody else changed it meanwhile:** who has typed nothing sees the change by itself. Otherwise a bar says so, and **Show the change** begins again with what is stored. Nothing is saved over it.

## Add Multiple

From **Adjustment > Add Multiple** of the account, and from Add Adjustment for several procedures: a wide panel with the patient's completed procedures that have something left, those selected in the account ticked (`getAccountCharges`, with what insurance paid too much counted whole). The **Credit Filter** is as in Attach; without credits all show. Type, **Fixed Amount**, **% of Remaining** or **% of Fee**, date, provider and clinic (**Inherit**: the procedure's, or else the patient's) and note make one adjustment for each ticked procedure, or one that is on none. They stand in the list with what is left then, until **Save** sends all at once (`createAdjustments`). A type with a percent of its own brings it along. Save with an empty list adds what stands in the form first.

**Update** gives the ticked adjustments of the list what stands in the form; each keeps its procedure. Ticking one brings its note into the form. A percent of what is left goes by the adjustments before it, and one that is on no procedure stays as it is then. **Delete** beside it takes the ticked ones out of the list; each line has its own as well.

Said before anything is added: what is missing, a procedure of an ortho case, and what the preference `AdjustmentBlockNegativeExceedingPatPortion` says of an adjustment that takes off more than is left.

## Operations

| Operation | For | Permission |
|---|---|---|
| `getNewAdjustmentEdit`, `getAdjustmentEdit` | The panel; with `ProcNum` the figures of a procedure attached just now | |
| `getAccountCharges`, `Scope` `Patient` | Attach | `ProcCompleteAddAdj`, by the procedure's date |
| `createAdjustment` | A new one. `PercentOfFee` goes along when it was a percent, `IsFromCollections` after a payment from the agency | `AdjustmentCreate` by the date; `AdjustmentEditZero` for an amount of 0 |
| `updateAdjustment`, `If-Match` | A stored one; only the fields that differ. Without a change nothing is sent | `AdjustmentEdit`, by the stored date and the new one |
| `deleteAdjustment`, `If-Match` | **Delete** | `AdjustmentEdit`; for one of 0 entered today also `AdjustmentEditZero` |

Without the permission a stored one can be read, and the panel names what is missing.

**With keys:** Ctrl+S and Ctrl+Enter save and close, Esc closes.

## Left out

| | Why |
|---|---|
| An adjustment of sales tax that AvaTax made is locked in the Windows app without `SalesTaxAdjEdit` | The server doesn't work with AvaTax, so the page doesn't know those types |

## Related

[account.md](account.md) · [commlog.md](commlog.md) · [appointment.md](appointment.md)
