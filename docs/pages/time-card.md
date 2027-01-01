# Time card (`time-card`)

**Address** `/time-cards/{EmployeeNum}`, with `?period=…`, `?view=breaks` and `?by=last` · **size** M · **phase** 6 · [parity.md](../parity.md#manage)

The hours, breaks, overtime and notes of one employee in a pay period, and their corrections. The windows are `FormTimeCard`, `FormClockEventEdit` and `FormTimeAdjustEdit`.

**Status.** 2027-01-01. Built, with tests, in `web/src/modules/manage/card`, but for what stands under [What is missing](#what-is-missing).

## What it shows

| What | Rule | Code |
|---|---|---|
| The pay period | The one that today is in, else the last before it, else the first. The arrows go to the one before and the next. Without any the page leads to the setup | `periods.ts` |
| The employee | The arrows beside the name go to the next one, by first name, or by last name when one comes from Manage Time Cards; after the last comes the first. They need `TimecardsEditAll` | `TimeCardPage.tsx` |
| A row | A span, or an adjustment: date and day once for each day, In, Out, Total, Adjust, Rate2, Rate3, PTO, OT, PL, Day, Week, the clinic where there are clinics, the note. Where an adjustment has no times stands its kind, or "(Adjust)" | `CardGrid.tsx` |
| Red | What staff changed: a time that isn't the one that was clocked, hours by hand in place of those worked out. It is said for those who hear the page, and the time that was clocked shows on resting | `CardGrid.tsx` |
| Hours by hand | They go before those that were worked out, also when they are 0 | `card.ts` |
| Day | In the last row of a day; from the API | `card.ts` |
| Week | In the last row of a week, which begins on the day that the practice has set (`TimeCardOvertimeFirstDayOfWeek`): the sum of its days. In the first week with what was worked before the period, which the API gives | `card.ts` |
| Totals for Period | From the API, below their columns | `card.ts` |
| Breaks | Only the breaks, Out before In. One that lasts counts on, second by second. Not where breaks are switched off | `card.ts` |
| Colon or decimal | It begins as the practice has it (`TimeCardsUseDecimalInsteadOfColon`) and holds for the whole page; the Windows app switches the totals only. `TimeCardShowSeconds` adds seconds. Hours are cut to the minute and not rounded | `hours.ts` |

## Who may change what

| | Rule |
|---|---|
| Another's card | `TimecardsEditAll` |
| One's own | Always, unless time card security is on (`TimecardSecurityEnabled`). Then not at all with `TimecardUsersDontEditOwnCard`, and only in the current pay period with `TimecardUsersCantEditPastPayPeriods`. The page says so below the title |
| Another's protected leave | `ProtectedLeaveAdjustmentEdit` too |
| Now, Clear, Delete of a clock event | `TimecardDeleteEntry`, by the day that it was clocked |
| The status of a clock event | `TimecardsEditAll`, also on one's own card |
| Calc Daily | On one's own card with the security on the right to change it is enough; otherwise `TimecardsEditAll` |
| Calc Week OT | `TimecardsEditAll` |

What can't be done stands there with its reason. The API checks all of it again.

## What staff do

| To do | Rule | Code |
|---|---|---|
| Edit a clock event | A double click. What was clocked stays visible; the time shown is what counts. Only what is different is sent, and a time whose minute stands as it was keeps its seconds | `ClockEventPanel.tsx`, `event.ts` |
| Checked before | A first time is needed and isn't in the future; the second isn't before the first; it is taken away with Clear and not by emptying it; no hours by hand while clocked in; overtime and rates aren't below 0 | `event.ts` |
| Checked by the API | More overtime than hours, the pay period of the dates, a clock-out ahead of time, which it asks about | `refusals.ts` |
| Rate 2 or rate 3 | Who types one gets 0 in the other | `ClockEventPanel.tsx` |
| The sums beside the fields | They follow what is typed, and are never sent | `event.ts` |
| A span becomes a break | It loses its hours by hand | `event.ts` |
| Add Adjustment | Now, or in another period on its last day. Hours more or less, moved to overtime, paid time off of a kind, or protected leave. Two of them together are refused in the words of the Windows app. By hand, or marked as automatic: then the next calculation may delete it | `AdjustPanel.tsx`, `adjust.ts` |
| Delete | After a question. The Windows app asks only at a clock event | |
| Calc Daily, Calc Week OT | The API works it out. What has to be corrected first stands above the card | `useCalculating.ts` |
| The note of the pay period | It is saved when one leaves the field, so there is no Save. When somebody else changed it meanwhile, what is stored now is shown and it asks before it is replaced | `NoteOfPeriod.tsx` |
| Somebody else was faster | Theirs is read, one's own stays beside it, and a person saves again | `app/form.ts` |

## Operations

| For | Operation |
|---|---|
| The card | `getClockEventTimecard` |
| A clock event | `updateClockEvent`, `deleteClockEvent` |
| An adjustment | `createTimeAdjust`, `updateTimeAdjust`, `deleteTimeAdjust` |
| The note | `setPayPeriodNote` |
| The calculations | `calculateClockEventOvertime` |
| Pay periods, kinds of paid time off, names, settings | `getReferenceData` |

## On paper

Name, days and note, the rows as on the page, and the sums as hours with a colon and with a point. What staff changed by hand is red on the page; on paper it has a `*`, as many printers have no red (`FormTimeCard`, `FormTimeCardManage:670`). The line in the audit trail goes first; without it nothing is printed.

## What is missing

| What | Why |
|---|---|
| Seconds while typing a time | The field takes minutes. A time that nobody touches keeps its seconds |
| Working From Home | The Windows app never shows its box |
