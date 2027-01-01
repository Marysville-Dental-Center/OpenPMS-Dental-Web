# Setup of the office (`setup-manage`)

**Address** `/setup/manage/{page}` · **size** L · **phase** 6 · [parity.md](../parity.md#setup)

The windows are those of Setup > Manage, read at [OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Automation is built, with its tests (`web/src/modules/setup/manage`). The other pages say where they are in the
Windows app.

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
