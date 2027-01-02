# Setup of insurance (`setup-insurance`)

**Address** `/setup/insurance/{Page}` · the place has size L and **phase** 6 · [parity.md](../parity.md#setup)

**Status.** 2027-01-01. Built, but for what stands at the end: Claim Forms (the list), Clearinghouses with their payers, Insurance Blue Book, Insurance Categories, Insurance Filing Codes, Insurance Verification, Payer IDs and Predeterminations.
How a list and a page of settings work: [Setup](setup.md).

## Claim Forms

`FormClaimForms`. Add and the name of one open the [editor](claim-form-editor.md). Duplicate, export to a file and import from one, in the form that the Windows app writes and reads; Set Default; Reassign gives the plans of one form to another and says how many changed.
Delete: not while a plan uses it, or a provider has it as the default.

## Clearinghouses

`FormClearinghouses`, `FormClearinghouseEdit`. What the window asks about when one closes it (no default, or one with the wrong format) stands above the list.

| | Rule | Read in |
|---|---|---|
| Set Default | A dental e-claim format for dental claims, med/inst for medical ones. The first one of all serves for eligibility too | `FormClearinghouses:430` |
| Format | x837D_4010 is not offered any more; who has it is asked to choose 5010 | `ClaimFormat4010` |
| Who sends the claims | While the API does, only its connection is in the list, and when the program fetches reports doesn't count. The server refuses a change while claims are on their way | `setClaimsOwner` |
| X12 fields | Checked as the window does, and only for the formats x837 | `FormClearinghouseEdit.ValidateFields` |
| A clinic | It can be saved though something of the practice's is still to be put right. Sign-in, folders, sender and services of its own. What is the same as the practice's follows it, also when that is changed in the same edit | `Clearinghouses.OverrideFields`, `saveClearinghouse` |
| Clinic above the list | The list shows that clinic's export folder, and the panel begins with that clinic. Who is limited to some clinics has only these, and changes nothing of the practice's | `FormClearinghouses.FillGrid` |
| Password, Location ID, ISA02, ISA04 | Never shown. Blank keeps what is stored; Clear takes it away with the save | `getClearinghouseEdit` |
| A new sign-in for ClaimConnect | With PayConnect turned on, or statements through DentalXChange, it says that these are usually changed too | `FormClearinghouseEdit.SaveToCache` |
| OpenPMS API as Comm Bridge | Sets the receiver, a 5010 format and production, and needs no sign-in | `OpenPmsApiClearinghouse.ApplySetup` |

## Clearinghouse Payers

`FormClearinghousePayers`, `FormClearinghousePayerEdit`. Whom the API sends claims to.

| | Rule | Read in |
|---|---|---|
| Send claims automatically | Only for a payer whose claims go electronically. Turning it on is asked about | `FormClearinghousePayers:190` |
| Carriers | With one of them the address and the tax ID are theirs, and aren't typed here. It says from which carrier they come, and which of the carriers' claims go elsewhere or are printed. Before the first carrier takes the place of a typed address or tax ID it is asked about | `OpenPmsApiPayers.Validate`, `GetCarrierNotes`, `GetCarriersAddedQuestion` |
| A new payer | Needs a fax number, an address or carriers, and payer IDs or carriers | `OpenPmsApiPayers.Validate` |
| Name and payer IDs | The name of a payer that is there stays. The IDs are changed only of one that the practice added | `updateClearinghousePayer` |

## Predeterminations

`FormPredeterminationSetup`. Codes and quiet time are settings of the practice. The follow-up belongs to a job of the server and is saved by itself; what the job has beside it stays. Codes that the practice doesn't have may stand there, and the page says which. One can be picked from the list of procedure codes. A task list that is archived keeps its name; one that is gone is called deleted.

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

**Operations:** read, add, change and reorder of `CovCat`, `CovSpan`, `InsFilingCode`, `InsFilingCodeSubtype` and `ElectID`; `resetCovCats`, `deleteCovSpan`, `deleteInsFilingCode`, `deleteInsFilingCodeSubtype`, `listInsBlueBookRules`, `saveInsBlueBookRules`, `getClaimForm`, `getClaimFormWhole`, `saveClaimForm`, `deleteClaimForm`, `reassignClaimForm`, `savePreferences`;
`getClearinghouse`, `getClearinghouseEdit`, `saveClearinghouse`, `deleteClearinghouse`, `getClaimsOwner`, `setClaimsOwner`; `listClearinghousePayers`, `getClearinghousePayer`, `createClearinghousePayer`, `updateClearinghousePayer`, `markElectIDsMedicaid`; `listWorkflowJobs`, `getWorkflowJob`, `updateWorkflowJob`, `getTaskListTree`.
**Permissions:** `Setup`; `CarrierEdit` for payers; `WorkflowSetup` for the follow-up.

## What is missing

| What | Why |
|---|---|
| The forms that come with the program, and copying them | They are files of the Windows app |
| Anonymous fee sharing | Left out of the web app by decision. What is stored stays |
| This Computer, and making a folder that isn't there | The page doesn't know the computer's name and sees no folders |
| The sender's telephone number put in order while one types, for the formats that aren't x837 | It is saved as it is typed |
| The partner identity that is stored | The server doesn't tell it. A new one can be typed |
| Moving a channel with the mouse | A button moves it one place earlier |
