# Manage time cards (`time-cards`)

**Address** `/time-cards`, with `?period=…` and `?clinic=…` · **size** M · **phase** 6 · [parity.md](../parity.md#manage)

The hours of all employees in a pay period, and what makes them ready for the payroll. The window is `FormTimeCardManage`.

**Status.** 2027-01-01. Built, with tests, in `web/src/modules/manage/cards`, but for what stands under [What is missing](#what-is-missing).

## What it shows

| What | Rule | Code |
|---|---|---|
| Who | Needs `TimecardsEditAll`; without it the page names the permission and reads nothing | `TimeCardsPage.tsx` |
| The list | Everybody who isn't hidden, by last name: Total Hrs, the three rates with their overtime, PTO, PL Hrs, the note of the pay period. All figures are the API's, which doesn't round them; the page shows them as [the time card](time-card.md) does | `TimeCardsPage.tsx` |
| Who has to be corrected first | In red in place of the note, and without hours: a day without a clock-out, or a span over several days. New: how many there are stands above the list | `payroll.ts` |
| The clinic | One, none or all, in a practice with clinics | |
| Pay period | As on [the time card](time-card.md) | `PeriodBar.tsx` |

## What staff do

| To do | Rule |
|---|---|
| Open a time card | A double click. Its arrows then go by last name, as this list does. Back leads here again |
| Daily, Weekly | For the marked employees; without any for all, after a question. Each employee is on their own: who has an error keeps everything as it was, and the message says what has to be corrected |
| Clear Manual Adjusts, Clear Auto Adjusts | For the marked ones, after a question. The first can't be taken back; the other comes again with the next calculation |
| Export Grid | All columns with tabs between them, `ODPayroll<day>_<time>.TXT` |
| Export ADP | `EPI<company code><00 to ZZ>.CSV`: a line for each rate that has hours, paid time off beside the first; the payroll ID with six digits; names where the practice wants them (`TimeCardADPExportIncludesName`) |
| Export ADP Run | `<frequency>-<first day>-<last day>-<00 to ZZ>.CSV`: a line for each kind of pay |
| Setup | Leads to Setup > Manage > Time Cards |

**The files** are the same, letter by letter, as those of the Windows app, and have no mark of their letters at the beginning, as the payroll service reads the first line. Hours are
rounded there to two decimals, half of one upward. As in the Windows app a file is written also when the service won't read it, and the page says why: the company code, a payroll ID
outside 51 to 999999, letters that the service doesn't take, a pay frequency that doesn't fit the period, no IID.

**Other than the Windows app:** a browser chooses the folder itself and doesn't say which files are there. So the two letters at the end of a name count from 00 each time that the
page is opened, and the browser adds a number of its own when the name is taken.

## Operations

| For | Operation |
|---|---|
| The list | `listTimeCardsManaged` |
| Daily, Weekly | `calculateClockEventOvertime` |
| Clear | `clearClockEventCalculations` |

## On paper

**Print All** and **Print Selected**: each card on sheets of its own. When one can't be read nothing is printed, as a pile with one missing looks whole. **Print Grid**: the list as it stands, across, with the pay period, the day of the paycheck and the clinic. The line in the audit trail goes first; without it nothing is printed.

## What is missing

| What | Why |
|---|---|
