# Confirmations (`confirmations`)

**Address** `/appointments/confirmations?from=…&to=…` · **size** M · **phase** 2 · [parity.md](../parity.md#appointments)

The Confirmation List of the Windows app: who comes in the next days, who has said so, and how to reach the others. File names as
[with the book](schedule.md#where-the-rules-were-read).

## What it shows

| | Rule | Read in |
|---|---|---|
| Days | The next two working days, counted from tomorrow, without Saturday and Sunday | `FormConfirmList:62–63`, `FormConfirmList:168` |
| Filters | All, Recall Only, Exclude Recall, Hygiene Prescheduled; provider; clinic; status; families together (default from `ConfirmGroupByFamily`) | `FormConfirmList:53–90` |
| Clinic | Begins with the one that one works in, as in [the lists of who waits](worklist.md#what-they-show) | `FormConfirmList:70` |
| Columns | Date and time, when it was scheduled, patient, age, how to reach them, note of address and phone, status, procedures, medical (red), note | `FormConfirmList:267–286` |
| A family | With one row selected, the rows of the same family turn red | `FormConfirmList:320–342` |
| Order | By time; with families together, the family at its time | `listConfirmations` |

## What staff do

| To do | Rule | Read in |
|---|---|---|
| Set a status | For all rows selected, in one save. `ApptConfirmStatusEdit`, else locked | `FormConfirmList:374–418`, `FormConfirmList:83` |
| Open | Double click: [the appointment](appointment.md), with the way to the pinboard | `FormConfirmList:349–370` |
| Right-click | Select Patient, See Chart, Send to Pinboard; call each number | `FormConfirmList:108–164`, `FormConfirmList:46` |
| E-mail, text, postcards: to whom | To the rows selected. With none selected, to those of the list who want it this way, have an address or number, and haven't had it. A first date is needed then | `FormConfirmList:196–211`, `FormConfirmList:914–927`, `FormConfirmList:1143` |
| **E-mail** | `EmailSend`; the status for "e-mailed" must be set up; the sender is chosen. The API says first whom it leaves out and why: unsubscribed, do not contact, no or a wrong address. They are shown; then it asks once | `FormConfirmList:891–955`, `FormConfirmList:849–888` |
| **Text** | `TextMessageSend`; the status for "texted" must be set up; only numbers that may be texted; asks once; after an error asks whether to go on | `FormConfirmList:1118–1184`, `FormConfirmList:1269` |
| After sending | The status becomes "e-mailed" or "texted". Sent, but the status wasn't saved: these patients are named | `FormConfirmList:1245` |
| A family in one message | The practice's text for families, with all its visits; to the guarantor | `FormConfirmList:989–1024` |
| An appointment deleted meanwhile | No message goes out for it | `FormConfirmList:524` |
| **Postcards** | Those who want mail; 1, 3 or 4 on a sheet; text for one or for a family; a commlog for each | `FormConfirmList:569–646` |
| **Labels** | 30 on a sheet, with a preview | `FormConfirmList:457–481` |
| **Report**, **Print** | The report needs `UserQuery`; the print is the list as shown | `FormConfirmList:429`, `FormConfirmList:1299` |
| Refresh | By the button; the rows don't change under somebody's hands | `FormConfirmList:816` |

## Operations

| For | Operation |
|---|---|
| The list | `listConfirmations`, in pages |
| House Calls | `listConfirmations` with `Addresses`, `listAppointments` for who is new, `searchPatients` for the chart numbers if the link wants them |
| Status, one or many | `confirmAppointments` (names those that are gone) |
| E-mail | `checkEmailRecipients` with `Purpose` `Confirmation`, `sendEmailMessage` |
| Text | `checkCommTextRecipient`, `sendCommText` |
| Commlogs of the postcards | `createCommlogs` |
| That something was printed or exported | `logPrinting`, `logAuditLines` |

Texts of the messages come from the practice's settings in `getReferenceData`. Labels and postcards are printed from a PDF ([design.md](../design.md#10-printing-and-pdf)).

## The page

```
┌ Confirmations    [Mon Jan 11 – Tue Jan 12 ▾]  Kind ▾  Provider ▾  Clinic ▾  Status ▾   ☑ Families together ┐
│ 23 appointments · 9 confirmed · 14 to do        E-mail (6)   Text (5)   Mail (1) ▾   Status ▾   Print ▾     │
├ ☐ │ Time │ Patient, age │ Reach by │ Status │ Procedures │ Medical │ Notes │ Scheduled on                   ┤
│ …                                                                                                            │
```

| Old | New |
|---|---|
| With nothing selected, a message goes to all it fits | The button says to how many, and opens the list of them with boxes; nothing is sent before **Send** there |
| Skipped patients in a window of their own | In the same list, below, with the reason and a link to the patient |
| Report (a query) | **Report** under `…` for all in the list, and in the menu of marked rows for those: [with columns that one chooses](report.md#rows-of-another-pages-list). **Print** has the columns shown |
| Labels, Postcards | Under **Mail** |
| House Calls, a button of the toolbar where that program link is turned on (`FormHouseCalls`) | Under `…`, where the link is turned on: From Date, To Date, All Future (here ten years), Next 7 Days. The browser saves the file `Appt.txt`, as a page can't write into the folder of another program; the dialog names that folder |
| Select Patient, See Chart, Send to Pinboard | The name is a link; `…` has the others. The appointment opens in the panel, with the list still there |

- After each message the row shows at once: sent, refused, in doubt. Going on after an error isn't asked; the others go on, and what failed stays ticked.
- News comes as a bar, "3 rows changed. Show", as in every list ([ui.md](../ui.md)).
- Filters are in the address, so a practice can keep "tomorrow, hygiene" as a bookmark.

**Used:** days, status and calling **daily**; text and e-mail **daily** where the practice doesn't send them by itself; families **weekly**;
labels, postcards and the report **hardly**.

**Tablet:** time, patient, reach by, status; the rest opens in the row. **Phone:** useful for calling from elsewhere, the number being a link; the same rows as cards. No sending to many.

**Built** so, and differently here:

- With one row marked, **Text**, **Email** and **Status** for it stand where those for the whole list stood. That line keeps its height, so no row moves under the hand. Several marked ones have
  the bar below the list.
- The page opens with **To do**: everybody whose status is neither the one that a patient's own answer sets (`ApptEConfirmStatusAccepted`; without it, a status that is called Confirmed) nor
  one of somebody who is here. **All** has them all, as the old list had.
- With nothing marked, two buttons above the list say how many want a text or an email and haven't had it. Either way the panel shows whom it reaches, whom not and why, the text with its
  fields, and what each one gets. The text can be changed there for this once.
- Each message reads its appointments again just before it goes. If one was deleted, broken, moved to another day, or has another status than when it was marked, it isn't sent, and the
  reason stands there. It marks only its own, and nobody who has confirmed, before or meanwhile, is set back to Texted.
- **Everybody's fault halts:** after a lost answer, and when sending is switched off, a limit is reached, the STOP list can't be read, the unsubscribe page or the address isn't set up,
  the sign-in has ended or a right is missing, the others wait. One bar says why, with **Go on**. One patient's reason (STOP, no consent, a number that can't be texted) halts nobody.
- **Nobody gets one twice unasked:** where nobody knows whether a message went, its row says so, and closing names them. After a lost answer **Send again** sends the same with the same key,
  so it goes only if it hasn't. Any other one is asked about first; so is everybody to whom a text of today went, from any computer, whose outcome isn't known (`listCommTexts`). They are
  not ticked. For emails this is known only as long as the window is open.
- One that went but whose status wasn't saved says so, with **Save the status again**. Who was refused can be tried again there. **Stop** ends after the one that is on its way. All of this
  holds for the emails of the [recall list](recall.md) too, with commlog and status.
- Changes show by themselves; what is marked stays marked. **Print** puts the list on paper as it stands there. Labels and postcards stand under **Mail**, for the marked rows, or else labels for all and cards for those who
  want mail or haven't said how. Who has no address is listed and gets none. After printing, a question: only with Yes each card has its commlog. The menu of a row calls each of the patient's numbers. A call by a click isn't here yet.

## What is missing

Nothing.

## Open question

| | Question | Proposed |
|---|---|---|
| 5 | In the Windows app **Text** with nothing selected goes to everybody it fits, after one question. In the web app, should it open the list of names first? | Yes: one click more, and one sees who gets it |

## Related

[schedule.md](schedule.md) · [appointment.md](appointment.md)
