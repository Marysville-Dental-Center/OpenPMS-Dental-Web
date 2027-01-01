# Unscheduled, planned, ASAP (`worklist`)

**Address** `/appointments/worklist?list=…` · **size** M · **phase** 2 · [parity.md](../parity.md#appointments)

Three windows of the Windows app with the same rows, filters and orders, and the small window that chooses between the lists. Files as
[with the book](schedule.md#where-the-rules-were-read).

## What they show

| | Unscheduled | Planned | ASAP |
|---|---|---|---|
| What is in it | On the unscheduled list; broken ones too when ticked | Planned and not scheduled yet | Marked ASAP: scheduled, planned, unscheduled, broken; and recalls marked ASAP |
| Days | From and to, by `UnschedDaysPast`, `UnschedDaysFuture` | By `PlannedApptDaysPast`, `PlannedApptDaysFuture`; All Dates | Recalls by `RecallDaysPast`, `RecallDaysFuture` |
| Filters | Provider, site, clinic, codes from and to | The same; "Released", those with an open scheduling release | The same; status, hygiene or not; for recalls the number of reminders and families |
| Clinic | Begins with the one that one works in; at the headquarters with what has none. With `EnterpriseApptList` there is no "All": one clinic after the other | The same | The same |
| Order | By status, name or date | The same | A click on a column |
| Columns | Patient, date, status, unscheduled status, provider, procedures, note | Patient, date, status, provider, procedures, note, or the release in its place | Patient, date, both statuses, provider, procedures, **length**, note |
| Read in | `FormUnsched:40–107`, `FormUnsched:318–330` | `FormTrackNext:39–140`, `FormTrackNext.SchedulingReleases:24–77` | `FormASAP:40–101`, `FormASAP:183–197` |

## What staff do

| To do | Rule | Read in |
|---|---|---|
| Open | Double click: [the appointment](appointment.md), with the way to the pinboard; the list keeps its place | `FormTrackNext:282–305` |
| Pinboard | One or several. Patients with the restriction "no scheduling", archived and deceased ones are left out and counted. A planned one whose visit is on the schedule already: asks; with completed procedures: refused | `FormUnsched:158–181`, `FormASAP:333–380` |
| Select Patient, See Chart | Of several, the last one | `FormUnsched:140–155` |
| Call | Each of the patient's numbers, through the practice's phone; of several rows, the last one | `FormUnsched:34`, `FormTrackNext:33`, `FormASAP:34` |
| Delete (unscheduled) | `AppointmentEdit`; asked when several. With notes: keep them as commlogs? | `FormUnsched:184–240` |
| Take off the ASAP list | `AppointmentEdit`; asked. Of a planned one, its scheduling release is lowered to routine too | `FormASAP:299–330`, `FormASAP:264–295` |
| Make the recalls' appointments | `AppointmentCreate`; one or several, on the pinboard. Where one can't be made, it is named and the others wait | `FormASAP:569–632` |
| Setup of the days | The default range | `FormUnsched:85`, `FormTrackNext:102` |
| Print | The list as shown | `FormUnsched:388`, `FormTrackNext:321`, `FormASAP:714` |
| Lists | Recall, confirm, planned, unscheduled, ASAP, radiology orders, insurance verification | `FrmApptLists.xaml:31–61` |

## Operations

`listAppointmentWorklist` for all three, with `List`, `IncludeBroken`, `AptStatuses`, `HasOpenRelease`, `Order`; `listRecallList` with `Priority` for the recalls. Saves: `deleteAppointments`
with `Source` `UnscheduledList`, `setAppointmentsPriority` with `Source` `AsapList`, `updateSchedulingRelease`, `updateRecall` for a recall's priority, `createRecallAppointment`.

## The page

```
┌ Waiting for a time   [Unscheduled 31 | Planned 54 | ASAP 6 | Recalls ASAP 2]                            ┐
│ Any date ▾   Provider ▾   Procedure ▾   ☑ Broken too            Find a time   Pinboard   …   Print      │
├ ☐ │ Patient │ Was on │ Why │ Provider │ Procedures │ Length │ Note                                     ┤
```

- **Find a time** on a row is new: it opens the book with the openings that fit ([appointment-search.md](appointment-search.md)). The pinboard stays for those who like it.
- **The other way round:** in the book, a free time that somebody left can ask "who could come?", which is the ASAP list with a length that fits. Length is a column in all three.
- The list of lists falls away: the menu **Lists** of the book leads to each page.
- What goes to the pinboard follows one rule in all lists, the one above.
- **New ones without a time.** In the Windows app a new appointment that is still on the pinboard when the program closes is deleted. Here it stays, and as it never had a time it is in no days. So the list of the
  unscheduled says how many there are, and shows them.
- The days that a list begins with are set in Preferences, Appointment, where **Setup** under `…` leads; the days chosen are in the address.

**Used** daily: unscheduled, ASAP when somebody cancels. Weekly: planned. Hardly: codes from and to, sites, delete.

**Tablet:** patient, why, length, note. **Phone:** for calling, as cards.

**Built** so, and differently here: the rows have no phone number, nor whether a broken one was missed or canceled, so the columns say less than the picture. **Call** in the menu of a row looks the numbers up, and asks which one if
there are several. The filters stand
in a panel and count with OK. "Who could come?" in the book, at a free time, opens this page with `fits=` and the day, `on=`, in the address: both stay when one goes to another list, and **Send to Pinboard** opens the book at that day. The menu of a broken
appointment has it too, with the length of that one. **Print** puts the list on paper as it stands there, with the
title of its old window. The recalls marked ASAP are its fourth part, with the list of [Recall](recall.md).

**Missing:** a filter by length in `listAppointmentWorklist`, for "who could come?". Until then the page leaves out the longer ones of the pages it has read, and says so.

## Related

[schedule.md](schedule.md) · [recall.md](recall.md)
