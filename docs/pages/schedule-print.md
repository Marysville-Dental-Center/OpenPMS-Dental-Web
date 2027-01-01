# The schedule on paper (`schedule-print`)

**Address** none: opened from [the book](schedule.md) and from an appointment · **size** M · **phase** 2 · [parity.md](../parity.md#appointments) ·
[how printing works](../design.md#10-printing-and-pdf)

Files as [with the book](schedule.md#where-the-rules-were-read); `FormRpRouting` is in `OpenPmsDental/Forms Reports`.

## What can be printed

| | Rule | Read in |
|---|---|---|
| **The book** | The day or week as shown, with the operatories of the view. At least one must be shown | `ControlAppt:910–939` |
| Its settings | From and to, full hours; font size; operatories on a page; upright or across; full color, less color, gray. Kept for the practice by Save; changed and not saved, it asks | `FormApptPrintSetup:38–60`, `FormApptPrintSetup:74–150`, `FormApptPrintSetup:160–180` |
| **Routing slips** | For one appointment; for the view shown; for the day, all providers of this clinic; or as a report: date, providers, clinics | `ControlAppt:2345–2352`, `FormApptPrintSetup:207–224`, `FormRpRouting:46–95`, `FormRpRouting:199–235` |
| Which layout | The practice's own, or the one that everybody has. Of several the window takes the first; here one chooses | `FormRpRouting:132–157`, `FormRpRouting:186–196`, `ControlAppt:2352` |
| **Appointment card** | For the patient, or for the whole family: the practice's address, names and coming visits, and the address to send it to | `ControlAppt:2337–2343`, `ControlAppt:4748–4842` |
| **Label** | For one appointment | `ControlAppt:4855–4858` |

The slips of a day are the report "Routing Slips" and have its right.

**Built:** under **Print** in an appointment's menu: label, card, card for the family, and routing slip, by the practice's own layout or the one that everybody has
(`web/src/modules/appointments/act/Printing.tsx`). With several layouts for a slip it asks which; for the slips of the view the panel has the choice **Layout**. A label takes the first. The audit trail has its entry before the print window opens. A card needs a visit after today; without one nothing is printed. Its commlog
is written when somebody says that the card came out well; the old program wrote it in any case. 

**The book** is **Print the schedule** in the menu of the book, in `paper/`: the day or the week as it is shown, by the view's operatories and its facts. It begins with the practice's settings;
what somebody changes stays as long as the window is open, and nobody is asked to save it when they print. **Save for the practice** makes it the practice's, with the permission AppointmentsModule or Setup: only
what was changed goes, with the value that stood there when one began. When someone else has changed the same meanwhile, nothing is saved; the panel says what the practice has now, and only a second press puts one's own in its
place. What nobody changed here follows the practice, also while the panel is open. Pages are divided as before: so many operatories beside each other, and as many whole hours as the
letters leave room for. The panel shows each page small. The browser draws it, not the web server, so it prints at once. Routing slips for the view that is shown are in the same panel.
A medical alert stands on the paper as a whole; where the box is too small for it, **(!)** stands before the name.

Differently: with less color or gray, complete visits have a light ground in place of hatching, and the bars of the providers and the second column of times are left out.

## Operations

| For | Operation |
|---|---|
| The book | What the page has loaded (`getAppointmentPeriod`); settings in `getReferenceData`, kept with `savePreferences` |
| Slips | `runReport` with `RoutingSlips` for the appointments of a day; `fillSheet` for each |
| Card, label | `getPatientAppointments` for each member |
| That it was printed | `logPrinting`, one line for each print |

## The page

```
┌ Print                                                   ✕ ┐
│ (•) The book   ( ) Routing slips   ( ) Cards              │
│ Day  Tue Jan 12     From 8 to 17     Gray ▾               │
│ More ▸  font size, operatories on a page, upright, across │
│ [ the first page, small ]                                 │
│                                   Preview   [Print]       │
└───────────────────────────────────────────────────────────┘
```

- One panel for all of it. From an appointment it opens with that one: slip, card, card for the family, label.
- The book on paper is drawn by the web server from the same data as on the screen, not from the screen: so it has whole pages, heads on each, and the time it was printed.
- What is chosen stays for the person; the practice's own values are changed by a button of their own, so nobody is asked whether to save.
- Several slips are one PDF, one after the other, in the order of the visits.

**Used:** slips every morning where a practice works with them; the book now and then, and as the evening's printout ([schedule-copy.md](schedule-copy.md)); cards at the front desk; labels hardly.

**Tablet:** the same panel, to a printer in the network. **Phone:** no.

**Missing:** `fillSheet` for many appointments at once would save a request for each slip. To be measured first; the web server can ask for several side by side.

## Related

[schedule.md](schedule.md) · [schedule-copy.md](schedule-copy.md)
