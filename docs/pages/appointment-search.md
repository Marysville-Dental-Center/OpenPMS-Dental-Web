# Find a time (`appointment-search`)

**Address** none of its own: a panel of [the book](schedule.md) · **size** M · **phase** 2 · [parity.md](../parity.md#appointments)

The Windows app has a small search beside the schedule and a window, Advanced Appointment Search. They become one panel. File names as
[with the book](schedule.md#where-the-rules-were-read).

## What it shows and asks

| | Beside the schedule | Advanced | Read in |
|---|---|---|---|
| For which appointment | The one in front on the pinboard | The same | `ControlAppt:3962`, `FormApptSearchAdvanced:39` |
| From | The day after the date typed | From and to; tomorrow, for two years | `ControlAppt:3970`, `FormApptSearchAdvanced:50–52` |
| Time of day | Starting before, starting after | The same | `ControlAppt:3892–3921`, `FormApptSearchAdvanced:212–223` |
| Providers | Those of the view; buttons for all dentists, all hygienists, and a list to pick from | The same, by clinic | `ControlAppt:3925`, `FormApptSearchAdvanced:404–412` |
| Blockouts | Those the appointment's type is meant for, without asking | One or several types, or none. Types for "do not schedule" aren't offered | `FormApptSearchAdvanced:141–151`, `FormApptSearchAdvanced:359–368` |
| Where | The operatories of the view or the clinic | A clinic, or an appointment view | `ControlAppt:3939–3960`, `FormApptSearchAdvanced:264–303` |
| What comes back | The first opening of each of ten days | Up to 15 days; with several blockout types one row for each | `ControlAppt:3970`, `FormApptSearchAdvanced:283–290` |
| Columns | Day, date, time | The same, and the blockout | `FormApptSearchAdvanced:168–175` |
| A click on a row | The book goes to that day | The same | `FormApptSearchAdvanced:386–390` |
| More | The next days | The same | `FormApptSearchAdvanced:394–401` |

**When something is open** is decided by the API, by the practice's setting `AppointmentSearchBehavior`:

| Setting | An opening is where |
|---|---|
| Provider time | The provider works and isn't needed elsewhere at the times of the pattern that are the provider's. No room needs to be free |
| Provider time and operatory | An operatory is free for the whole length too |

Holidays have none, and no opening goes past midnight. Without a provider and a blockout type there is nothing to look for
(`FormApptSearchAdvanced:228–237`).

## Operations

`searchAppointmentOpenings`, for both. It answers day by day with `DateSearchedTo` and `HasMore`; **More** is the same request from the next day on. Right: `AppointmentsModule`.
Then the appointment is put in place with `moveAppointment` or `schedulePlannedAppointment`.

## The page

```
┌ Find a time for: Anna Sample, 60 min, cleaning          ✕ ┐
│ Provider  [same hygienist ▾]   From [tomorrow]            │
│ Any time · mornings · afternoons · after school           │
│ More ▸  to, starting between, blockouts, clinic or view   │
├ Tue Jan 12   9:00   Op 2   Dr. Example        [Take it]   │
│ Wed Jan 13  14:30   Op 1   Dr. Example        [Take it]   │
│ …                                             More days   │
```

- It opens with what the appointment says: its provider, its length, its type's blockouts. So the common case is one click.
- Resting on a row, or moving to it with the arrow keys, shows that day in the book with the place outlined. **Take it**, or Enter, puts it there; the questions of a move follow.
- "Mornings", "afternoons" and "after school" fill in the two times.
- Dentists, Hygienists and the list to pick from are in the provider field. Advanced is **More**; what was chosen there is remembered for the person until they sign out.
- **In the book itself** the openings of the day shown are marked while the panel is open ([ui.md](../ui.md#the-appointment-book)).

**Used:** the simple search daily by whoever answers the phone; several providers now and then; blockout types only in practices that plan by blocks.

**Tablet:** the panel from below, the list first, the book above it. **Phone:** not needed.

**Built** so, but for these: the openings of the providers of a view are found with **All dentists**, **All hygienists** or **Anybody**; what was chosen is not remembered;
the rows are chosen with a click or the arrow keys, not by resting on them. Where the API names no operatory (`ProviderTime`), the page takes the first of the view in which
that provider works then and nobody else is. What lies outside of the operatories of the view can't be taken, and that is said.

## What is missing

Both are members of `searchAppointmentOpenings`; neither needs a new operation.

| Needed for | What there is | Proposed | Until then |
|---|---|---|---|
| **Schedule** from Treatment Plan, Recall or Chart: openings are shown before there is an appointment | It takes the length and pattern from `AptNum`, which is required | In place of `AptNum`: `Pattern`, `IsHygiene` and `AppointmentTypeNum` | A draft is stored first (`saveAppointmentEdit` with `IsDraft`) and taken back with `cancelNewAppointment` when it is given up |
| Marking **every** opening of the day shown | The first opening of each day (with blockout types, the first in each) | A switch that lists all of them, for at most 7 days | Only the first is marked. The page doesn't work out the others itself, as the rule would then be in two places |

## Open question

| | Question | Proposed |
|---|---|---|
| 4 | What should be searched when nothing is chosen: the appointment's **own provider**, or everybody of the view as in the Windows app? | The own provider first, with "anybody" one click away |

## Related

[schedule.md](schedule.md) · [appointment.md](appointment.md)
