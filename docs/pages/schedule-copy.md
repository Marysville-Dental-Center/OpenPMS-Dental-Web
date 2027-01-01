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
| Back again | The line on top says so: "The schedule is back. Enter there what you wrote down.", with the way to the schedule. Asked every 30 seconds while the page is seen, until it is so. It doesn't close by itself, and its rows stay: somebody may be on the phone with it | `FormScheduleCopy:86–99` |
| Each look at a day, each printing | Is told to the audit trail when the API is back, once | `FormScheduleCopy:80–83`, `FormScheduleCopy:143–147`, `ScheduleCopyStore:185–203` |
| Thrown away | After its last day; when the right, the setting or the person is another | `ScheduleCopyKeeper:131`, `ScheduleCopyStore:110` |

Nothing can be opened, moved or saved in it.

## How it is built

Built: the server's copy, the page for open sessions, and the audit trail. Planned: the way in without a session, and the evening's paper. The web server makes the copy, keeps it and shows it; the page is a list over what the server
gives.

**What is kept: rows, and no answer of the API.** The web server asks `getAppointmentPeriod` and the lists that name its numbers (`getReferenceData`: operatories, providers, confirmations), and writes only these members into a row; a member that
isn't named here is never kept:

| Of | Members |
|---|---|
| The appointment | Day, time, minutes, operatory, provider, hygienist, status, confirmation, procedures in short, note |
| The patient | Number, name, phone numbers; the birth date only where this person's book shows it |
| Medical | Allergies with reaction, problems, urgent note, premedication, in the words of "Medical" above |
| The copy | Whose it is, of which practice, when it was read, its days, operatories that are not shown to this person |

**Whose copy.** Each person who was signed in has their own, read with their own session, so the API decides what stands in it. Nobody sees another's.

**Who can open it while nobody can sign in anew:**

| Who | How |
|---|---|
| Somebody whose session was open when the API went away | As always: the session is the web server's, and it stays open. Loading the page anew is no obstacle |
| Somebody without a session: in the morning, after signing out, after a restart of the web server | **Open question 1.** Proposed: with the name and password of their Windows account, or with the computer's Windows account, checked by the practice's directory. They get their own copy and nothing else. It needs that they have signed in before, as only the API says which user an account belongs to, and the web server keeps that with the copy |
| A browser in a patient's hands | Never |

**When a right was taken away since the copy was made:** the copy shows what this person was allowed to see when it was read, and its time stands on top. It is renewed every 15 minutes, and a right that is gone takes the whole copy away with the next try, as does a
user who is switched off. So while the API answers, a copy is at most 15 minutes behind (`ScheduleCopyMinutes`). Once the API is away nobody can take a right away either, and the copy stays as it was until the API is back or its last day is over.

**On a shared computer:** a copy is the person's and not the computer's, so nobody else who sits there can open it. Where the practice says so (`OPENPMS_WEB_COPIES_END_WITH_SESSION`), it is thrown away when they sign out, and also when their session ends by
itself. Then there is none for somebody who signed out before the API went away.

Guessing passwords: the web server's own limits hold (20 tries from a computer, 100 from all in 5 minutes), and 5 for an account until the API counts again.

**On the disk:**

| | |
|---|---|
| Where | A folder of the web server's own (`OPENPMS_WEB_COPIES`), which no other account can read and no backup takes. Without the setting there is no copy |
| How | AES-256-GCM. Each file has a number of chance as its name, and a nonce of its own; user, practice and the form's version are bound to it, so a file can't stand for another one |
| The key | 32 bytes from the system's key store: `LoadCredentialEncrypted` of systemd, bound to this computer. The program reads it once at its start; it is in no setting and no log. Without the key there is no copy, and the server says so at its start |
| Written | Whole or not at all: beside the old one first, then in its place. Every 15 minutes, and at once on a new day, while the person's session is open |
| Gone | After the end of its last day by the practice's clock, looked at every minute and at each start; when the API says that the right or the user is gone; with the session, where the practice says so; when the practice turns it off; when it can't be read, is of another practice or an older form |
| In memory | Only what is being shown, wiped after it |

