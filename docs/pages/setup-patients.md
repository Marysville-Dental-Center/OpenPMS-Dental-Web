# Setup of patients (`setup-patients`)

**Address** `/setup/patients/{Page}` · the place has size M and **phase** 6 · [parity.md](../parity.md#setup)

**Status.** 2027-01-01. Built: Patient Field Defs, Field Display and Required Fields. In the old menu they stand under Family / Insurance, and so they do here.

## Patient Field Defs

`FormPatFieldDefs`, `FormPatFieldDefEdit`, `FrmPatFieldPickItem`. Dragged into their order.

| | Rule | Read in |
|---|---|---|
| Name | Needed, and no other field has it, whatever its capitals. A new name is given to the values of patients too | `PatFieldDefs.GetNameProblem` |
| Type | A pick list has to be empty before its type is changed. The fields of CareCredit keep theirs | `FormPatFieldDefEdit:60` |
| Pick list | At least one item. Names and abbreviations are there once each. All is saved with the field | `FrmPatFieldPickItem:75` |
| Merge | Two items that are stored. Their names are joined, for every patient, and it can't be undone | `mergePatFieldPickItems` |
| Delete | Not while a patient has a value, nor the last field of a CareCredit type | `deletePatFieldDef` |

## Field Display

`FormFieldDefLink`. Each field shows or not at each place, and a switch counts at once. A field of appointments that an appointment view shows can't be hidden; the page names the views.

## Required Fields

`FormRequiredFields`, `FormReqFieldCondEdit`.

| | Rule | Read in |
|---|---|---|
| Available Fields | Those of features that the practice doesn't use aren't there | `FormRequiredFields:60` |
| Conditions | One of each kind. A value is one of some or none of them; an age or a date is compared once or twice | `RequiredFieldConditions.GetRangeConditions` |
| Medicaid | Checking the length of the number belongs to Medicaid State, and is turned off with it | `FormRequiredFields:345` |

**Operations:** `getPatFieldDefWhole`, `savePatFieldDef`, `deletePatFieldDef`, `reorderPatFieldDefs`, `mergePatFieldPickItems`, `getAllFieldDefLinks`, `replaceFieldDefLinks`, `addRequiredFields`, `removeRequiredFields`, `getRequiredFieldConditions`, `setRequiredFieldConditions`, `savePreferences`.
**Permission:** `Setup`.
