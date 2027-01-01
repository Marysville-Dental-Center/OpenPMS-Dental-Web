# Recall list (`recall`)

**Address** `/appointments/recall?list=…` · **size** L · **phase** 2 · [parity.md](../parity.md#appointments)

One window with three lists: whose recall is due, who was reminded, and, where the practice uses it, whom to win back. Files as
[with the book](schedule.md#where-the-rules-were-read).

## What it shows

| List | What is in it | Read in |
|---|---|---|
| **Recalls** | Due between two dates, by the settings `RecallDaysPast` and `RecallDaysFuture`. Filters: recall types, provider, clinic (it begins with the one that one works in, as in [the lists of who waits](worklist.md#what-they-show)), site, number of reminders, reminded ones too, conflicting types, families together, order. The practice chooses the columns: due date, patient, age, type, interval, reminders, last reminder, how to reach, status, note, billing type, carrier | `FormRecallList:83–205`, `FormRecallList:295–365` |
| **Reminders** | Who was reminded in the last month, how, and the recall's status now | `FormRecallList:150–151`, `FormRecallList:1569–1575` |
| **Reactivations** | Patients not seen since a number of days (`ReactivationDaysPast`), only with `ShowFeatureReactivations`. Filters as above, and billing type, inactive ones, those who don't want to be contacted | `FormRecallList:77`, `FormRecallList:137–145`, `FormRecallList:1636–1651` |

With one row selected, the same family turns red (`FormRecallList:393–418`). What leaves a recall out of the list (switched off, until a date, until a balance, a visit to come) is the API's rule in
`listRecallList`.

## What staff do

| To do | Rule | Read in |
|---|---|---|
| Schedule patient | `AppointmentCreate`, one row. On the pinboard; the book goes to the due date, or to today when it has passed | `FormRecallList:1867–1912`, `FormRecallList:499–520` |
| Schedule family | Only from a prophy or perio recall; everybody who is due; restricted members are counted | `FormRecallList:1885–1890`, `FormRecallList:526–568` |
| Set a status | For all rows selected; then a commlog opens for the first and is made alike for the others. Recalls that are gone are named | `FormRecallList:1374–1405`, `FormRecallList:1444–1475` |
| Open a recall | Double click: [the recall](../parity.md#family) itself. A change of status, pause or note offers a commlog, if there is none of today | `FormRecallList:421–494` |
| Commlog | For all rows selected | `FormRecallList:1435` |
| Call | Each of the patient's numbers, in the menu of a row that is due or to be won back; through the practice's phone | `FormRecallList:69–70` |
| E-mail | `EmailSend`; a status for it must be set up. First the API says whom it leaves out and why; then it asks. The text is that of the first, second or third reminder, for one or for a family, in the patient's language | `FormRecallList:878–910`, `FormRecallList:1110–1146`, `FormRecallList:961–1017` |
| Labels, postcards | With preview. Afterwards asks whether all printed well, and only then sets the status and makes the commlogs | `FormRecallList:606–720` |
| With nothing selected | Those without a status who want it this way are selected, and it asks | `FormRecallList:1809–1830` |
| Undo | Takes back the reminders' commlogs of one day, after showing how many; `SecurityAdmin`; asks again when the day is more than a week ago | `FormRecallListUndo:26–68` |
| Report | `UserQuery`; the rows selected or all, with chosen fields | `FormRecallList:583–602` |
| Family, Account, Print | The modules with their own rights | `FormRecallList:1409–1487` |
| A reactivation | Status, note, don't contact; a new status brings a commlog | `FormReactivationEdit:43–94`, `FormRecallList:1696–1737` |

## Operations

| For | Operation |
|---|---|
| The lists | `listRecallList`, `listRecallReminders`, `listReactivationList` |
| Status, commlog | `setRecallStatuses`, `setReactivationStatus`, `createCommlogs` (with its `Origin`) |
| A reactivation | `createReactivation`, `updateReactivation`, `deleteReactivation` |
| Schedule | `createRecallAppointment`, `createFamilyRecallAppointments` |
| E-mail | `checkEmailRecipients` with `Purpose` `Recall`, `sendEmailMessage` |
| Undo | `getRecallUndoCount`, `undoRecallCommlogs` |

## The page

```
┌ Recall   [Due ▾ | Reminded | Win back]     Dec 1 – Jan 31   Type ▾  Provider ▾  Reminders ▾   ☐ Families together ┐
│ 48 due · 12 never reminded          Schedule ▾   E-mail (9)   Mail (4) ▾   Status ▾   Commlog   Print ▾            │
├ ☐ │ Due │ Patient, age │ Type │ Reminded │ Reach by │ Status │ Note                                               ┤
```

- The bar with boxes, numbers on the buttons and the list of names before sending are those of [Confirmations](confirmations.md#the-page), built once.
- The commlog of a status stands beside the status, in one save for all, with the text proposed.
- "Did all print well?" stays, as a bar above the list instead of a window, until it is answered.
- **Undo** and the report with chosen fields are under `…`; the same family is marked with a line, not with a color alone.

**Used** daily: due ones, schedule, call, status, e-mail. Weekly: reminders, families, win back. Hardly: labels, postcards, undo, the report.

**Tablet:** due, patient, reach by, status. **Phone:** for calling, one card a patient; no sending to many.

**Built:** the three lists with their filters, a patient or a family scheduled over the pinboard, the status and the commlog for several in one panel, the emails, **Undo**, and a
reactivation with its commlog after a new status. The columns are those that the practice has chosen; the others can be shown by the menu of a head. A double click on a recall opens the
family's page, where the recalls and their edit stand. Of an email each text that is needed (first, second, third reminder, one patient or a family, each language) is a part of the panel;
commlog and status are saved after each one that went out, not after the last. **Labels** and **Postcards** stand under **Mail**. After printing, a question: only with Yes the commlogs
and the status are saved, and if the status fails, trying again makes no second commlog. Who has no address is listed and gets neither. From the reactivations, **Schedule Patient** makes an appointment for the pinboard, or uses one that waits; **Schedule Family** leads to the page
of their appointments, where each is made by itself. **Report** is under `…` for all that are due, and in the menu of marked rows for those: [with columns that one chooses](report.md#rows-of-another-pages-list). **Print** puts the list on paper as it stands there.

**Missing:** nothing.

## Related

[confirmations.md](confirmations.md) · [patient-appointments.md](patient-appointments.md)
