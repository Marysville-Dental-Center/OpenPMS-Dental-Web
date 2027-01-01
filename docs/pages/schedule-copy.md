# Copy of the schedule (`schedule-copy`)

**Address** `/offline` · **size** M · **phase** 2 · [parity.md](../parity.md#appointments) · the decision:
[design.md](../design.md#83-the-schedule-while-the-server-is-away)

Today and the next day the practice is open, to read while the API or the database is away. In the Windows app each computer keeps it; in the web app the web server does, and
it can print the next day each evening. Files as [with the book](schedule.md#where-the-rules-were-read); `ScheduleCopy…` are in `OpenPmsDentalBusiness/Api/Appointments`.

## What it shows

| | Rule | Read in |
|---|---|---|
| Days | Today, and the next day with an appointment or a provider's hours that is no holiday, at most 14 days ahead. The practice may set up to 5 such days (`ScheduleCopyDaysAhead`) | `ScheduleCopyKeeper:17–31`, `ScheduleCopyKeeper:94–97`, `ScheduleCopy:127` |
| One row for an appointment | Time and minutes, operatory, provider, patient with number and birth date, phone numbers, procedures, status and confirmation, medical, note | `FormScheduleCopy:109–137` |
| Order | By operatory, or by time | `FormScheduleCopy:53–63`, `FormScheduleCopy:118–120` |
| Medical | Allergies with reaction, problems, urgent note, premedication, on a warning color. "None" only when the chart says none; else "Not entered", "None active", or "see the chart" | `ScheduleCopy:73–81`, `ScheduleCopy:199–224` |
| Only what this person may see | Birth dates, operatories, allergies as in the book. What is left out is said under the list | `ScheduleCopyKeeper:79–88`, `ScheduleCopy:247–253` |
| At the top | "Copy of Monday, January 11, 10:42 AM. For reading only. What was changed since is not in it. Write down what you change, and enter it when the schedule is back." | `FormScheduleCopy:86–99` |

Not in it: insurance, amounts, the chart, pictures, addresses.

## What it does

| | Rule | Read in |
|---|---|---|
| Made | After signing in, then every 15 minutes (`ScheduleCopyMinutes`, 5 to 240), at once on a new day | `ScheduleCopyKeeper:17–31`, `ScheduleCopyKeeper:131` |
| Offered | In the book, when the API is away. Never after a refusal | `ScheduleCopyKeeper:354`, `ControlAppt.Reads:225` |
| Back again | The line on top says so, with a button to the schedule. It doesn't close by itself: somebody may be on the phone with it | `FormScheduleCopy:86–99` |
| Each look at a day, each printing | Is told to the audit trail when the API is back, once | `FormScheduleCopy:80–83`, `FormScheduleCopy:143–147`, `ScheduleCopyStore:185–203` |
| Thrown away | After its last day; when the right, the setting or the person is another | `ScheduleCopyKeeper:131`, `ScheduleCopyStore:110` |

Nothing can be opened, moved or saved in it.

## Operations

`getAppointmentPeriod` with `Parts` `Appointments`, `Schedules`, `MedicalAlerts` and the view "none", for all operatories this person may see; `logScheduleCopyUse`. Both are called by the web server.
`getHealth` says when the API is back.

## The page

```
┌ ! Copy of Monday, January 11, 10:42 AM. For reading only. …                                            ┐
│ [Today ▾]   [By operatory ▾]   Find a name …                                                    Print  │
├ Time │ Operatory │ Provider │ Patient │ Phone │ Procedures │ Status │ Medical │ Note                  ┤
```

- The page comes from the web server without anything from the API, and is loaded with the app, so that it is there when it is needed. The bar "Open PMS can't reach its server" leads to it.
- **Find a name** is new: on the phone one looks for a person, not a time.
- **The printout of the evening** is the same list, one day, by operatory, with "Printed 6:00 PM" on every sheet.

**Used** hardly, and then by everybody at once: so it is tried once in every test ([plan.md](../plan.md#the-test-with-the-owner)).

**Tablet:** the same rows as cards, by time. **Phone:** the same.

**To settle in its design:** the evening's printout is made when nobody is signed in, so it needs a right of its own, and the practice chooses what is on it. No operation is missing for the page.

## Related

[schedule.md](schedule.md) · [design.md](../design.md#82-when-something-is-away)
