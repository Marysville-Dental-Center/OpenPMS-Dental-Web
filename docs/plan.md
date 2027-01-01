# Plan

**What this is.** In which order the Open PMS web app is built, what can be used after each phase, how one knows that a phase has reached parity,
and how several people or helpers work at the same time. What is in each phase, place by place, is in [parity.md](parity.md#the-places).

**Status.** 2026-12-31. Nothing is built. Building begins after the owner has read the design.

## The idea of the order

- **Each phase lets somebody work a whole day in the web app.** Not "half of every screen", but "all of the front desk".
- **The Windows app stays beside it** on the same data. What isn't there yet is named in its place, with where to find it in the Windows app.
- **One can stop after any phase** and has something worth keeping.
- **What everybody uses every day comes first.** What one person uses twice a year comes last.

## Phases at a glance

Numbers are from [parity.md](parity.md#by-phase-and-size). *Windows covered* counts the Windows app's windows whose whole function is then in the web app.

| Phase | Who can work with it | Places complete | Windows covered | Share of all so far |
|---|---|---|---|---|
| **0 Foundation** | Nobody yet; it can be signed in to | 3 | 42 | 4 % |
| **1 Look** | Everybody who wants to look something up, also on a tablet | 0 (21 to look at) | 0 | 4 % |
| **2 Front desk's day** | The front desk | 28 | 99 | 14 % |
| **3 Chairside** | Hygienists, assistants, dentists, but for taking images | 13 | 48 | 19 % |
| **4 Images** | The operatory completely | 9 | 37 | 23 % |
| **5 Insurance and billing** | The billing office | 33 | 140 | 38 % |
| **6 Running the office** | The office manager | 55 | 384 | 77 % |
| **7 Specialties** | EHR, CRM, school, ortho, public health | 30 | 223 | 100 % |

The share by windows looks small at first. It is the wrong measure for use: the windows of phases 2 and 3 are those open all day, and those of
phase 6 are mostly small setup windows.

```mermaid
flowchart LR
  S5["Spike 5<br/>appointment book"] --> P0
  S1["Spike 1<br/>sign-in"] --> P0["0 Foundation"]
  P0 --> P1["1 Look"]
  P1 --> P2["2 Front desk's day"]
  S3["Spike 3<br/>paper"] --> P2
  P2 --> P3["3 Chairside"]
  S67["Spikes 6, 7<br/>tooth chart, signature"] --> P3
  P3 --> P4["4 Images"]
  S24["Spikes 2, 4<br/>X-rays, helper"] --> P4
  P2 --> P5["5 Insurance and billing"]
  P2 --> P6["6 Running the office"]
  P3 --> P7["7 Specialties"]
  P5 --> P7
  P6 --> P7
```

Phases 3 and 5 depend only on 2, so they can run at the same time. Phase 6 can begin beside them, as its pages are small and many.

## Phase 0: Foundation

**What is there at the end:** one signs in, sees the frame, chooses a patient, and the patient's name stands in the bar. Nothing else. But everything
after it stands on it.

| Piece | What | Size |
|---|---|---|
| Repository | Workspace, build, checks, tests on GitHub, license files once decided | S |
| Web server | Sessions, sign-in (three ways), passing on, list of operations, events, security headers, logs, `check` | L |
| Types and events | Generated from the specification: types, which event touches which screen | M |
| Shared parts | Colors, sizes, buttons, fields, dates, money, panels, bars, **the grid** | L |
| Frame | Modules, menus with every old entry, search with old names, addresses, tabs that follow | L |
| Setup page builder | One setup list as a proof | M |
| Test bench | Trial server started by a script, one journey in four browsers, speed measured | M |

**Done when:** the journey runs by itself in all four browsers; a forged request, a foreign session and an operation that isn't on the list are refused
in tests; the logs of the run hold no name of the made-up practice's patients.

## Phase 1: Look

**Usable for:** looking up the day, a patient's family, account, treatment plan, chart and images, from any computer or tablet. Nothing can be changed.

**Needs:** reads only. So nothing can be damaged, and everything about speed, live changes and rights is tried with real work.

**Done when:** each screen shows the same as the Windows app for 50 made-up patients, compared by a script on the API's answers and by eye on the
pictures; the speed goals hold with 30 simulated people.

## Phase 2: Front desk's day

**Usable for:** schedule and everything about appointments, check-in, confirmations, recall, patients and families, insurance of a patient, payments by cash, check and saved or
hosted card, statements of one patient, commlog, tasks, texts and e-mail to a patient, forms, clocking in and out.

**Needs:** spike 3; operations G3 to G5 help but aren't needed.

**Parity is measured by:** tasks 1 to 3 of the [five everyday tasks](ui.md#five-everyday-tasks) and 25 more from the front desk's day, each done in both apps on
the same data; records and audit lines compared. Two people from a front desk work with it for two weeks and go back to the Windows app only for what
this page says isn't there.

**Not yet:** card terminals at the desk and printing without a dialog. They come with the helper; until then the Windows app does them.

## Phase 3: Chairside

**Usable for:** tooth chart, entering treatment and exams, progress notes with signatures, treatment plans with signing, perio, medical history, prescriptions, lab cases, dictation; on tablets too.

**Needs:** spikes 6 and 7.

**Parity is measured by:** task 5 and 20 more; 30 made-up mouths drawn by both apps and judged by a dentist; signatures valid in both; a hygienist's full perio
chart not slower than before.

## Phase 4: Images and the helper

**Usable for:** mounts, full viewer, taking X-rays and photos, scanning, silent printing and labels, starting other programs, the copy of the schedule on the computer.

**Needs:** spikes 2 and 4; a list of the devices at the practices that take part; the question about medical devices answered
([obstacles.md](obstacles.md#18-licenses-and-rules-for-health-software)).

**Parity is measured by:** a full-mouth series taken in both apps with the same source; no image lost when server, network or helper stop in the middle; images equal point by point.

## Phase 5: Insurance and billing

**Usable for:** plans and benefits, claims from making to paying, batch payments, ERAs, attachments, billing, payment plans, collections, card transactions, deposits.

**Needs:** phase 2. Each processor's own page for cards looked at before.

**Parity is measured by:** a made-up month of claims and payments worked through in both apps: the same balances, aging, claim files and paper to the cent. Task 4.

## Phase 6: Running the office

**Usable for:** all of setup, lists, reports, time cards, supplies, maintenance, accounting, security, audit trail, database maintenance.

**Needs:** the setup page builder; otherwise independent.

**Parity is measured by:** each report run in both apps with the same choices: same rows, same sums; each setting changed here and seen there; every setup entry of
[parity.md](parity.md#every-menu-entry-old-and-new) opened by a script.

## Phase 7: Specialties

EHR, ortho chart in full, CRM and phone, medical labs, dental school, public health, daycare, HL7, editors for sheets, eForms and claim forms, translation. **Each is a
project of its own and is begun when a practice needs it.** Until then its place says "In the Windows app".

**Parity is measured by:** the same way, one after the other.

## After that

The Windows app is needed only for what is marked so in [parity.md](parity.md). Whether and when it ends is the owner's decision.

## The smallest first slice

**One line through everything:** sign in, choose a patient, see the appointment book of one day, change an appointment's status to *Arrived*, and see that change in a second
browser without doing anything there.

| It shows | Operations |
|---|---|
| Sign-in and the session | `createAuthSession`, `getAuthMe` |
| Lists in memory | `getReferenceData` |
| A large read, drawn | `getAppointmentPeriod` |
| A save with its version, answered with the new day | `getAppointmentEdit`, `saveAppointmentEdit` with `Openpms-Screen` |
| Live changes | `streamEvents` |

It is thrown together from the first pieces of phase 0 and spike 5, size M. It is the first thing the owner can click.

**How to try it against the API's trial server.** The trial server is a copy of the API with a made-up practice and made-up users
([described here](https://github.com/Marysville-Dental-Center/OpenPMS-Dental/blob/main/docs/specs/api-trial.md)).

1. Start the trial server.
2. Register the web server there as a client that signs its users in itself (`createAuthClient`, `AuthenticatesUsers`).
3. Start the web server with the development sign-in, which exists only in test builds and shows the trial's users to choose from.
4. Open it in two browsers, as two users. Set an appointment to *Arrived* in one, watch the other.
5. Sign in as the user without rights: each button says which permission is missing.

## Working in parallel

**What makes it possible**

| | |
|---|---|
| Folders | One folder for each module; a module never imports from another; the build checks it |
| Shared parts first | `web/src/ui` and `web/src/app` are built by one helper, alone, before modules begin. Later changes there come from that one helper, on request |
| The contract exists | The API is specified, so a page can be built with made-up answers before anything else is there |
| One table of places | Each place has one line in `docs/inventory/judged-pages.tsv`. Who works on it has it alone |

**Who can work at the same time**

| Phase | Lines of work that don't meet |
|---|---|
| 0 | Web server · shared parts · frame and search (after the first shared parts) |
| 1 | Appointments · Family and Account · Treatment Plan and Chart · Images |
| 2 | Appointment book · patient and family · payments and statements · messages, tasks, forms · paper |
| 3 and 5 | Chart · perio and medical · treatment plans · claims · batch payments and ERAs · billing |
| 4 | Viewer · helper |
| 6 | Setup in three parts · reports · manage |

Three lines at a time is a good number: more need more looking after than they bring.

**The order of work for each place**, the same for everybody:

1. Read the window in the Windows app's source, all of it, and write down what it shows, checks, asks and saves.
2. List the operations; what is missing goes to the table of [missing operations](parity.md#operations-that-are-missing).
3. Draw the page in a few lines with its sections and where each old function went.
4. Build it from the shared parts, with made-up answers.
5. Tests: rules, keyboard, axe, one journey.
6. Compare with the Windows app on the same data.
7. Somebody else reads it against step 1. Then the place is marked complete.

## The test with real people

At the end of phases 1 to 6.

| | |
|---|---|
| Who | Two people who know Open Dental and have never seen the web app; for phases 2, 3 and 5 from that kind of work |
| What | Ten tasks of the phase, on the made-up practice, without help. "Anna Sample is at the desk. Check her in and take her 86 dollars." |
| Written down | Done or not; time; wrong turns; the words they searched for. No recording without asking |
| Good enough | Nine of ten tasks done without help; no everyday task slower than in the Windows app on the second try |
| If not | What stopped them is changed and tried with somebody else before the phase is done |

An hour for each person. What they searched for and didn't find is added to the search the same day.

## Risks of the plan

The full list with ways around is in [obstacles.md](obstacles.md). The three that can stop the plan:

| Risk | Sign | What then |
|---|---|---|
| The foundation takes too long | No slice to click after the first pieces | Cut the shared parts to what the slice needs |
| People try it and go back | After the two weeks of phase 2 they open the Windows app | Stop adding, find out why, change it. Phase 3 waits |
| The API and the app move apart | A page waits for an operation | The page is built with what there is, in two requests; the addition comes later |

## Size of it all

Relative sizes, for comparing phases with each other. S counts 1, M counts 3, L counts 8.

| Phase | Counted from | Size | Share |
|---|---|---|---|
| 0 Foundation | The seven pieces above | 34 | 4 % |
| 1 Look | Is the reading half of places counted in 2, 3 and 4 | | |
| 2 Front desk's day | 28 places | 116 | 15 % |
| 3 Chairside | 13 places | 70 | 9 % |
| 4 Images and the helper | 9 places | 43 | 6 % |
| 5 Insurance and billing | 33 places | 147 | 19 % |
| 6 Running the office | 55 places | 219 | 29 % |
| 7 Specialties | 30 places | 134 | 18 % |
| **All** | | **763** | **100 %** |

So the front desk and the operatory work with about a third of the whole. Phase 6 is the largest and the one the setup page builder makes
smaller.

## Related

[design.md](design.md) · [ui.md](ui.md) · [parity.md](parity.md) · [decisions.md](decisions.md) · [obstacles.md](obstacles.md)
