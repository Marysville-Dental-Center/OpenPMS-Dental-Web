# Time clock (`time-clock`)

**Address** none of its own: a panel from the menu at the person's letters, and a part of [Manage](manage.md) · **size** S · **phase** 2 ·
[parity.md](../parity.md#manage)

Clock in and out, with breaks. In the Windows app it is the group Time Clock of the Manage module (`ControlManage`, `PunchL`, `Punches`).

**Status.** 2027-01-01. Built, with tests, in `web/src/modules/manage/clock`, but for what stands under [What is missing](#what-is-missing).

## What it shows

| What | Rule | Code |
|---|---|---|
| The panel | One's own clock, by the employee that belongs to the user. Without one it says so, and leads to Manage | `OwnClock.tsx` |
| On Manage | All employees who aren't hidden, by first name, each with the status; the clock of the marked one beside them. One's own is marked at first | `StaffClock.tsx` |
| Filters | The beginning of the first name; **Reports To**, with those to whom somebody in the list reports; the clinic, where the practice has clinics | `who.ts` |
| Where somebody stands | Never clocked in, Working, Break, or what the last clock-out was for. A clock-out that was entered ahead of time leaves somebody at work until then | `standing.ts` |
| Server Time | The server's clock in the practice's zone, with seconds. It is measured with each answer that carries the server's time; a difference below 5 seconds counts as the way here. It only shows: nothing that is saved comes from it | `ServerTime.tsx` |
| **Today** | New: the times of the day that the server has, so that one sees that a punch is there | `Clock.tsx` |

## What staff do

| To do | Rule |
|---|---|
| Clock In | When one never clocked in, is clocked out or on a break |
| Clock Out | When one is at work. First one chooses for what: Home, Lunch or Break. Nothing is chosen beforehand: "Please select a status first." |
| Breaks switched off (`ClockEventAllowBreak`) | Lunch is called Break and is sent as Lunch; there is no View Breaks |
| For somebody else | Anybody may, unless time card security is on (`TimecardSecurityEnabled`): then it needs `TimecardsEditAll` |
| A clinic | In a practice with clinics one clocks in at one of those that one may use; at first it is the user's own |
| A refusal | In the words of the Windows app: too early and until when, already clocked in, already clocked out, out on break, clocked in until. Then the page reads what the server has |
| The day is in no pay period | It is recorded, and the page says that time cards show nothing until the pay period exists |
| View Time Card, View Breaks, View Schedule | Links below the clock, and in the menu of each employee. A double click opens the time card. View Schedule shows the hours of the marked employees, several too, and of the providers that their users are |

## Never twice, never lost

1. **One press is one punch.** A second click while the first is under way does nothing. Each press has a `PunchKey` of its own.
2. **Nothing goes out again by itself,** whatever became of the first try.
3. **After a lost answer the page reads what the server has,** and says it:

| What the server has | What stands there | Pressed again |
|---|---|---|
| The punch | "The answer was lost, but the server has it", with the status | The other button is there |
| Not the punch | That it isn't recorded so far, and when one pressed | Is a new punch, with its own time. Should the first one arrive after all, the server refuses the second of the two |
| No answer to that either | That nobody knows. **Look again** asks anew. Both buttons are there, as either can be right | Goes out as the same punch, with the same keys, which the server records once |

   The words follow the status: when the first try arrives late, they change by themselves.
4. **The time is the server's.** Where the practice lets the computer's clock count (`LocalTimeOverridesServerTime`), the API wants a time with each punch. The page asks the server for
   its time right before, for this punch, so it is as old as that one request took. Without that answer nothing is sent, and the page says that the time isn't known. The
   computer's clock has no part in it.
5. When the panel was closed meanwhile, the word comes over the page.

**Other than the Windows app:** that one keeps a punch on the computer while the server is away, and sends it later with the computer's time. The web app saves nothing later by
itself ([design.md](../design.md#82-when-something-is-away)) and keeps nothing in the browser. Who can't be clocked in sees it at once, and has the time card corrected.

## Operations

| For | Operation |
|---|---|
| Where somebody stands, who belongs to a clinic | `listClockStates` |
| Clock in, clock out | `punchClockEvent` |
| Today | `getClockEventTimecard` |
| The server's time for a punch | `listPayPeriods`, for its `ServerDateTime` |
| Names, statuses, settings | `getReferenceData` |

## What is missing

| What | Why |
|---|---|
| With daycare, the teacher's entry in the room's log at clocking out | Daycare is left out of both programs ([decisions.md](../decisions.md#23-the-rarely-used-areas)) |
