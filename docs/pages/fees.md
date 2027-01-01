# Fee schedules (`fees`)

**Address** `/setup/fees`, with `?view=` `groups`, `tools`, `plans` · **size** L · **phase** 6 · [parity.md](../parity.md#setup)

The fee schedules, clinics that share fees, the tools that change many fees at once, and insurance plans with the wrong schedule. The windows are `FormFeeScheds`, `FrmFeeSchedEdit`, `FrmFeeSchedNotes`,
`FrmFeeSchedNoteEdit`, `FormFeeSchedGroups`, `FormFeeSchedGroupEdit`, `FormFeeSchedTools` and `FormFeesForIns`. The fee of a single code is changed in [Procedure codes](procedure-codes.md).

**Status.** 2027-01-01. Built, but for what stands at the end.

| Part | Rule | Read in |
|---|---|---|
| The list | In its own order, dragged or with `Alt` and the arrow keys; those that don't show keep their places. Those of the manual Blue Book show among all only while the Blue Book is in use | `FormFeeScheds:60` |
| Edit | The type stays once it is saved. Global or not is asked, and a schedule with a group can't be global. Hiding says how many insurance plans have it, in any of their four places; not while a provider or a patient who isn't deleted has it, and they are named | `FrmFeeSchedEdit:80` |
| Notes | A day and a text, for some clinics or all. Clinics that one may not see stay in a note | `FrmFeeSchedNoteEdit` |
| Clean Up Allowed, Hide Unused | Both with Security Admin, and asked. Before hiding, the last good backup is named; going on without a recent one is entered in the audit trail | `FormFeeScheds:330`, `BackupBefore` |
| Groups | A clinic is in one group of a schedule at most. A new group, or one that gets another schedule, begins with the fees of one of its clinics or with the default ones. Clinics that are added get the fees of the group. Not for somebody restricted to clinics | `FormFeeSchedGroupEdit:240` |
| Fee Tools | One at a time, each asked; Clear and Increase with the number of fees. Update Fees says before how many codes have no fee in the providers' fee schedules, as planned procedures with such a code get $0.00; which schedule counts for a procedure decides the server. The server does the work, and the page follows it; it goes on when one leaves the page, and can be stopped | `FormFeeSchedTools` |
| Increase | Shows each fee as it is and as it will be before anything is changed. Only the fees of just this clinic and provider; 0 and "no fee" stay | `Fees.IncreaseNew` |
| Export, Import | The text file of the Windows app. Every code has a line, and one without a fee deletes that fee on import | `FeeScheds.ExportFeeSchedule`, `Fees.ParseImportLines` |
| Copy Code | In every schedule or in one; not for somebody restricted to clinics | `FormFeeSchedTools:900` |
| Check Ins Plans | Only the plans that one has marked are changed. Whether the Blue Book goes on or off for them is asked while it is in use | `FormFeesForIns` |

**Operations:** `createFeeSched`, `updateFeeSched`, `reorderFeeScheds`, `cleanUpFeeScheds`, `hideUnusedFeeScheds`, `listFeeSchedNotes`, `getFeeSchedNote`, `createFeeSchedNote`, `updateFeeSchedNote`, `deleteFeeSchedNote`,
`listFeeSchedGroups`, `getFeeSchedGroup`, `saveFeeSchedGroup`, `deleteFeeSchedGroup`, `startFeeToolRun`, `getFeeToolRun`, `cancelFeeToolRun`, `listFees`, `listInsPlansShown`, `listRecordUses`, `changeInsPlansFeeSched`,
`changeInsPlansPlanType`, `getBackupStatus`, `logStepWithoutBackup`, `logPrinting`.
**Permissions:** `FeeSchedEdit`; `SecurityAdmin` for Clean Up Allowed and Hide Unused; `InsPlanEdit` for plans.

**Changed from the Windows app.** Check Ins Plans changes nothing without a mark; there, no mark means all.

## What is missing

| What | Why |
|---|---|
| How many plans, patients and providers use each schedule, in the list | With the server after 1.0.0 |
| Starting a backup before Hide Unused | The last good one is enough here, as what was hidden can be shown again |
| Sharing fees without names | Left out of the web app |
