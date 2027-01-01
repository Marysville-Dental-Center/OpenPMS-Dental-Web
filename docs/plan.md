# Plan

**What this is.** In which order the Open PMS web app is built, what can be used after each phase, how one knows that a phase has reached parity,
and how several people or helpers work at the same time. What is in each phase, place by place, is in [parity.md](parity.md#the-places).

**Status.** 2027-01-01. The owner has said yes to building all pages in this order. Most have their page, beyond the order of the phases, as several build at
the same time. None of the tests at the end of a phase has been passed yet: the pages are tried against a real server with made-up patients now.
The [first slice](#the-smallest-first-slice) and the [helper](helper.md) came first.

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
| **3 Chairside** | Hygienists, assistants, dentists, but for taking images | 13 | 47 | 19 % |
| **4 Images** | The operatory completely | 9 | 35 | 23 % |
| **5 Insurance and billing** | The billing office | 32 | 135 | 37 % |
| **6 Running the office** | The office manager | 56 | 387 | 76 % |
| **7 Specialties** | EHR, CRM, school, ortho, public health, Canada, several practices | 31 | 229 | 100 % |

The share by windows looks small at first. It is the wrong measure for use: the windows of phases 2 and 3 are those open all day, and those of
phase 6 are mostly small setup windows.

```mermaid
flowchart LR
  S5["Spike 5<br/>appointment book"] --> P0
  S1["Spike 1<br/>sign-in"] --> P0["0 Foundation"]
  P0 --> P1["1 Look"]
  P1 --> P2["2 Front desk's day"]
  S3["Spikes 3, 8<br/>paper, scanner, printers"] --> P2
  P2 --> P3["3 Chairside"]
  S67["Spikes 6, 7<br/>tooth chart, signature"] --> P3
  P3 --> P4["4 Images"]
  S2["Image viewer<br/>on a real tablet"] --> P4
  S4["Spike 4<br/>helper, already begun"] --> P4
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
| Repository | Workspace, build, checks, tests on GitHub, license | S |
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
hosted card, statements of one patient, scanning insurance cards and papers, commlog, tasks, texts and e-mail to a patient, forms, clocking in and out.

**Needs:** spikes 3 and 8; a preference for the scanners and printers in the network (G10); G3 and G4 help but aren't needed.

**Parity is measured by:** tasks 1 to 3 of the [five everyday tasks](ui.md#five-everyday-tasks) and 25 more from the front desk's day, each done in both apps on
the same data; records and audit lines compared. Those the owner chooses work with it for two weeks and go back to the Windows app only for what
this page says isn't there.

**With nothing installed on the front desk's computers:** scanners in the network, labels and receipts on printers in the network, and ordinary paper
without the dialog where the practice sets the browser's policy. The next day's schedule is printed each evening.

**Not yet:** card terminals that are driven by a program on the computer (phase 5). Until then the Windows app does them.

## Phase 3: Chairside

**Usable for:** tooth chart, entering treatment and exams, progress notes with signatures, treatment plans with signing, perio, medical history, prescriptions, lab cases, dictation; on tablets too.

**Needs:** spikes 6 and 7.

**Parity is measured by:** task 5 and 20 more; 30 made-up mouths drawn by both apps and judged by a dentist; signatures valid in both; a hygienist's full perio
chart not slower than before.

## Phase 4: Images and the helper

**Usable for:** mounts, full viewer, taking X-rays with a sensor, photos with the intraoral camera, images out of a watched folder.

**The helper takes X-rays and nothing else.** So this phase needs of it only:

| Piece | Size | Needs a sensor? |
|---|---|---|
| Protocol and pairing, connection outward | M | No |
| The locked store, and unfiled images | M | No |
| The job: arm, receive, file, next slot, retake, end | L | No: a stand-in sensor |
| TWAIN, with a part for 32-bit drivers | L | The sample source, then one real sensor |
| Setup, signed update | M | No |

The first four are begun now ([helper.md](helper.md#in-which-order-it-is-built)), ahead of the phase, as they depend on no page. What the page needs for
them (mount, slots, live pictures) is the rest of phase 4. Left out of the helper compared with the first plan: scanners, printing, the copy of the
schedule, the camera, watched folders. Other jobs may be added later without a new program: card terminals (phase 5), other programs, buttons of
cameras and microphones (phase 6).

**Needs:** spike 4; the [image viewer](image-viewer.md) tried on a tablet and beside the Windows app; a list of the sensors at the practices that take part.

**Parity is measured by:** a full-mouth series taken in both apps with the same source; no image lost when server, network or helper stop in the middle; images equal point by point.

## Phase 5: Insurance and billing

**Usable for:** plans and benefits, claims from making to paying, batch payments, ERAs, attachments, billing, payment plans, collections, card transactions, deposits.

**Needs:** phase 2; for card terminals with a program on the computer one more job in the helper. Each processor's own page for cards looked at before.

**Parity is measured by:** a made-up month of claims and payments worked through in both apps: the same balances, aging, claim files and paper to the cent. Task 4.

## Phase 6: Running the office

**Usable for:** all of setup, lists, reports, time cards, supplies, maintenance, accounting, security, audit trail, database maintenance.

**Needs:** the setup page builder; otherwise independent.

**Parity is measured by:** each report run in both apps with the same choices: same rows, same sums; each setting changed here and seen there; every setup entry of
[parity.md](parity.md#every-menu-entry-old-and-new) opened by a script.

## Phase 7: Specialties

The rarely used areas. The owner, 2026-12-31: *"Build all of them in order."* So this phase is part of the plan like the others, and has an order of
its own. Each step is a project that can be used when it is done; until then its place says "In the Windows app".

<!-- generated:steps -->

| Step | Part | Places | Windows | Size |
|---|---|---|---|---|
| 1 | Editors and languages | Claim form editor, Sheet editor, eForm editor, Language translation | 38 | 27 |
| 2 | Chairside, the rest | Radiology orders to approve, Visit Summary, Referral Letter, Claim Narrative, Electronic prescriptions, Ortho chart, Dictation and visit notes, Setup of dictation | 20 | 28 |
| 3 | Patients, CRM and phone | Communication, Postcards, Patient dashboards, CRM, Phone, Setup of the CRM | 14 | 26 |
| 4 | Front office, the rest | Import of plans (834), Kiosk, Setup wizard | 6 | 9 |
| 5 | Exchange with other systems | Medical labs, Code systems, Advanced setup, HL7 | 39 | 17 |
| 6 | EHR | Clinical decision support, EHR, Reports with a file, Setup of EHR | 68 | 17 |
| 7 | Public health and dental school | Screening chart, Public health screening, Dental school, Requirements of an appointment, Observations of an appointment | 28 | 14 |
| 9 | Canadian claims | Canadian claims | 4 | 8 |
| 10 | Central Manager | Central Manager | 15 | 8 |
<!-- /generated -->

**Why this order**

| Rule | What it puts where |
|---|---|
| What the most practices use comes first | Every practice has its own forms (1); nearly every one has an ortho patient, a prescription, a phone (2, 3) |
| What others stand on comes before them | Codes and messages to other systems (5) come before the EHR (6), which uses both |
| What one kind of practice needs comes after what all need | Public clinics and schools (7), Canada (9) |
| What needs several practices on the web app comes last | Central Manager (10): there must be practices to look at |

The steps follow one another, two at a time where they don't meet (1 with 2, 3 with 4). If a practice waits for a later step, the owner can
move it up; only 5 before 6 is fixed. Step 9 needs [additions to the API](parity.md#operations-that-are-missing) first (G11), so they are ordered when the
step before begins. There is no step 8: it was daycare, which isn't built ([decisions.md](decisions.md#23-the-rarely-used-areas)). The others keep their numbers.

**Parity is measured by:** the same way, one after the other.

## After that

The Windows app is needed only for what is marked so in [parity.md](parity.md). Whether and when it ends is the owner's decision.

## The smallest first slice

**It is built now.** The owner, 2026-12-31: *"Now, alongside (Recommended)."* First spikes 5 and 1, then this. It runs against the API's trial server only.
Where computers are shared, the tests of the server's release go first.

**One line through everything:** sign in, find and choose a patient, see the appointment book of one day, change an appointment's status to *Arrived*, and see that change in a second
browser without doing anything there.

| It shows | Operations |
|---|---|
| Sign-in and the session | `createAuthSession`, `getAuthMe` |
| Lists in memory | `getReferenceData` |
| Finding a patient | `searchPatients` |
| A large read, drawn | `getAppointmentPeriod` |
| A save with its version, answered with the new day | `getAppointmentEdit`, `saveAppointmentEdit` with `Openpms-Screen` |
| Live changes | `streamEvents` |

It is thrown together from the first pieces of phase 0 and spike 5, size M. It is the first thing the owner can click.

**How to try it against the API's trial server.** The trial server is a copy of the API with a made-up practice and made-up users
([described here](https://github.com/Marysville-Dental-Center/OpenPMS-Dental/blob/main/docs/specs/api-trial.md)).

1. Start the trial server. `python3 tools/trial_day.py <folder of the trial>` gives it made-up patients and some days of appointments.
2. Give the web server the certificate that the trial has made for the practice's program ([web-server.md](web-server.md#starting-it)).
3. Start the web server as a test build (`--features trial`): it shows the trial's users to choose from, without a password.
4. Open it in two browsers, as two users. Set an appointment to *Arrived* in one, watch the other.
5. Sign in as the user without rights: each button says which permission is missing.

## New features on the way

The owner, 2026-12-31: *"Always into both."* So while this plan runs, what is new in the Windows app is added here to the place it belongs to, and is built with
that place; where the place is complete, it is built here at once. What is new here is built in the Windows app. What this asks for and costs:
[decisions.md](decisions.md#18-new-features-while-both-exist). Once a week `tools/parity.py` shows what one of them lacks.

## Working in parallel

**What makes it possible**

| | |
|---|---|
| Folders | One folder for each module; a module never imports from another; the build checks it |
| Shared parts first | `web/src/ui` and `web/src/app` are built by one helper, alone, before modules begin. Later changes there come from that one helper, on request |
| The contract exists | The API is specified, so a page can be built with made-up answers before anything else is there |
| One table of places | Each place has one line in `docs/inventory/judged-pages.tsv`. Who works on it has it alone |

### Who has which folder

Since 2026-12-31. Each folder is changed only by the one who has it. Others ask.

| Who | Folders | What |
|---|---|---|
| **Server** | `crates/web-server` (but not its `helper_*.rs`), `crates/api-client`, `crates/windows-sign-in`, `tools/test-domain`, `web/src/api`, `docs/web-server.md`, the scripts that generate from the specification | Sessions, sign-in, passing on, events, headers, logs; spikes 5 and 1; the types |
| **Page** | `web/src/ui` (but not the two folders named below), `web/src/app`, `web/src/modules/appointments`, `docs/ui.md` | Shared parts, the grid, the frame, search with old names, the first slice's page. At first with made-up answers |
| **Helper** | `crates/helper`, `crates/helper-protocol`, `crates/web-server/src/helper_*.rs` | Pieces 1 to 5 of [helper.md](helper.md#in-which-order-it-is-built). *Server* only mounts its part of the web server |
| **Sensor** | `crates/helper-sensor` | Pieces 6 and 7 of the same: the part with TWAIN, window, tray, setup; on Windows |
| **Paper** | `crates/paper` | Spike 3 |
| **Scanning** | `crates/scanning` | Spike 8, the part in the network |
| **Image viewer** | `web/src/ui/image-viewer` | Spike 2 |
| **Tooth chart** | `web/src/ui/tooth-chart` | Spike 6 |
| **Family and Account** | `web/src/modules/family`, `web/src/modules/account` | Phase 1, one after the other |
| **Treatment Plan and Chart** | `web/src/modules/treatment-plan`, `web/src/modules/chart` | Phase 1, one after the other |
| **Overview, Communication, Forms** | `web/src/modules/overview`, `web/src/modules/communication`, `web/src/modules/forms` | Phase 1 and 2, one after the other |
| **Images** | `web/src/modules/images`, `crates/pixels` | Phase 1; decoding on the server |
| **Descriptions** | `docs/pages`, each file by who has its module | What the Windows app does there, the operations, and the page, before it is built |
| Nobody yet | The other folders of `web/src/modules` | |
| Coordinator | All other documents, `docs/inventory`, the files in the top folder, `.github` | What concerns all; reads and pushes |

*Server* and *Page* meet in [web-server.md](web-server.md) and nowhere else. A new library is a line in [decisions.md](decisions.md#building-blocks) first, and goes in with its lock file in a
commit of its own, so that two lock files don't meet. A license that `deny.toml` doesn't list goes to the coordinator first. All commits go out through the coordinator. Rust is compiled and tested by GitHub for each push; on a shared computer only when the running server is needed.

**Who can work at the same time**

| Phase | Lines of work that don't meet |
|---|---|
| 0 | Web server · shared parts · frame and search (after the first shared parts) |
| 1 | Appointments · Family and Account · Treatment Plan and Chart · Images |
| 2 | Appointment book · patient and family · payments and statements · messages, tasks, forms · paper |
| 3 and 5 | Chart · perio and medical · treatment plans · claims · batch payments and ERAs · billing |
| 4 | Viewer · taking X-rays (page and helper) |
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

## The test with the owner

At the end of phases 1 to 7. The owner, 2026-12-31, on who tries it out: *"You only"*, which means the owner alone.

| | |
|---|---|
| Who | The owner, about an hour |
| What | The list below, on the made-up practice, without help |
| Written down | For each task: done or not, the time, wrong turns, and **where the owner stopped to look**, with the words that were searched for |
| Good enough | Nine of ten tasks done without help; no everyday task slower than in the Windows app on the second try |
| If not | What stopped the owner is changed and tried again before the phase is done |

**What that leaves open.** The owner knows the plans, so finds things that somebody who has never seen them may not. And one person doesn't do everybody's
work: a hygienist's or a biller's day isn't tried by those who live it. This is made up for in part:

| Instead | How |
|---|---|
| **A written list of everyday tasks with the time each takes** | Made once in the Windows app and then at the end of each phase here, so that numbers are compared and not memories. It names tasks as staff would say them, never the page |
| **The notes of where the owner stopped to look** | Each stop is a fault of the page until shown otherwise. It is changed, or its old name is added to the search, the same day |
| Steps are counted by a script | For each task, clicks and keys in both apps ([ui.md](ui.md#five-everyday-tasks)) |
| Two weeks of real work | Phases 2, 3 and 5 aren't done before they have been worked with; by whom is the owner's choice. What they ask in that time is written down like the stops above. That is where the others are heard |

**The list**, begun here and made longer with each phase:

| | Task, as it is said | Phase | Windows app | Web app |
|---|---|---|---|---|
| 1 | "Who is next in room 2, and has the insurance been checked?" | 1 | | |
| 2 | "Somebody calls from 555-0134. Who is it, and what do they owe?" | 1 | | |
| 3 | "Anna Sample is at the desk. Check her in and take her 86 dollars." | 2 | | |
| 4 | "Mr. Sample can't come on Tuesday. Find him another time with the same hygienist." | 2 | | |
| 5 | "A new patient, with this insurance card." | 2 | | |
| 6 | "Print the walkout for the family." | 2 | | |
| 7 | "Chart today's exam and the treatment the dentist names." | 3 | | |
| 8 | "Do the perio chart." | 3 | | |
| 9 | "Take four bitewings." | 4 | | |
| 10 | "A check from the insurance for three patients." | 5 | | |

Times are filled in when they are measured.

## Risks of the plan

The full list with ways around is in [obstacles.md](obstacles.md). The four that can stop the plan:

| Risk | Sign | What then |
|---|---|---|
| The foundation takes too long | No slice to click after the first pieces | Cut the shared parts to what the slice needs |
| People try it and go back | After the two weeks of phase 2 they open the Windows app | Stop adding, find out why, change it. Phase 3 waits |
| New features come faster than old ones are built | The size that is open grows from week to week | The owner decides: add less, or take longer |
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
| 5 Insurance and billing | 32 places | 139 | 18 % |
| 6 Running the office | 56 places | 227 | 29 % |
| 7 Specialties | 31 places | 147 | 19 % |
| **All** | | **776** | **100 %** |

New features that come meanwhile aren't in it.

So the front desk and the operatory work with about a third of the whole. Phase 6 is the largest and the one the setup page builder makes
smaller.

## Related

[design.md](design.md) · [helper.md](helper.md) · [ui.md](ui.md) · [parity.md](parity.md) · [decisions.md](decisions.md) · [obstacles.md](obstacles.md)
