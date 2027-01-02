# The appointment book (`schedule`)

**Address** `/appointments/book?date=…&view=…` · **size** L · **seen in** phase 1, **complete in** phase 2 · [parity.md](../parity.md#appointments)

Steps 1 to 3 of [the order of work](../plan.md): what the Windows app shows, checks, asks and saves; the operations; the page. Read from
its source on 2026-12-31. This page is the book itself with the pinboard, the waiting room, the blockouts and the figures of the day. The others
of this area have pages of their own: [one appointment](appointment.md), [find a time](appointment-search.md),
[confirmations](confirmations.md), [schedules](provider-hours.md).

`ControlAppt:956` means file and line; the files are listed [at the end](#where-the-rules-were-read).

## Contents

1. [What it shows](#what-it-shows)
2. [What staff do with the mouse](#what-staff-do-with-the-mouse)
3. [Blockouts](#blockouts)
4. [Rights](#rights)
5. [Operations](#operations)
6. [The page](#the-page)
7. [Used daily, and hardly](#used-daily-and-hardly)
8. [On a tablet and a phone](#on-a-tablet-and-a-phone)
9. [What is missing](#what-is-missing)
10. [Open questions](#open-questions)

## What it shows

**Alerts.** Whatever the view shows, a red **!** stands before the name of a patient with premedication, an urgent note or an allergy, and a **+** in an outline where only a problem is on file. The card on resting has the words first, the list of the day has them whole in its Note. Premedication and the urgent note stand in words for everybody who sees the book, as in the Windows app. The names of allergies and problems are for who may read them, as the health history has it (`ChartModule` or `MedicalInfoViewed`; `app/alertsShown.ts`, one rule for all these places and the patient's header): for them alone the book asks for the part `MedicalAlerts` of `getAppointmentPeriod`. Where the server has no names for somebody, a **+** says that an allergy or a problem is on file. Others see the mark and that other alerts aren't shown to them; where only an allergy or a problem is on file, "Medical alert" and that the alerts aren't shown. The panel reads them from `getChartHealthHistory` and has them as the patient's header does. What a view is set up to show stays as the practice set it up.

**What waits on a form** comes by count: "From a form, to be looked at: 1 allergy, 2 problems". With an allergy among them it is an alert, and "No known allergies" doesn't stand beside it.

**No known allergies** is what an entry says that stands for none: the practice's own (`AllergiesIndicateNone`), or one with such a name (`app/noAllergies.ts`, the same names as at a prescription). It stands in plain letters and is never a mark; an active allergy beside it wins. An empty list says nothing in the book, as nobody may have asked yet.

### The day or the week

| What | Rule | Read in |
|---|---|---|
| Date bar | Back and forward by day, week, month; 3, 4 and 6 months ahead; Today; a calendar; day or week | `ControlAppt:956–1016` |
| Week first | `ApptModuleDefaultToWeek` opens the week instead of the day | `ControlAppt:3020` |
| From week to day | A click on a day's head in the week opens that day | `ControlApptPanel:941` |
| Views | The practice's list for the clinic; the first twelve have `F1` to `F12`. "none" has no key, and can be taken out of the list (`EnterpriseNoneApptViewDefaultDisabled`) | `ControlAppt:3640–3661`, `ControlAppt:3299` |
| Which view opens | The last one this person chose in this clinic | `ControlAppt:4189–4234`, `ControlAppt:5170–5192` |
| First hour in sight | Each view has its start time; an option starts where the day's work starts | `ControlAppt:5087` |
| No clinic chosen, view "none" | Shows nothing, and says so | `ControlAppt:4313` |
| An operatory of a clinic that isn't open to this person | The column says "Not shown to you" and takes nothing | `ControlApptPanel.NotShown:16–57` |
| The server doesn't answer | The days stay empty with the reason; the copy of the schedule is offered | `ControlAppt.Reads:225`, [design.md](../design.md#83-the-schedule-while-the-server-is-away) |

### Behind the appointments

| What | Rule | Read in |
|---|---|---|
| Colors of the time | Open, closed, holiday; the practice's colors | `ControlApptPanel:2783–2882` |
| Hours on the operatory | With the option on, a light tint of each provider's color where they work | `ControlApptPanel.TimeBars:16` |
| Provider bars | At the left: free, booked once, booked twice (hatched), more (black) | `ControlApptPanel:3055` |
| Head of an operatory | Its name in the provider's color. Resting on it shows who works there and the operatory's production | `ControlApptPanel:939–1010`, `ControlApptPanel:5470` |
| Blockouts | Filled or as an outline (`SolidBlockouts`), with their type and note | `ControlApptPanel:2706` |
| Two at one time | Stand side by side | `ControlApptPanel:2064` |

### On an appointment

The view says which facts are shown, in which order and color, and in which corner ([setup](../parity.md#setup) of views).

- **Color:** the provider's; complete, patient note and late have their own; a color chosen for the appointment wins
  (`ControlApptPanel:3466–3515`).
- **Time bar at the left:** the provider's time, the second provider's time, typed text in the cells (`ControlApptPanel:3591–3652`).
- **Facts a view can show** (`ControlApptPanel:3770–4079`): the patient's name in several forms, age, guardians, phone numbers, address, ward,
  language, referral; procedures, with colors as an option; production, net production, what the patient is expected to pay; provider and
  hygienist; note, note of the appointment book, medical note, premedication; time asked to arrive; insurance, its color, "verify" mark,
  claims to send, family balance, credit type, discount plan; recall past due; lab case; ASAP; late; the circle of the confirmation status;
  the fields of the practice; the mark of a preauthorization (`ControlApptPanel.PreAuth:13`), which follows the provider's decision where one
  was made (`ControlApptPanel.Predet:22`); the mark of the payer's history, `$` or `?`, which leads to the treatment plan
  (`ControlApptPanel.PayerHistory:52–103`).
- **Narrow:** below 14 pixels of width no text is drawn (`ControlApptPanel:3519`).
- **Resting on it** shows a card, at once or after about 0.3 seconds (`ApptBubbleDelay`, `ControlApptPanel:4653`), with the fields the practice chose, and the patient's picture if it is among them. The card can be off for a view, or for
  "none" (`ControlApptPanel:4617–4648`, `ControlApptPanel:4772–5081`).

### Beside the book

Beside the week too, with the figures of its days; only the staff's hours stand beside a day alone. In the week, which is wide, a button with the number of those waiting folds it away.

| Part | Rule | Read in |
|---|---|---|
| Calendar | The day shown | `ControlAppt:956–1016` |
| Lab | "All Received" or "3 NOT RECEIVED", dark red; a click opens the cases | `ControlAppt:3550–3563`, `ControlAppt:2804` |
| Production | Sum of the day, and net where it differs. Only when the view shows production at all. Left out: broken, unscheduled, planned, patient notes, other clinics, other days. Counted by the view's providers (a hygiene appointment by its hygienist), or by its operatories (`ApptModuleProductionUsesOps`) | `ControlAppt:3567–3583`, `ControlApptPanel:1852–1926` |
| Goal | The goal of the same providers or operatories for the days shown; same condition | `ControlAppt:3586–3609` |
| Waiting room | Who has arrived and isn't seated, and for how long, counting each second. By the view's operatories (`WaitingRoomFilterByView`) or by clinic. After `WaitingRoomAlertTime` minutes in the alert color. The name in the view's form | `ControlAppt:3664–3755` |
| Waiting room in its own window | The same rows; it stays open beside everything, remembers its place, is read again each minute | `FormWaitingRoom:16–62`, `ControlAppt.WaitingRoom:23–58` |
| Employees, Providers | Who works today, from when to when, with the note of the day. A double click opens the day in Schedules; not in the week | `ControlAppt:3613–3636`, `ControlAppt:2023` |
| Reminders | The person's task reminders of the day; done, go to | `ControlAppt:2046–2171`, `ControlAppt:3318` |
| Confirmation status | List at the right; a click changes the status of the selected appointment | `ControlAppt:1369`, `ControlAppt:3859` |
| Pinboard | Appointments held to be placed, one upon the other | [below](#the-pinboard) |

### What changes while one looks

One read has all of it (`getAppointmentPeriod`), and its `x-changed-by` says after which events it is read again. An appointment held with the mouse
isn't moved under the hand ([ui.md](../ui.md#the-appointment-book)).

## What staff do with the mouse

### A free time

| Step | Rule | Read in |
|---|---|---|
| Right | `AppointmentCreate` | `ControlApptPanel:883` |
| Time | Rounded down to the view's step of 5, 10 or 15 minutes | `ControlApptPanel:895` |
| On a blockout that blocks | Refused: "Block appointment scheduling" | `ControlApptPanel:897` |
| Which patient | The one in the patient bar, at once; without one it is chosen first. [Known difference](../parity.md#known-differences): the name is the panel's title and stands in its button, with **Another patient** beside it | `ControlAppt:248–392` |
| Who can't | A patient with the restriction "no scheduling", a merged, archived or deceased one. For a merged one the other is offered | `ControlAppt.Reads:47–69`, `AppointmentL:395–408` |
| The patient has something outstanding | Patient Appointments opens instead, so that an unscheduled or planned one is used | `ControlAppt:323` |
| A new patient in an operatory for prospective patients | Asks whether the status becomes Prospective; and the other way round | `ControlAppt:288` |
| "Ask patient to arrive 10 minutes early" | From the patient's own setting | `ControlAppt:277`, `AppointmentL:377` |
| After the save | The appointment may be shortened to fit, put on the pinboard because its type doesn't belong on this blockout or its start would overlap, or stay although the start is taken; the reason is said | `AppointmentL.Routed:98–113` |

### Moving

Before the hand lets go:

| Rule | Read in |
|---|---|
| `AppointmentMove`; for a complete one `AppointmentCompleteEdit` too | `ControlApptPanel:1341` |
| A complete one stays on its day and never goes to the pinboard | `ControlApptPanel:1356`, `ControlApptPanel:1291` |
| Not past midnight; only onto an operatory that takes appointments | `ControlApptPanel:1361`, `ControlApptPanel:1331` |
| Rounded to the nearest step | `ControlApptPanel:1317` |
| "Move Appointment?" | `ControlApptPanel:1347` |

Then, in this order. Each one that is a question is asked by the API as `409 question` and answered in `Answers`:

| | What | When | Read in | In `moveAppointment` |
|---|---|---|---|---|
| 1 | Break it first | To another day, and the practice wants it so (`BrokenApptRequiredOnMove`) | `ControlAppt:4451` | `broken_required`, sent again with `Broken` |
| 2 | Time asked to arrive | The patient has a number of minutes of their own: set and said. Else one that was entered is moved along, after asking | `ControlAppt:4481–4495` | The page's part |
| 3 | Provider of the new place | The operatory has another one; asked if `ApptModuleProviderPrompt` | `ControlAppt:4502–4523` | The page's part |
| 4 | Length for the new provider | The procedures take another time with them; needs `AppointmentResize`, not when the time is locked | `ControlAppt:4542` | The page's part |
| 5 | Provider has left | Their last day lies before | `ControlAppt:4565` | `provider_term` |
| 6 | Double booking | The practice's rules for codes at the same time | `ControlAppt:4715` | `double_booking` |
| 7 | Place taken, or a blockout | Unless the practice allows overlaps (`ApptsAllowOverlap`) | `ControlAppt:4590–4597` | `slot_taken`, `blockout` |
| 8 | Too early for the insurance or the discount plan | `InsChecksFrequency`; "Do you want to continue?" | `ControlAppt:4606`, `ControlAppt:4624` | Question `frequency` |
| 9 | Specialty and clinic don't match | Asked, or refused, as the practice sets | `ControlAppt:4644` | `specialty`, `specialty_conflict` |
| 10 | Prospective patient | The status follows the operatory | `ControlAppt:4651–4663` | `prospective`, `not_prospective` |
| 11 | A broken one | Becomes scheduled | `ControlAppt:4675` | The same |
| 12 | "Reset Confirmation Status?" | It was confirmed and goes to another day that isn't today | `ControlAppt:4687` | `reset_confirmation` |
| 13 | Fees of the other provider | The procedures' fees differ | `ControlAppt.Routed:113` | `provider_fee` |

### Longer and shorter

Lower edge. `AppointmentResize` (`ControlApptPanel:1183`); at least one step, at most 390 minutes (`ControlApptPanel:1204–1208`); it stops at the
next appointment unless overlaps are allowed (`ControlApptPanel:1220–1240`), and at a blockout that blocks (`ControlApptPanel:1253–1261`).
Nothing is asked. `resizeAppointment` cuts by the same rules and answers with what was saved.

### The pinboard

| What | Rule | Read in |
|---|---|---|
| Put one there | Drag, or the menu. `AppointmentMove`; a planned one is copied, not moved. Not a complete one | `ControlApptPanel:1287–1291`, `AppointmentL:262–274`, `ApptPermissionRules:31–33` |
| It comes from elsewhere too | Patient Appointments, recall, the lists, Confirmations, Chart | `AppointmentL:280` |
| Several | One upon the other; a click brings one to the front and ends the selection in the book | `PinBoard:397` |
| Drop one in the book | The same questions as a move; a planned one needs `AppointmentCreate`, becomes a new appointment, and stays itself as the plan | `ControlAppt:1573–1972` |
| Some of a planned one's procedures are on another appointment already | Said; the new appointment opens | `ControlAppt.Routed:153` |
| Change the provider | Right-click | `PinBoard:300–360` |
| Clear | Takes it off. One that never had a date is deleted, a planned one isn't | `ControlAppt:1508–1565` |
| What was left there at the end | New ones that never had a date are deleted. Not here: the [list of the unscheduled](worklist.md) shows them | `PinBoard:42–92` |
| Search | Looks for a time for the one in front | [appointment-search.md](appointment-search.md) |

### The menu of an appointment

The same entries are under right-click, under `…` and, for the frequent ones, as buttons in the panel. Most belong to
[one appointment](appointment.md); here is what is the book's own.

| Entry | Rule | Read in |
|---|---|---|
| Copy to Pinboard | As above. Not on a mirrored copy of an appointment (second provider), as unscheduling and breaking aren't | `ControlAppt:4119`, `ControlAppt:675` |
| Call Home, Work, Wireless Phone | Only numbers that exist; through the practice's phone | `ControlAppt:580–681` |
| Send Text, Send Confirmation Text | `TextMessageSend`. The second has the practice's text and sets the status "texted", in the panel and with the rules of [the confirmation list](confirmations.md) | `ControlAppt:2383–2404` |
| Print Label, Print Card, Card for Entire Family, Routing Slip | Print | `ControlAppt:2947–2961` |
| Ortho Chart | Only if `ApptModuleShowOrthoChartItem`; it has the name of the first tab | `ControlAppt:599–600`, `ControlAppt:2362` |
| CareCredit | Offer or application, by the state in the patient's field that is chosen in CareCredit's setup; only where the program link is on, and not where staff may not apply for a patient (California, by the clinic's state, else the practice's) | `ControlAppt:580–681` |

### Buttons of the book

Print, Lists, Pat Appts, Make Appt, Make Recall with Make Family Recall, Unsched, Break, Complete, Delete, Wait Rm, and the programs the practice
added (`ControlAppt:3026–3051`). Those for one appointment are locked while none is selected (`ControlAppt:3849–3877`). Lists leads to recall, confirmations,
planned, unscheduled, ASAP, radiology, insurance verification (`ControlAppt:825–851`).

**Make Recall** searches for openings only with `AppointmentMakeRecallSearchesOpenings`; else the appointment goes to the pinboard and the book to the due
date. For a family, whoever is left out is named with the reason: restricted, recall off, scheduled already, archived
(`FormApptsOther:383–399`).

## Blockouts

| To do | Rule | Read in |
|---|---|---|
| Add | Starts at the time clicked, one hour, in that operatory | `ControlAppt:2516–2524` |
| Edit | A double click on its name band, or anywhere on one that blocks; the menu. Type, start, stop, operatories, note. At least one operatory, valid times | `ControlApptPanel.Blockouts:201–213`, `FormScheduleBlockEdit:135–173` |
| Types offered | Only those this person may use | `FormScheduleBlockEdit:46` |
| Operatories not listed | A blockout that is also in an operatory that isn't shown here stays in it | `FormScheduleBlockEdit:87–88`, `FormScheduleBlockEdit:167` |
| Move, longer, shorter | Drag it, or its lower edge. Rounded, never shorter than one step; not past midnight, not onto an operatory it covers, not into another clinic | `BlockoutMove:64–97` |
| Cut, copy, paste | Paste at the time clicked; not past midnight. A type marked "don't copy" can't be cut or copied | `ControlAppt:2693–2737`, `BlockoutPerms` |
| Also in operatories that the view doesn't show | Cut and Delete name these and ask. A paste doesn't take the place of such a one, and says where it is. One that is dragged over it asks, with the names | `BlockoutsOutsideView` |
| Delete Online Scheduling ASAP Blockout | In the menu where there is one. Nothing makes them any more. Needs `BlockoutDelete` | `ControlAppt:2430–2442` |
| Overlap | Refused; with `ReplaceExistingBlockout` and a type that blocks, asks to delete those in the way, which needs the right to delete each | `FormScheduleBlockEdit:181–193`, `ControlAppt.Blockouts:55–62` |
| It would newly cover appointments, or leave out some that belong in it | Asks, with how many and when | `BlockoutMove:149–184` |
| Clear for the day | One operatory, or one clinic, which the question names; all of them only in a practice without clinics. Says that it may take some that this view doesn't show, and how many stayed because of a missing right | `ControlAppt:2497`, `FormBlockoutCutCopyPaste:58–94` |
| Copy a day or a week | The week from Monday, with or without the weekend; paste once or repeat; **Replace Existing** is ticked at first, and deletes what is there without another question; not onto itself; weekends only when ticked. Only the operatories of this view | `FormBlockoutCutCopyPaste:132–230` |
| Who may do it | Copy and paste with the right to add, Clear Day with the right to delete; either opens the panel. Replace Existing needs both | `BlockoutPerms:163–175` |
| Edit Blockout Types | Leads to the setup; `DefEdit` | `ControlAppt:412–514` |

**Built:** the old menu at a right click on any time without an appointment, in the old order; each entry says why it can't be used. A click on a blockout opens it beside the book. Under **…**,
**Blockouts** has the same without the mouse, with every blockout of the day. What was copied stays as long as the window is open. Dragging one, or its
lower edge, moves it or makes it longer; **Undo** takes it back where the API had nothing to ask.

## Rights

A missing right locks the button, and the button says which right it is; the API checks again at every save.

| Right | For |
|---|---|
| `AppointmentsModule` | The page |
| `AppointmentCreate` | New, Make Recall, a planned one dropped from the pinboard |
| `AppointmentMove` | Moving, pinboard, unscheduling |
| `AppointmentResize` | Length |
| `AppointmentEdit`, `AppointmentCompleteEdit` | Breaking, completing; anything on a complete one |
| `AppointmentDelete`, `AppointmentCompleteDelete` | Deleting |
| `ApptConfirmStatusEdit` | The confirmation status; without it the list is locked and nothing is said (`ControlAppt:3859`) |
| `BlockoutAdd`, `Blockouts`, `BlockoutDelete` | Add, copy and paste; edit; delete, cut and clear |
| `BlockoutsFlagged` | In place of these three for types that are marked. A change between both kinds needs both (`FormScheduleBlockEdit:155–159`) |
| `Schedules` | Opening the day's hours from the side |
| `TextMessageSend`, `DefEdit` | Texts; blockout types |

## Operations

All of them exist in version 1.0 of the API. Each save sends `If-Match` where the operation takes it, and `Idempotency-Key`.

| For | Operation |
|---|---|
| The days, one read for the page | `getAppointmentPeriod` with the parts `Appointments`, `Schedules`, `Employees`, `Providers` (day only), `LabCases`, `WaitingRoom`, `ProductionGoal`, `VerifyInsurance`, `PatientPictures`; `ApptViewNum`, `ClinicNum`, and `PinnedAptNums` for the pinboard |
| Names, colors, settings | `getReferenceData`, `getAuthMe`, `getCapabilities` |
| The view of this person | `listUserodApptViews`, `setUserApptView` |
| The waiting room in its own window | `getWaitingRoom` |
| Payer's history marks | `listWorkflowFrequencyChecks` (at most 31 days) |
| Move, place from the pinboard | `moveAppointment`, `schedulePlannedAppointment` |
| Length, provider on the pinboard | `resizeAppointment`, `changeAppointmentProvider` |
| Pinboard: clear, delete new ones | `deleteAppointments` with `Source` `Pinboard` or `PinboardClear`, `cancelNewAppointment` |
| Status, arrived, seated, dismissed | `confirmAppointment`, `arriveAppointment`, `seatAppointment`, `dismissAppointment` |
| Recall | `createRecallAppointment`, `createFamilyRecallAppointments` |
| Blockouts | `createBlockout`, `updateBlockout`, `moveBlockout`, `deleteBlockout`, `logBlockoutCopied`, `getScheduleBlock`, `clearBlockouts`, `copyBlockouts` |
| Notes in the patient bar of the book | In `getAppointmentPeriod`: `ApptModNote`, `FamFinUrgNote` |

The production of the day and of an operatory is added up in the page from `Production` and `NetProduction` of the appointments, by the rule
[above](#beside-the-book). It is one function with tests.

## The page

Built: the day, the week and the list, moving, the appointment's menu, the pinboard, the card at the mouse, Find a time ([ui.md](../ui.md#the-appointment-book)).

```
┌ Date bar: ‹ M ‹ W ‹ D  Today  D › W › M ›  +3 +4 +6   Day|Week   View ▾   Lists ▾  Make ▾  Blockouts ▾  Find a time  Print ┐
├──────────────────────────────────────────────────────────────┬──────────────────┬───────────────────────────────────────┤
│ Hours │ bars │ Op 1      │ Op 2      │ Op 3      │ …         │ Side column      │ Panel, when something is selected      │
│       │      │ boxes, blockouts, the line of now             │ Calendar         │ One appointment (appointment.md), or   │
│       │      │                                               │ Pinboard         │ Find a time, or one blockout           │
│       │      │                                               │ Waiting room     │                                        │
│       │      │                                               │ Day: production, │                                        │
│       │      │                                               │ goal, lab, staff │                                        │
└───────┴──────┴───────────────────────────────────────────────┴──────────────────┴───────────────────────────────────────┘
```

| Old | New |
|---|---|
| List of confirmation statuses at the right | In the panel, first line; and the menu |
| Toolbar Unsched, Break, Complete, Delete | Panel; the menu |
| Toolbar Pat Appts | The patient's name in the panel leads there; the menu |
| The practice's program links, Rapid Call | The menu **…** of the book. A web address opens from there; a program only from the Windows app, and the entry says so |
| Make Appt, Make Recall, Make Family Recall | **Make** |
| Lists | **Lists**, which leads to the pages of this module |
| The blockout menu | **Blockouts** for the day and week; right-click for one. One blockout opens in the panel |
| Tabs Waiting, Employees, Providers, Reminders | Side column; each can be folded. Reminders stand there as the tasks of the day and open in Tasks |
| Wait Rm | The arrow at the waiting room opens it in its own window |
| Pinboard, Clear, Search | Side column; **Find a time** takes the one in front |
| Head of an operatory: information on resting | The same, and with a click |
| The notes at the head of the book | In the patient bar |

**How it behaves**, beyond [ui.md](../ui.md#the-appointment-book):

- One question at a time, as a small dialog over the book, with the box still at its new place in outline. No puts it back.
- The parts 2, 3 and 4 of a move (time to arrive, provider, length) are asked in **one** dialog, each only if it applies. Provider and length have both answers side by side: "Change to ...", "Keep ...".
- **By mouse**: after 7 pixels an outline goes along, the appointment stays where it is until the API has said yes; at an edge the book scrolls. Escape lets go. A
  finger scrolls and drags nothing. **By key**: `M`, or `+` and `-`; then the arrow keys, Enter, or Escape. Meanwhile no other key does anything.
- Somebody else moved or changed it while it was held: nothing is sent, and the page says so.
- **Undo of a move** sends the old time, operatory, and what else this move changed (providers, length, time to arrive), and answers the questions so that nothing
  more changes. There is none if the status changed with it, or if fees or the patient's status were changed at a question. One thing it can't bring back: a move
  gives all attached procedures that aren't complete the appointment's provider, also one that had another before.
- A move, a length, a status and a provider can be taken back for ten seconds: the page sends the old values with the new version. A move that broke the appointment, or completed or deleted
  something, can't; there is no **Undo** then.
- The list beside the drawing ([design.md](../design.md#12-drawn-screens-schedule-tooth-chart-perio)): the day as a table by time and operatory, with the same menu.
- **One click on a status**, in the panel or by right click: `confirmAppointment` with `Source` `Schedule`, as the list of the Windows app does. The API stamps the
  time that the practice has tied to the status. **Undo** sends `confirmAppointment` with the old status, or `saveAppointmentEdit` with the old status and times where
  a time was stamped, which needs `AppointmentEdit`, and a procedure where the practice wants one on each appointment (`ApptsRequireProc`). The version for it is in the day that comes
  with the save (`Openpms-Screen`), as the answer of the save itself has none; without it there is no Undo. It does nothing if the appointment was changed since.
  Otherwise `saveAppointmentEdit` belongs to the panel Edit Appointment.
- **A view that is gone is never asked for**, and the view "none" is named to the API as 0: without an operatory the answer has no appointments, and a full day would
  look empty.
- What was refused goes back with the reason, in the words of the API.

## Used daily, and hardly

Judged from the source and from how the steps hang together; nobody was watched or counted. The [owner's test](../plan.md#the-test-with-the-owner) checks it.

| | |
|---|---|
| **All day** | Today, day back and forward, views, the card on resting, status, waiting room, moving, new appointment, the panel, live changes |
| **Daily** | Pinboard, length, Lists, find a time, break and unschedule, calendar, week, routing slips, blockouts by one or two people |
| **Weekly** | Production and goal, lab, make recall, family recall, copying blockouts, month steps |
| **Hardly** | Clearing blockouts of a clinic, Edit Blockout Types, labels, Ortho Chart from the menu, changing the provider on the pinboard, CareCredit |

Nothing is left out. What is hardly used is one step further away, never in the first row.

## On a tablet and a phone

**Tablet:** as [ui.md](../ui.md#on-a-tablet) says, and:

- Long press picks up; while holding, the book scrolls at its edges. Resizing has a handle of 44 pixels on the selected appointment only.
- Long press on a free time offers New, Paste Blockout, Add Blockout. A tap on a free time selects it and shows **New here**, so that scrolling makes no appointments.
- The side column is a sheet from the right with the pinboard and the waiting room. The number waiting stands on its button.
- The card on resting isn't needed: a tap opens the panel, which has the alerts by name. Held upright it comes from below and leaves the bar at the foot in view.
- As many operatories as fit at a readable width, the rest by swiping; the hours stay in place.

**Phone:** moving, blockouts and the week don't fit. Useful there is a list of the day for one provider or one operatory: time, name, procedures, status, medical note, arrived since;
with arrived, seated, dismissed and call. It is the list beside the drawing, so it costs little ([question 1](#open-questions)).

## What is missing

Nothing for the book itself. Two small additions for finding a time stand in [appointment-search.md](appointment-search.md#what-is-missing).

## Open questions

Three for the book; numbers 4 and 5 stand in [appointment-search.md](appointment-search.md#open-question) and
[confirmations.md](confirmations.md#open-question).

| | Question | Proposed |
|---|---|---|
| 1 | Should the web app also serve a **phone**, with the list of the day for one provider? So far a phone is only a camera | Yes, in phase 2, to read and to set arrived, seated and dismissed; no moving |
| 2 | "**Move Appointment?**" is asked at every drag in the Windows app. In the web app a move can be taken back for ten seconds. Is the question still wanted? | No question, but **Undo**. The questions that change something else stay |
| 3 | The **pinboard** belongs to one computer and is empty the next day. In a browser it could follow the person to another computer | Kept for the person's sign-in, in all windows of the same browser; empty after signing out, when new ones that never had a date are deleted as today |

## Where the rules were read

The Windows app's source (repository OpenPMS-Dental) as of 2026-12-31; line numbers move with later changes, names seldom. A name with a dot, such as `ControlAppt.Reads`, is a part of the same
class in a file of that name.

| Name | File |
|---|---|
| `ControlAppt…` | `OpenPmsDental/Main Modules/ControlAppt….cs` |
| `ControlApptPanel…`, `PinBoard`, `ControlApptProvSlider` | `OpenPmsDental/UI/Appt/….cs` |
| `FormApptEdit…`, `FormApptsOther`, `FormApptBreak`, `FormApptSearchAdvanced`, `FormConfirmList`, `FormWaitingRoom`, `FormSchedule`, `FormScheduleDayEdit`, `FormScheduleEdit`, `FormScheduleBlockEdit`, `FormBlockoutCutCopyPaste` | `OpenPmsDental/Forms/….cs` |
| `AppointmentL…` | `OpenPmsDental/Logic/AppointmentL….cs` |
| `BlockoutMove`, `BlockoutPerms` | `OpenPmsDentalBusiness/Data Interface/….cs` |
| `ApptPermissionRules` | `OpenPmsDentalBusiness/Misc/ApptModule/ApptPermissionRules.cs` |
| `ApptSearch` | `OpenPmsDentalBusiness/Db Multi Table/ApptSearch.cs` |

## Related

[ui.md](../ui.md#the-appointment-book) · [plan.md](../plan.md) · [parity.md](../parity.md)
