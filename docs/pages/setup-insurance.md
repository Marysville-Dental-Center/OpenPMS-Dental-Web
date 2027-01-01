# Setup of insurance (`setup-insurance`)

**Address** `/setup/insurance/{Page}` · the place has size L and **phase** 6 · [parity.md](../parity.md#setup)

**Status.** 2027-01-01. Built: Claim Forms (the list), Insurance Blue Book, Insurance Categories, Insurance Filing Codes, Insurance Verification and Payer IDs. Clearinghouses and Predeterminations follow.
How a list and a page of settings work: [Setup](setup.md).

## Claim Forms

`FormClaimForms`. Duplicate, export to a file and import from one, in the form that the Windows app writes and reads; Set Default; Reassign gives the plans of one form to another and says how many changed.
Delete: not while a plan uses it, or a provider has it as the default.

## Insurance Blue Book

`FormInsBlueBookRules`, `FormInsBlueBookRuleEdit`. Settings, order and limits are saved together.

| | Rule | Read in |
|---|---|---|
| Limits | Typed in the list. Without a kind of limit there is none; the manual schedule and the standard provider fee have none | `FormInsBlueBookRuleEdit:30` |
| Insurance Plan | Counts only while "Use Insurance Plan in hierarchy" is on | `FormInsBlueBookRules:85` |
| Legacy Blue Book | Asks whether to set up fee schedules for plans without one. Without them the rest is saved all the same | `FormInsBlueBookRules:215` |

## Insurance Categories

`FormInsCatsSetup`, `FormInsCatEdit`, `FormInsSpanEdit`. Dragged into their order, with their ranges of codes beside them. None is deleted, only hidden.

| | Rule | Read in |
|---|---|---|
| Default Percent | 0 to 100, or blank | `FormInsCatEdit:45` |
| A range | The first code doesn't come after the last. A code that isn't a standard one is asked about | `FormInsSpanEdit:40` |
| Set to Defaults | The server says which category is missing or there twice; then nothing is reset | `resetCovCats` |

## Insurance Filing Codes

`FormInsFilingCodes`, `FormInsFilingCodeEdit`, `FrmInsFilingCodeSubtypeEdit`. A description and an electronic claim code are needed. Subtypes are saved at once, so a new code is saved first. Delete takes the subtypes along, and isn't possible while a plan uses the code.

## Insurance Verification

`FormInsVerificationSetup`: after how many days a plan or a patient shows in the list, for usual plans and for those of Medicaid.

## Payer IDs

`FormElectIDs`, `FormElectIDEdit`. Begins with the list of the usual clearinghouse. Of a payer that came from a clearinghouse only Medicaid and the comment are changed here. None is deleted.

**Operations:** read, add, change and reorder of `CovCat`, `CovSpan`, `InsFilingCode`, `InsFilingCodeSubtype` and `ElectID`; `resetCovCats`, `deleteCovSpan`, `deleteInsFilingCode`, `deleteInsFilingCodeSubtype`, `listInsBlueBookRules`, `saveInsBlueBookRules`, `getClaimForm`, `getClaimFormWhole`, `saveClaimForm`, `deleteClaimForm`, `reassignClaimForm`, `savePreferences`.
**Permission:** `Setup`.

## What is missing

| What | Why |
|---|---|
| The forms that come with the program, and copying them | They are files of the Windows app |
| Adding a claim form, and changing one | With the [claim form editor](../parity.md#setup) |
| Anonymous fee sharing | Left out of the web app by decision. What is stored stays |
| Saying on a payer's list that claims go through the API | With Clearinghouses |
