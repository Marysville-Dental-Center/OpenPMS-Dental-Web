# Employees (`employees`)

**Address** `/lists/employees` · **size** S · **phase** 6 · [parity.md](../parity.md#lists)

Who works here, for the time clock, the schedules and the users. The windows are `FormEmployeeSelect` and `FormEmployeeEdit`.

**Status.** 2027-01-01. Built.

| Rule | Read in |
|---|---|
| A first or a last name is needed; blanks around them are taken away | `FormEmployeeEdit:117` |
| Five boxes say who shows: hidden ones only when asked for | `FormEmployeeSelect:55` |
| A title that is hidden now stays with who has it, and says so | `Employees.GetTitleText` |
| Delete: not with clock events, time adjustments or a user. The schedule goes too | `deleteEmployee` |
| Delete all unused employees: those that show; the answer names who was kept, and why | `FormEmployeeSelect:190` |
| Export List: what shows, as a file for a spreadsheet, with the personal e-mail address too | `FormEmployeeSelect:215` |

**Operations:** `listEmployees`, `getEmployee`, `createEmployee`, `updateEmployee`, `deleteEmployee`, `deleteUnusedEmployees`.
**Permission:** `Setup`, to see the list too.

## What is missing

| What | Why |
|---|---|
| Calling a number from the list | With the softphone |
