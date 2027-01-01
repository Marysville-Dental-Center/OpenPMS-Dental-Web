# Database maintenance (`database-maintenance`)

**Address** `/tools/maintenance`, with `?view=` `old`, `tools`, `runs` and `?patient=` · **size** M · **phase** 6 · [parity.md](../parity.md#tools)

Checks and fixes that the server runs over the practice's records. The windows are `FormDatabaseMaintenance` and `FormDatabaseMaintenancePat`, with `FormDatabaseMaintInvalidChars`, `FormDatabaseMaintConvPayDates`, `FormInsPayFix` and `FormRepeatChargeEditMulti`.

**Status.** 2027-01-01. Built, but for what stands at the end.

| What | Rule |
|---|---|
| Who may | `Setup` |
| Checks | By name, as in the window. Without a mark all are run, one after the other. Hidden ones show on request, and can be hidden and shown again |
| Check, Fix | Check only looks. Before Fix stands in how many checks the last Check found something, or that not all of them were checked just before; and when the last good backup was; who goes on without a recent one is entered in the audit trail. Two fixes are named before, as nobody would expect it of them: a payment without splits is deleted, and a tooth number that doesn't exist becomes tooth 1 |
| Results | What the server says of each, or that nothing was needed. **Show me everything** has it say more |
| Stop DBM | After the check that is running |
| A check that fails | The run ends there, as in the window. When its answer was lost, the page says to look at **Runs** and runs nothing again |
| Break Down | For the checks that have one: what was found, line by line, with links to the patients that the server names. That of `ClaimPaymentCheckAmt` also marks payments as partial, so a question stands before it |
| Explain | What a check means, how a person puts right what it found, and why it happens: the words of the window, in `maintenance/explain.data.ts` |
| One patient | Only the checks that can be run for one; `ProcedurelogDeletedWithAttachedIncome` stands only here |
| Old | Checks for one time that were run |
| Tools | Each first asks the server how much there is to do, says it, and begins after a question |
| Appt Procs, Ins Pay Fix, Pay Plan Payments, Insurance Plan Type | As the other tools. Of Ins Pay Fix and Pay Plan Payments it says afterwards which claims got no check and which patients' accounts to look at. The two of the plan type need `SecurityAdmin` |
| Conversion Payment Dates | A panel: the day of the conversion, the income transfers after it, those that are suggested marked. Who changes others as well is told how many |
| Repeat Charge | A panel: code, old and new amount, one super family, a start date, enabled or not. It says how many charges of whom change before it asks, and gives the list as a file. Needs `RepeatChargeTool` |
| Runs | What was run, by whom and how it ended, the last 30 days at first |
| Save, Print | The results as a file or on paper, on paper of the marked checks alone where some are marked. The audit trail has the printing |

**Operations:** `listMaintenanceChecks`, `updateMaintenanceChecks`, `listMaintenanceRuns`; for the checks `runAccountingMaintenanceCheck`, `runAppointmentsMaintenanceCheck`, `runClaimsMaintenanceCheck`,
`runClinicalMaintenanceCheck`, `runEmailMaintenance`, `runImagesMaintenanceCheck`, `runInsuranceMaintenanceCheck`, `runLedgerMaintenanceCheck`, `runPatientsMaintenanceCheck`, `runProceduresMaintenanceCheck`,
`runProgramLinksMaintenanceCheck`, `runSecurityMaintenanceCheck`, `runSetupMaintenanceCheck`, `runSuppliesMaintenanceCheck`, `runTasksMaintenanceCheck`, `runTimeCardMaintenanceCheck`,
`runTreatPlansMaintenanceCheck`, `repairRecallsWithMissingType`, `repairRecallTriggersWithBadCode`; for the tools `cleanInvalidCharacters`, `cleanNotesWhiteSpace`, `replaceNullTexts`, `clearOldTransactionTexts`, `recalculateDroppedPlanEstimates`, `refreshAppointmentDescriptions`, `listClaimsWithUnattachedPayments`, `fixInsurancePayments`, `detachInvalidPayPlanPayments`, `setAllInsPlans`, `listConversionIncomeTransfers`, `moveConversionIncomeTransfers`, `updateRepeatChargeAmounts`; `getBackupStatus`, `logStepWithoutBackup`.

`maintenance/checks.data.ts` has the checks with the operations that know them; a test holds it against the specification. `DatesNoZeros` and a few others are run in several areas, one after the other; `ClaimPaymentCheckAmt` has its break down in another area than its check.
`PreferenceDateDepositsStarted` is the page's own: it looks at the setting `DateDepositsStarted`, and its fix saves the day three weeks ago, as the Windows app does through the API.

## What is missing

| What | Why |
|---|---|
| The Canadian checks | For practices in Canada; the Windows app shows them only there |
| `MySQLServerOptionsValidate`, and the tools InnoDB, Optimize and Redundant Indexes | Work of the server's administrator |
| Tokens (`FormXchargeTokenTool`) | X-Charge is a program on the computer |
| The checks of one press as one line in Runs | The server doesn't keep which were run together |
