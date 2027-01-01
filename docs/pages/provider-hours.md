# Schedules (`provider-hours`)

**Address** `/appointments/schedules`, with `?date= months= view= providers= employees= notes= clinic= clinicNotes= only=` · **also a panel** for one day · **size** M ·
**seen in** phase 2, **complete in** phase 6 · [parity.md](../parity.md#appointments)

**Status.** 2027-01-01. Built.

Who works when: hours and notes of providers and employees, notes and holidays of the practice. Blockouts belong to [the book](schedule.md#blockouts).
File names as [there](schedule.md#where-the-rules-were-read).

## What it shows

| | Rule | Read in |
|---|---|---|
| With the right `Schedules` | From the first of this month, twelve months, everything to change them | `FormSchedule:61–68` |
| Without it | The same calendar to read, from this week, one month; no copying, no clearing | `FormSchedule:71–80` |
| Who | Providers and employees to tick; notes of the practice; notes of the clinics | `FormSchedule:184–204` |
| Days | Work week, whole week, or weekend; at most 1,100 days | `FormSchedule:59`, `FormSchedule:187` |
| A day | One line for each block: who, from when to when, where, the note. Today's text is red | `FormSchedule:246–295` |
| For a clinic | Everybody in its operatories at once; to read only | `FormSchedule:313–317`, `FormSchedule:416` |
| Print | The calendar as shown | `FormSchedule:1079` |

## One day

Opened by a double click on a day, or from the book's side column. One clinic must be chosen where there are several (`FormSchedule:433–436`).

| To do | Rule | Read in |
|---|---|---|
| Add Time | For all providers and employees ticked; 8 to 5 is proposed. At least one person; both kinds at once is asked | `FormScheduleDayEdit:385–450` |
| Times | Lists by the half hour from 7:00 on; any time can be typed; stop after start | `FormScheduleEdit:67–71`, `FormScheduleEdit:108–116` |
| Operatories | "Not specified", or one or several. Its own stay in the list, also hidden ones or another clinic's | `FormScheduleEdit:74–88`, `FormScheduleEdit:100–106` |
| Overlap | Asked, with the providers' names | `FormScheduleEdit:133–145` |
| Note for a person, note for the practice or clinic | Can't be empty | `FormScheduleDayEdit:491–550`, `FormScheduleEdit:148` |
| Holiday | One a day, for the practice or for a clinic, never both | `FormScheduleDayEdit:553–571`, `FormScheduleEdit:155–168` |
| Delete | The rows selected; with none selected, all of the day, after a question | `FormScheduleDayEdit:598–641` |
| Search | By any word in the rows | `FormScheduleDayEdit:276–287` |
| Graph | A line for each provider and each employee with their hours from 4:00 AM to 7:00 PM, and the notes and the holiday; filter, sort and both hours can be chosen; what time it is now | `GraphScheduleDay` |
| Day before, day after, another clinic | Saves this one first; what one looks for stays | `FormScheduleDayEdit:574–595` |
| Save | The whole day at once. If it is refused, the window keeps what it shows | `FormScheduleDayEdit:645–679` |

## A week, and repeating

| To do | Rule | Read in |
|---|---|---|
| Clear Week | For those ticked, on the days shown; asked. Never a holiday, never a blockout | `FormSchedule:518–571` |
| Copy Day, Copy Week | Remembers the days; changes nothing. Someone must be ticked | `FormSchedule:574–629` |
| Paste | Not onto its own dates (`FormSchedule:713`) | `FormSchedule:656–813` |
| Repeat | That many days or weeks, at most 1,250 days or 250 weeks | `FormSchedule:816–851` |
| Replace Existing | Asked; asked again when somebody ticked has nothing to copy and would lose their hours | `FormSchedule:895–908` |
| Warn on Provider Overlap | Asked, with the names | `FormSchedule:750–763` |
| Holidays in between | Left as they are, and said how many | `FormSchedule:766–796` |
| The choice of people changed since the last refresh | Refused until it is refreshed | `FormSchedule:526`, `FormSchedule:845` |

## Operations

| For | Operation |
|---|---|
| The calendar | `getScheduleMonth` (any range up to 1,100 days) |
| One day | `getScheduleDay`, `saveScheduleDay` with `If-Match` |
| Print | `logPrinting` with `StaffSchedule`, before the browser's print window opens |
| Clear, copy, paste, repeat | `clearSchedules`, `copySchedules`; questions `ScheduleOverlap`, `ScheduleReplace`, `ScheduleReplaceMissing` |

Right: `Schedules` to change anything.

## The page

A month at first, or 3, 6 or 12. Who can't change the hours has the month from this week's Sunday on, until they go to another day. The first and the last week are whole, and the days of the neighbor months are paler. Each day has who works from when to when, a provider with their color, the notes and the
holiday. Today says so by its word.

| Old | New |
|---|---|
| From Date, To Date, Refresh | **Go to**, **Show** and the arrows. The calendar follows each choice, and what a colleague changes shows by itself |
| Edit Day, and a window for each block | The panel of the day: a block is changed in its line, its operatories and its note below it |
| Providers and employees with "none" | Ticks. All providers at first, and the employees too where the practice has **Automatically select all providers/employees** |
| Practice Notes, Clinic Notes | Ticks beside them |
| The box for the clinic | The same. Who is kept to some clinics has only those to choose from, also when the address names another |
| Show Clinic Schedules | **Only this clinic's operatories**, when a clinic is chosen. Copy and Clear are off then, as in the window |
| Copy Day, Copy Week, Paste, Repeat, Replace, Warn | One panel **Copy hours**: what, where to, how often, for whom |
| Clear Week | **Clear hours** behind "…", for a week at first, or for any time up to 1,100 days |
| Double click | One click, or Enter. With one provider or one employee chosen, or one of each with the same first and last name, the day begins with what is theirs |
| The box for the clinic in Edit Day | The same. A day that was changed is saved first |
| OK + Goto Schedules | **Go to Schedules**, where the day was opened from elsewhere: it saves, and opens the month of that day |

**One day.** The whole day is one save, with its version. When somebody else has changed it meanwhile, theirs is taken over beside one's own, block by block, and nothing of theirs is deleted. After a save
the numbers of what was new are known, so a second save makes nothing twice. The calendar and the appointment book read the day again at once.

**Graph** beside **List** draws the day as it is typed, also what isn't saved yet: who works along the hours, and today a line for now. Filter, Sort and the hours stay from day to day. It is to look at; a day is
changed in the list, and a save that is refused leads back there.

**Before something is copied** the page counts from what the calendar shows: how many entries will be added on how many days, how many already there will be deleted first, for whom nothing is copied so that they only lose, and
how many holidays stay. A day that only loses entries isn't among the days. The words are the same as in the Windows app. The same stands in the question, whose first button is Cancel. It also says how many of the people chosen have nothing to copy and nothing to lose. What the question has said isn't asked again by the server; an overlap is. Without the notes of the practice a
holiday isn't seen by the copy, and its day gets hours: that is said too.

**When the answer of a copy or a clear is lost**, the page is closed until an answer is there, and only the very same can go again. Who leaves instead is warned, and the calendar is read anew.

**On paper** stands what the page shows: "Schedule", the months, the clinic if one is chosen, and a row for each week with everything that stands in its days. The names of the days are on each sheet again, and a
week is never divided where it fits on one. With Saturday and Sunday the paper lies across.

**The panel** `provider-hours` opens one day from anywhere: `openPanel("provider-hours", { day, ClinicNum })`.

**Keys:** the arrows go from day to day, Enter opens one, `Ctrl+S` saves it, Escape closes it.

**Tablet:** the same calendar. **Phone:** the days below each other.

## Differs from the window, on purpose

| What | Why |
|---|---|
| The day saves first when one goes to the day before or after only if something was changed | There is nothing to save otherwise |
| Providers and employees together aren't asked about | They are two fields, so nobody ticks one by mistake |
| Stop has to be later than start, not the same | An entry without length is a note for the program |
| A day can be opened in the view of one clinic's operatories | The panel always has the whole day of that clinic |
| That something was remembered for copying isn't entered in the audit trail | Nothing is remembered: the copy itself is entered |
| With no clinic chosen everybody shows | The window shows only who belongs to no clinic |

## Related

[schedule.md](schedule.md) · [parity.md](../parity.md#appointments)