**How old it is** stands on top, in the page and on each sheet: "Copy of Monday, January 11, 10:42 AM, 35 minutes ago". When it is of another day, the day stands first. A copy that is older than its days is never shown.

**The audit trail.** Each look at a day and each printing is written down by the web server before the rows go out, encrypted beside the copies: when, which copy, which day, the numbers of the patients, the computer. When the API answers again the web server hands it over
with `logScheduleCopyUse`, by the person's next session, and after 7 days by anybody's with `CopyUserNum`. Each has one `Idempotency-Key` until the 204, so it is entered once. Openings within 10 minutes are one; each printing is one.

**The web server's requests:**

| Request | Answer |
|---|---|
| `GET /app/schedule-copy` | The days that there are, and when the copy was read. 404 `no_copy` |
| `GET /app/schedule-copy/Back` | Whether the API is back |
| `GET /app/schedule-copy/{Day}` | The rows of a day. That it was opened is written down first |
| `POST /app/schedule-copy/{Day}/printed` | 204. Before the print dialog opens |

**Each evening on paper.** Off until the practice turns it on, with a time and a printer of the practice's list ([web-server.md](../web-server.md#scanners-and-printers-in-the-network)).
- Nobody is signed in then. The practice names a user for it, whom it makes for this alone, with the right to the schedule and no other. The web server opens a session in the name of this user, reads the next open day, prints it and ends the session. The audit trail has this user with each printing.
- The server draws the sheets itself ([papers](../web-server.md#papers)): by operatory and time, with "Printed 6:00 PM", the number of the sheet and of how many on each, and "Lock up. Destroy after January 12."
- When the printer doesn't take it: again after 10 and 30 minutes, then a task for the front desk, so that somebody knows that there is no paper.
- **What stands on it: open question 2.** Proposed: the same as in the copy.

**Settings:** `ScheduleCopyOn`, `ScheduleCopyMinutes` and `ScheduleCopyDaysAhead` are the practice's, as in the Windows app. Time, printer and user of the evening's paper need a preference of the API ([parity.md](../parity.md)); until it is there the paper isn't.

**In this order:** 1. the server's copy and the page for open sessions, with the audit trail; 2. the way in without a session; 3. the evening's paper.

**Its tests, beside those of every page:** the API gone in the middle of work; the page loaded anew while it is gone; midnight; a holiday after today; another practice's file, a changed one, one with another person's number; the right taken away; the same use handed over twice; no name and no number in the log.

## Open questions

1. May somebody who has no open session see their copy with their Windows password while the server is away, for example in the morning?
2. What stands on the evening's paper: the same as in the copy, or without allergies and problems?

## Operations

`getAppointmentPeriod` with `Parts` `Appointments`, `Schedules`, `MedicalAlerts` and the view "none", for all operatories this person may see; `getReferenceData`; `logScheduleCopyUse`. All are called by the web server.
`getHealth` says when the API is back.

## The page

```
┌ ! Copy of Monday, January 11, 10:42 AM. For reading only. …                                            ┐
│ [Today ▾]   [By operatory ▾]   Find a name …                                                    Print  │
├ Time │ Operatory │ Provider │ Patient │ Phone │ Procedures │ Status │ Medical │ Note                  ┤
```

- The page comes from the web server, as its rows do, and asks nothing of the API. So it opens also when it is loaded anew while the API is away. The bar "Open PMS can't reach its server" leads to it.
- **Find a name** is new: on the phone one looks for a person, not a time.
- **The printout of the evening** is the same list, one day, by operatory, with "Printed 6:00 PM" on every sheet.

**Used** hardly, and then by everybody at once: so it is tried once in every test ([plan.md](../plan.md#the-test-with-the-owner)).

**Tablet:** the same rows as cards, by time. **Phone:** the same.

## Related

[schedule.md](schedule.md) · [design.md](../design.md#82-when-something-is-away)
