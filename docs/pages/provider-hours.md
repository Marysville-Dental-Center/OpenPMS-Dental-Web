# Schedules (`provider-hours`)

**Address** `/appointments/schedules?from=…&to=…` · **size** M · **seen in** phase 2, **complete in** phase 6 · [parity.md](../parity.md#appointments)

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
| Day before, day after | Saves this one first | `FormScheduleDayEdit:574–595` |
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
| Clear, copy, paste, repeat | `clearSchedules`, `copySchedules`; questions `ScheduleOverlap`, `ScheduleReplace`, `ScheduleReplaceMissing` |

Right: `Schedules` to change anything.

## The page

```
┌ Schedules   January – December 2027   Work week ▾   People ▾   Notes ▾   Clinic ▾        Copy ▾  Print ┐
├ Mon │ Tue │ Wed │ Thu │ Fri                                        │ Panel: Tuesday, January 12         │
│ …   │ Dr. Example 8–5  │ …                                         │ Dr. Example   8:00–17:00  Op 1, 2  │
│     │ Anna Sample 7–3  │                                           │ + Time   + Note   + Holiday        │
│     │                  │                                           │ ‹ day before     day after ›  Save │
└──────────────────────────────────────────────────────────────────-┴────────────────────────────────────┘
```

| Old | New |
|---|---|
| Edit Day, and a window for each block | The panel beside the calendar; a block is edited in its line |
| Copy Day, Copy Week, Paste, Repeat, Replace, Warn | One dialog **Copy**: what, where to, how often, replace or not, with "changes 48 days, leaves out 2 holidays" before it is done |
| "Please refresh first" | Falls away: the calendar follows the ticks at once |
| Practice Notes, Clinic Notes | Ticks under **Notes** |
| Lists by the half hour | A field for the time that takes `8`, `8:30`, `5p` |

Changing one day stays one save for the day. Nothing is copied from a clipboard that one can't see: the dialog names both ranges.

**Used:** looking up **daily**, mostly in the side column of the book; one day's change **weekly**; copying forward **a few times a year**; holidays once a year.

**Tablet:** the calendar as a list by day, the panel from below. **Phone:** one's own hours, to read. Both are enough, as the year is planned at a desk.

## What is missing

Nothing.

## Related

[schedule.md](schedule.md) · [parity.md](../parity.md#appointments)
