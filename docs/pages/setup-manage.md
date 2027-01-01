# Setup of the office (`setup-manage`)

**Address** `/setup/manage/{page}` · **size** L · **phase** 6 · [parity.md](../parity.md#setup)

The windows are those of Setup > Manage, read at [OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Automation, Inventory, Reports, Tasks and Time Cards are built, with their tests (`web/src/modules/setup/manage`).
The other pages say where they are in the Windows app.

## Automation (`automation`)

`FormAutomation`, `FormAutomationEdit`, `FormAutomationConditionEdit`.

| | Rule |
|---|---|
| A rule | One trigger and one action. Triggers and actions have their old names |
| Actions | Those that the trigger can have: SetApptASAP and SetApptType with a new appointment, PrintRxInstruction with a prescription |
| What an action needs | A commlog type, a message, a sheet of the right kind, an appointment type or a patient status. Only that field shows |
| Procedure codes | With ProcedureComplete and ProcSchedule. At least one, and each has to exist |
| Conditions | All of them have to hold. A condition shows what its field can be compared with; Procedure Clinic Differs and Carriers Match go with one trigger each |
| Saving | The rule and its conditions at once. When a colleague changed it meanwhile, that is said and nothing is written |

**Permission:** Setup. Without it one can read them.

**Operations:** `getReferenceData`, `getAutomationWhole`, `saveAutomation`, `deleteAutomation`.

## Time Cards (`time-cards`)

`FormTimeCardSetup`, `FormPayPeriodEdit`, `FormPayPeriodManager`, `FormTimeCardRuleEdit`.

| | Rule |
|---|---|
| Choices | Changed on the page and saved together. The ADP Company Code has two or three letters or digits |
| Pay Periods | Those of the last 6 months and later; the older ones on demand. The one of today is marked |
| One period | Start, end and paycheck, in this order. No day is in two periods |
| Delete Selected | Not one that is over, and not when a time on the clock would be left without a period. One by itself can be deleted |
| Generate Many | By weeks, every 2 weeks, monthly or twice a month; the paychecks on a day of the week, or so many days after, around weekends if one likes. They show first, each can be changed or left out, and all are saved with the choices they were made with |
| Rules | For everybody or for some; each of several people gets a rule. At least one thing has to be in it. Hours a day don't go together with times of the day: where both are there, a line says for whom |

**Permission:** Setup, for periods and rules also Edit All Time Cards.

**Operations:** `savePreferences`, `getPayPeriod`, `createPayPeriod`, `updatePayPeriod`, `deletePayPeriod`, `createPayPeriods`,
`deletePayPeriods`, `getTimeCardRule`, `createTimeCardRules`, `updateTimeCardRule`, `deleteTimeCardRule`.

The old window couldn't be closed while the rules didn't go together. Here it is only said, all the time.

## Tasks (`tasks`)

`FormTaskPreferences`, `FormTaskInboxSetup`. The choices for all, and beside them each user's inbox: a task list of the first row that
isn't archived, dated or repeating. An inbox is saved when it is chosen. Where the tasks are docked is each person's own choice.

**Operations:** `savePreferences`, `getTaskListTree`, `setUserodInboxes`. **Permission:** Setup.

## Inventory (`inventory`)

`FormInventorySetup`, `FormSupplyProcCodes`. Whether stock is tracked, how early an expiry is said, and which materials a procedure code
usually uses, each with a quantity above 0. The materials of a code are saved as a whole; without any the code leaves the list.

**Operations:** `savePreferences`, `listSupplyProcCodes`, `replaceSupplyProcCodes`, `listSupplies`. **Permission:** Setup.

## Reports (`reports`)

`FormReportSetup`. The names, the order within a category, the favorites and the hidden ones; each change counts at once. A favorite isn't
hidden. With Security Admin also which reports a user group may run, one by one, all or none; all means those that come later too. The
choices for reports are under **Misc Settings** (`?view=misc`).

**Operations:** `getAllDisplayReports`, `setDisplayReports`, `listGroupPermissions`, `setItemPermissions`, `savePreferences`.

A separate server for reports is set up where the server runs, not here.
