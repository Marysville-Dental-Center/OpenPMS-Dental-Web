# Setup of the chart (`setup-chart`)

**Address** `/setup/chart/{Page}` · the place has size L and **phase** 6 · [parity.md](../parity.md#setup)

**Status.** 2027-01-01. Built: Auto Codes, Code Groups and Procedure Buttons. Ortho, perio and prescriptions follow. How a list of settings works: [Setup](setup.md).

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
| Proc Codes | Codes and ranges, without spaces, each once. A range doesn't run backward. A code needs not exist | `ProcCodeRanges.Normalize` |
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

**Permissions:** `Setup`; `SecurityAdmin` for **Back to the defaults**, which the window Procedure Code Tools has for all three (`FormProcTools`).

## What is missing

| What | Why |
|---|---|
| The pictures of the program to choose from | They are files of the Windows app; the practice's own ones are offered |
| The defaults of Canada | Only for the United States for now |
