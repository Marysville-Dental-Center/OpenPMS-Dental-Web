# Database maintenance (`database-maintenance`)

**Address** `/tools/maintenance`, with `?view=` `old`, `tools`, `runs` and `?patient=` · **size** M · **phase** 6 · [parity.md](../parity.md#tools)

Checks and fixes that the server runs over the practice's records. The windows are `FormDatabaseMaintenance` and `FormDatabaseMaintenancePat`, with `FormDatabaseMaintInvalidChars`.

**Status.** 2027-01-01. Built, but for what stands at the end.

| What | Rule |
|---|---|
| Who may | `Setup` |
| Checks | By name, as in the window. Without a mark all are run, one after the other. Hidden ones show on request, and can be hidden and shown again |
| Check, Fix | Check only looks. Before Fix stands when the last good backup was; who goes on without a recent one is entered in the audit trail |
| Results | What the server says of each, or that nothing was needed. **Show me everything** has it say more |
| Stop DBM | After the check that is running |
| A check that fails | The run ends there, as in the window. When its answer was lost, the page says to look at **Runs** and runs nothing again |
| Break Down | For the checks that have one: what was found, line by line, with links to the patients that the server names |
| One patient | Only the checks that can be run for one |
| Old | Checks for one time that were run |
| Tools | Each first asks the server how much there is to do, says it, and begins after a question |
| Runs | What was run, by whom and how it ended, the last 30 days at first |
| Save | The results as a file |

**Operations:** `listMaintenanceChecks`, `updateMaintenanceChecks`, `listMaintenanceRuns`; for the checks `runAccountingMaintenanceCheck`, `runAppointmentsMaintenanceCheck`, `runClaimsMaintenanceCheck`,
`runClinicalMaintenanceCheck`, `runEmailMaintenance`, `runImagesMaintenanceCheck`, `runInsuranceMaintenanceCheck`, `runLedgerMaintenanceCheck`, `runPatientsMaintenanceCheck`, `runProceduresMaintenanceCheck`,
`runProgramLinksMaintenanceCheck`, `runSecurityMaintenanceCheck`, `runSetupMaintenanceCheck`, `runSuppliesMaintenanceCheck`, `runTasksMaintenanceCheck`, `runTimeCardMaintenanceCheck`,
`runTreatPlansMaintenanceCheck`, `repairRecallsWithMissingType`, `repairRecallTriggersWithBadCode`; for the tools `cleanInvalidCharacters`, `cleanNotesWhiteSpace`, `replaceNullTexts`, `clearOldTransactionTexts`, `recalculateDroppedPlanEstimates`; `getBackupStatus`, `logStepWithoutBackup`.

`maintenance/checks.data.ts` has the checks with the operations that know them; a test holds it against the specification. `DatesNoZeros` and a few others are run in several areas, one after the other.

## What is missing

| What | Why |
|---|---|
| Explain | The long descriptions stand in the Windows app only |
| **Print** | Printing of lists comes for all pages together. **Save** is there |
| The checks `DepositsWithNoPayments`, `PreferenceDateDepositsStarted`, and the Canadian ones | None of these operations takes the first two (X2 in [parity.md](../parity.md#operations-that-are-missing)); the Windows app has them |
| `MySQLServerOptionsValidate`, and the tools InnoDB, Optimize and Redundant Indexes | Work of the server's administrator |
| The tools Appt Procs, Conversion Payment Dates (`FormDatabaseMaintConvPayDates`), Ins Pay Fix (`FormInsPayFix`), Insurance Plan Type, Pay Plan Payments, Repeat Charge | The Windows app has them; the page names each |
| Tokens (`FormXchargeTokenTool`) | X-Charge is a program on the computer |
| The checks of one press as one line in Runs | The server doesn't keep which were run together |
