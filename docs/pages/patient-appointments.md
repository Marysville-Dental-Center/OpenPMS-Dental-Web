# Patient appointments (`patient-appointments`)

**Address** `/patients/{PatNum}/appointments` · **size** M · **phase** 2 · [parity.md](../parity.md#appointments)

The window Other Appointments of the Windows app: all appointments of a patient, the family beside them, and the buttons to make one. `FormApptsOther:95`
means file and line, as [with the book](schedule.md#where-the-rules-were-read).

## What it shows

| Part | Rule | Read in |
|---|---|---|
| Family | Name, age, gender, when the recall is due (red from that day on, "disabled" if it is off) and for when it is scheduled. Merged members are left out. A click changes to that patient. A double click opens the recalls of the patient shown; here a button does | `FormApptsOther:127–183`, `FormApptsOther:185–192`, `FormApptsOther:620–646` |
| Appointments | Status, provider, clinic, date, time, minutes, procedures, note. By time; planned ones last, in their order. Past, today, future, planned, broken and unscheduled, notes: each in the practice's color. Opens at the end | `FormApptsOther:747–870`, `FormApptsOther:905` |
| Planned | With their number; "(Complete)", "(Scheduled)" where it is so. Complete ones only when ticked | `FormApptsOther:806–839`, `FormApptsOther:195` |
| Notes | The patient's note of the appointment book, which can be changed here; the family's urgent financial note | `FormApptsOther:96`, `FormApptsOther:649–669` |
| On opening | Says when the patient isn't active or is deceased | `FormApptsOther:115–123` |

## What staff do

Making one needs `AppointmentCreate`, and isn't for a patient with the restriction "no scheduling", or who is archived or deceased. For a merged patient the other one is offered, at a recall too.

| To do | Rule | Read in |
|---|---|---|
| Make Appointment | If an unscheduled one exists, asks whether to use it; with several, one chooses. Then [Edit Appointment](appointment.md). Afterwards it is at the time clicked, or on the pinboard | `FormApptsOther:478–592`, `FormUnschedListPatient:22–76` |
| Make Recall | The appointment for the prophy or perio recall, with its procedures. The book goes to the due date, or to today when it has passed | `FormApptsOther:204–224`, `FormApptsOther.Reads:111–132` |
| Make Family Recall | For each member. Whoever is left out is counted by reason: restricted, recall off, scheduled already, archived or deceased | `FormApptsOther:313–404` |
| Make a note | A patient note in place of an appointment, at the patient's provider | `FormApptsOther:407–474` |
| Copy to Pinboard | The one selected; `AppointmentMove`, and the same restriction | `FormApptsOther:595–617` |
| Go To | The book at that day, in a view that has the operatory. Not for one without a date | `FormApptsOther:696–717` |
| Open one | Double click | `FormApptsOther:924–950` |
| Choose one for a task | The same list, for choosing only. One that has an open task already is left out, where the practice allows only one | `FormApptsOther:97–107`, `FormApptsOther:898–901` |

## Operations

`getPatientAppointments` has all of it in one answer. Saves: `saveAppointmentEdit`, `createRecallAppointment`, `createFamilyRecallAppointments`, `schedulePlannedAppointment`,
`moveAppointment`, `setPlannedAppointmentsDone`, `updatePatient` for the note. Pictures and names: `getReferenceData`.

## The page

```
┌ Anna Sample ▾ (family: Ben 12, due Mar 3 · Carl 9, scheduled)            [Schedule]  [Recall ▾]  [Note] ┐
├ Coming     Tue Jan 12  9:00   60 min   Dr. Example   Cleaning, exam                                 … │
├ Waiting    Planned #1  60 min  Crown, tooth 3          Unscheduled  30 min  Filling                  … │
├ Past ▸     14 appointments                                                                              │
└ Note of the appointment book: …                                                                         ┘
```

- Three groups instead of colors alone. **Schedule** on a waiting one opens [Find a time](appointment-search.md) with it; so an unscheduled one is seen before a new one is made, and the question falls away.
- Make Recall and Make Family Recall are one button with a menu. For a family, who is left out and why stands in the list before one confirms.
- Go To is the date, which is a link. Choosing for a task is the same list in a dialog.

**Used** all day on the phone: coming ones, make one, recall. Family recall weekly. Notes in place of an appointment hardly.

**Tablet:** the groups one below the other, the family as chips at the top. **Phone:** to read; numbers and dates are links.

**Missing:** nothing.

**Built**, in `web/src/modules/appointments/patient`, and differently here:

- The past stands with its newest first, and the page begins at the top; the old list was by time and began at its end.
- **Make Appt** asks about one that waits in a single question, with each of them as a button (procedures, day, provider, status and note) and **Make a new one** beside them. What lies on the pinboard isn't counted, as before. The same
  question comes before a new one at a free time of the book; the one chosen is then placed there.
- **Make Recall** and **Find a time** put the appointment on the pinboard and open the search beside the book, from the day on that the recall is due, or from today.
- A scheduled one, and a planned one that is scheduled already, are asked about before they go on the pinboard, in the old words.
- The note is saved with its own button. If a colleague has changed it meanwhile, theirs is shown and nothing is written over.

Choosing one for a task happens in the task itself (`web/src/modules/tasks/About.tsx`).

## Related

[schedule.md](schedule.md) · [recall.md](recall.md) · [worklist.md](worklist.md)
