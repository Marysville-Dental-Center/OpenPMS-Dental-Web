# One appointment (`appointment`)

**Address** `/appointments/{AptNum}`, as a panel beside [the book](schedule.md) or as a page · **size** L · **seen in** phase 1, **complete
in** phase 2 · [parity.md](../parity.md#appointments)

Steps 1 to 3 of [the order of work](../plan.md): Edit Appointment of the Windows app and what is done to one appointment from the book, the
menu and the lists. `FormApptEdit:163` means file and line; the files are listed [with the book](schedule.md#where-the-rules-were-read).

## Contents

1. [What it shows](#what-it-shows)
2. [What the fields do](#what-the-fields-do)
3. [What Save checks and asks](#what-save-checks-and-asks)
4. [Break, unschedule, complete, delete](#break-unschedule-complete-delete)
5. [Rights](#rights)
6. [Operations](#operations)
7. [The page](#the-page)
8. [Used daily, and hardly](#used-daily-and-hardly)
9. [On a tablet and a phone](#on-a-tablet-and-a-phone)
10. [What is missing](#what-is-missing)

## What it shows

Three kinds share the window, and each leaves something out:

| Kind | What differs | Read in |
|---|---|---|
| Appointment | All of it | `FormApptEdit:293–297` |
| Planned | No status, no Delete here; says when the appointment made from it is complete | `FormApptEdit:253–261` |
| Patient note, open or completed | The note only: no procedures, no quick add | `FormApptEdit:264–290` |

| Part | Fields |
|---|---|
| Head | Patient, day and time. Status, Confirmed, Unscheduled Status, ASAP (red when ticked, `FormApptEdit:497`) |
| Who | Provider, Hygienist, Is Hygiene, Assistant, Clinic, each list by the clinic (`FormApptEdit:533`) |
| What | Appointment Type, Color, Mirror (shown to the second provider too), New Patient |
| How long | The time bar: length, provider's time, second provider's time, text in the cells, Time Locked (`ControlApptProvSlider:14–240`) |
| Times | Asked to arrive, Arrived, Seated, Dismissed, each with Now |
| Procedures | Those planned for the patient, those on this appointment, and completed ones of its day that are on none. The practice chooses the columns, others for a planned one (`FormApptEdit:2000–2014`). "(planned appt)", "(other appt)" where one is elsewhere (`FormApptEdit:2066–2076`) |
| Quick add | The practice's list of codes; Add for any code |
| Note | The appointment's note |
| Patient | Phone numbers, balances, credit, **estimated patient portion** and fee of the procedures ticked (`FormApptEdit:1711–1728`) |
| Insurance | The two plans of the appointment; the payer's history with Read again (`FormApptEdit.PayerHistory:110–177`) |
| Lab | The cases of the appointment (`FormApptEdit:733`) |
| Communication | Commlog and e-mails; automated ones on request, remembered for the person (`FormApptEdit:511–517`) |
| Fields | The practice's own appointment fields |
| Only where used | Requirements (dental schools), syndromic observations (EHR), what goes to another records system |

## What the fields do

| Field | Rule | Read in |
|---|---|---|
| Type, new appointment | Asked for first with `AppointmentTypeShowPrompt` | `FormApptEdit:163–170` |
| Type | Its procedures are attached, and added where the patient lacks them; others are detached, after a warning with `AppointmentTypeShowWarning`. Its color is taken. Its length is taken and locked; without one the length follows from the procedures | `FormApptEdit:1622–1707` |
| Procedures | A click attaches or detaches; the length, the fee and the patient's portion follow. A double click opens one | `FormApptEdit:1194–1215` |
| Length | From the procedures and the provider, unless the time is locked or `AppointmentResize` is missing | `FormApptEdit:1732–1742` |
| Time bar | Moving it locks the time | `ControlApptProvSlider:18` |
| Delete a procedure | For good, after a question; skips and counts those that are completed without the right, in an orthodontic case, or the last one of a preauthorization. Warns when a planned appointment would be left empty | `FormApptEdit:847–1007` |
| Confirmed | The statuses for arrived, seated and dismissed fill in the time, if it is empty | `FormApptEdit:538–555` |
| Status: Unscheduled | Asks for missed or cancelled first, where the practice wants it | `FormApptEdit:572–583` |
| Status: Broken | Opens the choice [below](#break-unschedule-complete-delete) | `FormApptEdit:586–613` |
| An unscheduled one | Its status stands still until it has a place | `FormApptEdit:309` |
| Insurance plans | Follow the patient's current ones, unless the appointment is complete, broken or a note. Where they were different, it is said at Save | `FormApptEdit:360–375`, `FormApptEdit:2635` |
| To Task List | Opens the open task of the appointment, or the list of them, or starts one (`TasksForApptAllowMultiple`) | `FormApptEdit:1519–1564` |
| Pinboard | Saves, then puts it there. Not for archived or deceased patients | `FormApptEdit:1568–1582` |
| Just opened | Locked for the moment of `FormClickDelay`, so that a double click changes nothing | `FormApptEdit:176` |
| Without the right | Everything that changes is locked; reading, text, commlog and audit trail stay | `FormApptEdit:203–225` |
| Changed by somebody else meanwhile | Procedures are brought together and what changed is said; nothing is saved by that | `FormApptEdit.Reads:461–531` |

## What Save checks and asks

In this order (`FormApptEdit:2527–2766`, `FormApptEdit:2981–3081`). The API checks each again.

| | Check | Answer |
|---|---|---|
| 1 | A provider is chosen | Refused |
| 2 | It starts and ends on one day | Refused |
| 3 | The procedures its type needs are attached | Refused, or asked, as the type says |
| 4 | At least one procedure (`ApptsRequireProc`) | Refused |
| 5 | A procedure ticked is on another appointment | Asked; a completed one: refused. Another appointment that is left empty is deleted, after asking |
| 6 | To the unscheduled list: `AppointmentMove`, restriction, a recall the practice keeps off that list | Refused; the recall: delete instead? |
| 7 | The plans differ from the patient's current ones | Asked |
| 8 | Times of arriving, seating, leaving can be read | Refused |
| 9 | To complete: not in the future, no hidden codes, not without procedures, right to complete procedures of that date, provider still there | Refused, by the settings `ApptAllowFutureComplete`, `ApptAllowEmptyComplete`, `FutureTransDatesAllowed` |
| 10 | It would reach into the next appointment or a blockout | Shortened, and said |
| 11 | Procedures too early for the insurance or the discount plan | Asked |
| 12 | The fees of the new provider differ | Asked |

**Closing without saving** a new one deletes it again; procedures added meanwhile stay in the chart as planned (`cancelNewAppointment`,
`cancelUnsavedAppointment`). **No answer from the server:** what was typed stays, and the page looks up whether it was saved before anything
is sent again ([design.md](../design.md#7-two-people-one-record)).

## Break, unschedule, complete, delete

**Break.** `AppointmentEdit`, or `AppointmentCompleteEdit` for a complete one; never a patient note (`ControlAppt:1022–1095`).

| Step | Rule | Read in |
|---|---|---|
| Why | Missed or cancelled, as far as the practice charts them (`BrokenApptProcedure`: none, one, both). With none it isn't asked | `FormApptBreak:28–40` |
| Then | Leave in the book, to the unscheduled list, or to the pinboard. A recall that the practice keeps off the list (`UnscheduledListNoRecalls`): delete instead | `FormApptBreak:45–73`, `ControlAppt:2218–2260` |
| Charge | The procedure for missed or cancelled, with its fee, in a window before the save. In the web app it stands in the same window; an amount that nobody touches is the API's to work out. What was prepaid for the visit pays it, if the practice says so for missed ones | `AppointmentL.Routed:161–356`, `AppointmentL:195–254` |
| Afterwards | An adjustment (`BrokenApptAdjustment`), a commlog (`BrokenApptCommLog`), the practice's automation | `AppointmentL:150–191` |

**Unscheduled List** (`ControlAppt:1329–1365`, `ApptPermissionRules:16–23`): `AppointmentMove`, and `AppointmentCompleteEdit` for a complete one; asked; not a
patient note, not a patient with the restriction.

**Complete** (`ControlAppt:1098–1184`): the checks of row 9 above; then the procedures are completed by the API, with notes, claims' estimates, recalls.

**Delete** (`ControlAppt:1205`, `ControlAppt.Routed:212`): `AppointmentDelete` or `AppointmentCompleteDelete`; asked; offers to keep the note as a commlog
(`FormApptEdit:2417`); the practice may want it broken first. Procedures and lab cases are detached and stay.

**ASAP** (`ControlAppt:4055`): set from the menu with `AppointmentEdit`; taken off in the appointment or in the ASAP list. In the web app the one button does both.

## Rights

| Right | For |
|---|---|
| `AppointmentCreate` | A new one |
| `AppointmentEdit`, `AppointmentCompleteEdit` | Save, break, complete; the second for a complete one |
| `AppointmentMove`, `AppointmentResize` | Unscheduled list and pinboard; length |
| `AppointmentDelete`, `AppointmentCompleteDelete` | Delete |
| `ApptConfirmStatusEdit` | Confirmed |
| `ProcComplCreate`, `ProcDelete` | Completing; deleting procedures |
| `InsuranceVerification` | Read the payer's history again |
| `TextMessageSend`, `ViewAppointmentAuditTrail` | Text; audit trail |

## Operations

| For | Operation |
|---|---|
| Everything shown, one read | `getAppointmentEdit`; for a new one `getNewAppointmentEdit` |
| Save with all that goes with it | `saveAppointmentEdit` (`IsDraft` for a new one that must be stored before it is done) |
| One thing at once from the panel | `confirmAppointment`, `arriveAppointment`, `seatAppointment`, `dismissAppointment`, `setAppointmentsPriority`, `setAppointmentField` |
| Break, unschedule, complete, delete | `breakAppointment`, `unscheduleAppointment`, `completeAppointment`, `deleteAppointments` |
| Given up | `cancelNewAppointment`, `cancelUnsavedAppointment` |
| Procedures | `createProcedures`, `deleteProcedures` |
| Lab, requirements | `attachLabCases`, `saveAppointmentRequirements` |
| Payer's history | `listWorkflowFrequencyChecks`, `readWorkflowFrequencyCheck` |
| Communication | `createCommlogs`, `sendCommText`, `checkCommTextRecipient`, `sendEmailMessage` |
| Tasks, audit trail | `listTasks` (by `ObjectType` and `KeyNum`), `createTask`, `getRecordAuditTrail` |

## The page

As a panel, narrow; as a page, the same sections in two columns.

```
┌ Anna Sample · 34 · Tue Jan 12, 9:00–10:00 · Op 2                    … ✕ ┐
│ [Confirmed ▾]   Arrived   Seated   Dismissed              ASAP          │
│ ! Premedication   ! Medical history older than a year   ! Form missing  │
├ Money       Balance 86.00 · expected from the patient today 42.00       │
│ Insurance   Example Dental · checked Jan 8 · $ one limit reached        │
├ Procedures  ☑ Cleaning   ☑ Exam   ☐ Crown, tooth 3   + Add              │
├ Note        …                                                           │
├ More ▸      Provider, type, length, color, lab, fields, communication   │
├ Save    Complete    Break ▾    Pinboard                                 ┤
```

| Old | New |
|---|---|
| List of confirmation statuses at the right of the book | First line of the panel; saved at once, with Undo |
| Time Arrived, Seated, Dismissed with Now | The three buttons; the times stand on them and can be corrected under **More** |
| Patient grid | **Money** and the patient bar |
| Ins Plan 1 and 2, payer's history | **Insurance** |
| Quick add, Add, Delete, Attach All | **+ Add** opens a field for code or words, with the practice's list below; Attach All stands there; Delete in the menu of a row |
| Time bar | Under **More** as a bar; the length also as a number, and in the book by dragging |
| Break, then Missed or Cancelled, then where to | **Break** opens one dialog with both choices and the fee. The eight entries of the old menu stay in the right-click menu |
| Audit Trail, To Task List, labels, cards | `…` |

**Saving.** In the panel the status is saved at once. On the page everything waits for **Save**, as in the old window, and the head says that something is open. Questions come one at a
time from the API; answers already given are sent again with them.

**Built** so, and differently here:

- The panel beside the book is for looking and for the status; **Open** leads to the page, where all of it is changed, **Chart** to the patient's Chart, and the name to where a patient opens. A new appointment opens at a right click or a double click on a free
  time, with all its fields beside the book; without a time it goes on the pinboard, and **Save and Find a Time** looks for one at once. Nothing is stored before either of them.
  Who opens it from another page can give it a note and a provider to begin with (`Note`, `ProvNum`), and hears when it was saved (`onMade`).
- **For whom** a new one is, is the title of its panel: the name, large, with the year of birth, or the age for somebody who may not see birth dates. At a time of the book the button says "Book for" and the name, a long one cut off at its end, and
  **Another patient** asks for somebody else for the same time. What was typed is asked about first, and the one that was begun is noted as given up, as with Cancel.
- The panel of a broken appointment says **Broken** and doesn't offer **Mark as arrived**; its statuses stay. A complete one says **Complete**.
- **Complete**, **Break** and the other acts are done with the stored appointment, so they wait until what was typed is saved. The page's own status only leads back: from complete or broken to
  scheduled.
- With `AppointmentTypeShowPrompt` the keyboard begins at the type, in place of a window before the window.
- Procedures are added where the server lists `NewProcedureDefaults`; before that the line says so.

**Scheduling** of a planned appointment (`UserControlSchedulingRelease`) is a card with how it stands, and a panel with a save of its own, which the chart's **Scheduling...** opens too: not
released, the patient books online from options or at any time, or staff schedule it with what they are to keep to. What is left empty isn't sent, so the provider's own defaults count. From the
patient to staff is one save; the other way the release is withdrawn and a new one made. Soon and ASAP are the appointment's ASAP: where the one is changed, the other follows.
Operations: `listSchedulingReleases`, `getSchedulingRelease`, `createSchedulingRelease`, `updateSchedulingRelease`, `withdrawSchedulingRelease`, `previewSchedulingReleaseSlots`.

**Record Visit** stands under **...** of an appointment of today, where its type is recorded; what was changed is saved first, as the recording goes by the stored appointment.

**Not yet:** Visit Summary, and picking a lab case that is there.

## Used daily, and hardly

Judged from the source, not counted ([schedule.md](schedule.md#used-daily-and-hardly)).

| | |
|---|---|
| **All day** | Status, arrived, seated, dismissed, looking at money and insurance, procedures, note |
| **Daily** | New appointment, provider, type, length, break, unschedule, complete, text, lab |
| **Weekly** | ASAP, tasks, fields, delete, audit trail, payer's history again, color |
| **Hardly** | Mirror, second provider's time, text in the time bar, unscheduled status, requirements, syndromic observations |

## On a tablet and a phone

**Tablet:** the panel comes from below and stops at half height with the first two sections; pulled up it has all. The three times are buttons of 44 pixels in the first line:
this is what is used chairside. Boxes to tick for procedures. The time bar is replaced by minus and plus with the length in minutes, and a row of cells that are tapped.

**Phone:** the first line, money, procedures, note, to read; the status to set. The rest says that it needs a wider screen, and has the link to send to oneself
([question 1](schedule.md#open-questions)).

## What is missing

Forms still missing (G4 in [parity.md](../parity.md#operations-that-are-missing)). Nothing else: until then the panel asks for them in a second request.

## Related

[schedule.md](schedule.md) · [appointment-search.md](appointment-search.md) · [ui.md](../ui.md#five-everyday-tasks)
