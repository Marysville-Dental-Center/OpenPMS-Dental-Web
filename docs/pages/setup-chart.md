# Setup of the chart (`setup-chart`)

**Address** `/setup/chart/{Page}` · the place has size L and **phase** 6 · [parity.md](../parity.md#setup)

**Status.** 2027-01-01. Built: Auto Codes, Code Groups, Procedure Buttons, Ortho, Perio and Prescriptions. How a list of settings works: [Setup](setup.md).

## Auto Codes

`FormAutoCode`, `FormAutoCodeEdit`, `FormAutoItemEdit`.

| | Rule | Read in |
|---|---|---|
| One | A description and at least one code; the whole is saved at once | `FormAutoCodeEdit:130` |
| Conditions | Each item has as many as the others, each of another kind, and together the items answer for every case once. Primary premolars don't exist | `AutoCodeEdit.GetProblem` |
| A code | Belongs to one auto code only | `FormAutoItemEdit:95` |
| Delete | Not while a procedure button uses it | `deleteAutoCode` |

**Operations:** `getAutoCodeWhole`, `saveAutoCode`, `deleteAutoCode`, `resetAutoCodes`.

## Code Groups

`FormCodeGroups`, `FormCodeGroupEdit`. The list is one record, in its order; hidden groups come last.

| | Rule | Read in |
|---|---|---|
| Proc Codes | Codes and ranges, without spaces, each once. A range doesn't run backward. A code needs not exist. One of the list can be picked and is added | `ProcCodeRanges.Normalize` |
| Fixed Group | Each only once | `FormCodeGroupEdit:40` |
| Show in History | Needs one code that exists; whether it is among the codes of the group is asked about, and that the row goes when one turns it off | `CodeGroupHistoryOptions` |
| Delete | Not while benefits use the group: then it is hidden | `FormCodeGroupEdit:150` |

**Operations:** `getAllCodeGroups`, `replaceCodeGroups`, `getCodeGroupsReset`, `resetCodeGroups`.

## Procedure Buttons

`FormProcButtons`, `FormProcButtonEdit`, `FormProcButtonQuickEdit`.

| | Rule | Read in |
|---|---|---|
| By category | In their order, dragged. The categories are in [Definitions](setup.md) | `FormProcButtons:120` |
| One | A description, and at least one code or auto code. An auto code needs codes | `FormProcButtonEdit:260` |
| Visit | Blank, or 1 to 99 for each code | `FormProcButtonEdit:170` |
| Image | 20 by 20 points: of another button, or from a file | `FormProcButtonEdit:95` |
| Quick buttons | In rows; a label is a word between them. A new one stands last in its row | `FormProcButtons:240` |

**Operations:** `getProcButtonWhole`, `saveProcButton`, `deleteProcButton`, `reorderProcButtons`, `resetProcButtons`, `listProcButtonQuicks`, `getProcButtonQuick` and its three saves.

## Ortho

`FormOrthoHardwareSpecs`, `FormOrthoHardwareSpecEdit`, `FormOrthoRxSetup`, `FormOrthoRxEdit`. What can be charted, and the favorites for several teeth, on one page.

| | Rule | Read in |
|---|---|---|
| Hardware | By type, each dragged into its order. Not deleted while it is charted or a prescription has it: then hidden | `deleteOrthoHardwareSpec` |
| Teeth | Brackets and elastics have teeth with commas; a wire has two ends in one arch. Typed or clicked. Where the practice uses American numbers they are written as UR6 | `Tooth.ParseOrthoCommas`, `ParseOrthoDash` |

**Operations:** `createOrthoHardwareSpec`, `updateOrthoHardwareSpec`, `deleteOrthoHardwareSpec`, `reorderOrthoHardwareSpecs`, `createOrthoRx`, `updateOrthoRx`, `deleteOrthoRx`, `reorderOrthoRxs`.

## Perio

`FormPerioSetup`, `FormPerioGraphicalSetup`, on one page with one Save.

| | Rule | Read in |
|---|---|---|
| Default probing depths | 192 digits, three for each tooth in four rows, or none at all. Full, the next tooth has the keyboard | `FormPerioSetup:107` |
| Save readings every | 0, or 10 to 3600 seconds | `PerioAutoSave.TryParseTyped` |
| Colors | Seven, with a small drawing of what each is for | `FormPerioGraphicalSetup` |

**Operations:** `savePreferences`.

## Prescriptions

`FormRxSetup`, `FormRxCombine`, `FormRxDefEdit`, `FormRxAlertEdit`.

| | Rule | Read in |
|---|---|---|
| One | Saved with its alerts for problems, medications and allergies. In the United States it is asked about a missing RxNorm | `FormRxDefEdit:210` |
| Is Proc Required | Only where the practice has procedure codes on prescriptions | `FormRxDefEdit:50` |
| Combine | Two or more; one chooses which stays, and is told what differs. Their alerts move to it | `FormRxSetup:65` |
| Duplicate | Without the alerts | `FormRxSetup:150` |

**Operations:** `listRxDefs`, `getRxDefWhole`, `saveRxDef`, `deleteRxDef`, `mergeRxDefs`.

**Permissions:** `Setup`; `RxMerge` to combine; `SecurityAdmin` for **Back to the defaults**, which the window Procedure Code Tools has for all three (`FormProcTools`).

## What is missing

| What | Why |
|---|---|
| The pictures of the program to choose from | They are files of the Windows app; the practice's own ones are offered |
| The defaults of Canada | Only for the United States for now |
