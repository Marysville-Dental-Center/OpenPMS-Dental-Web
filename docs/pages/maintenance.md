# Maintenance (`maintenance`)

**Address** `/maintenance`, with `?assigned=U12`, `G3` or `none`, `mine=1`, `item=` for one that a reminder names, and `?history=all` or the number of an item, with `from` and `to` ·
**size** M · **phase** 6 · [parity.md](../parity.md#manage)

What has to be tested, cleaned or serviced in the office, and what was done. The windows are `FormMaintBoard`, `FormMaintRecordEdit`, `FormMaintHistory`, `FormMaintItemEdit`,
`FormMaintFieldEdit` and `FormMaintWorkDays`.

**Status.** 2027-01-01. Built, with tests, in `web/src/modules/manage/maintenance`, but for what stands under [What is missing](#what-is-missing).

## When something is due

The API gives the schedule, when it was done, and the work days, and leaves the rest to its clients. So both programs have the same rules, here in `schedule.ts` (`MaintSchedules`,
`MaintWorkCalendar`, `MaintBoard`).

| What | Rule |
|---|---|
| Every N days, weeks, months, years | Counted from the first due date, so the ends of months don't drift. What was done covers the due date that it closes, and every one until the day it was done |
| On weekdays | The next checked day after what is covered |
| N after last done | From the last day it was done |
| Work days | It is due on the last work day on or before that day. A weekday that is none is passed over. Work days are those with a schedule of a provider or an employee; before and after all schedules the weekdays of **Work Days...**; a holiday never |
| How urgent | Overdue before today; due soon from the lead time on; else upcoming. Today is the practice's day |

## Where each rule is

| What | Rule | Code |
|---|---|---|
| The board | Overdue first, the oldest first, then due soon, upcoming, without a schedule, hidden. By person or group, **Mine only**, **Show hidden**. A reminder opens it on its item, also on a hidden one | `MaintenancePage.tsx` |
| Record | Needs `MaintenanceRecord`, and an item that isn't hidden. The day done is today or before. It closes the due date that the board showed. Each step is ticked, and each result entered in its line | `RecordPanel.tsx`, `Lines.tsx` |
| Flagged | A Fail, the failing answer, a number outside of its limits: then corrective actions are needed, and it is asked first. Steps that aren't ticked are asked about too | `values.ts` |
| Files | A file that is a result, and the picture of a step, go to the server before what names them. Their names begin with the practice's time. Sent again, the same file is the same one | `files.ts` |
| A lost answer | What was entered stays. Saved again it is the same completion | `RecordPanel.tsx` |
| History | Of one item or all, for a year until somebody chooses other days: late by how many days, the checklist, the results, who corrected it. An attachment shows below; what isn't a picture or a PDF is only kept | `History.tsx` |
| Correct | By who recorded it, or with `MaintenanceSetup`. The lines are those of then, with the limits of today. What isn't changed keeps its flag. It shows what it changes and asks. Nothing is ever deleted | `RecordPanel.tsx`, `values.ts` |
| Add Item, Edit Item | With `MaintenanceSetup`: schedule, reminder, person or group, equipment, hidden, checklist with pictures, results with unit, limits, failing answer and required. Below the schedule stands when it is due next | `ItemPanel.tsx`, `setup.ts` |
| Delete | Only an item without a completion; else it is hidden. After a question | `ItemPanel.tsx` |
| Work Days... | With `MaintenanceSetup`: the setting `Maintenance.WorkDays` | `WorkDaysPanel.tsx` |
| Export | The board and the history as .csv or .txt | |

**Operations:** `getMaintBoard`, `getMaintItemWhole`, `createMaintItemSetup`, `saveMaintItemSetup`, `deleteMaintItem`, `createMaintRecord`, `correctMaintRecord`, `listMaintRecords`,
`getMaintRecord`, `listMaintRecordValues`, `uploadMaintFile`, `getMaintStepPicture`, `getMaintRecordValueFile`, `listEquipments`, `getSettingValues`, `updateSettingValues`.

## On paper

The board with how much is overdue, and the history with its days, both across (`FormMaintBoard:353`, `FormMaintHistory:252`). The line in the audit trail goes first; without it nothing is printed.

## What is missing

| What | Why |
|---|---|
| Refresh | The board follows what colleagues do by itself |
