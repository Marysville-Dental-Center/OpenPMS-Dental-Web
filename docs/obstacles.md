# Obstacles

**What this is.** What can go wrong with the Open PMS web app, how one notices early, which ways around there are, and which one is taken. And
the [spikes](#spikes): small try-outs that answer a question before much is built on it.

**Status.** 2026-12-31, before anything is built.

*Likely*: how likely it is that it costs us something. *Bad*: how much. Both low, middle, high.

| | Obstacle | Likely | Bad | Way taken |
|---|---|---|---|---|
| 1 | [The size: an app half done for years](#1-the-size-an-app-half-done-for-years) | high | high | Phases that are useful alone; setup pages from descriptions |
| 2 | [Devices and local programs](#2-devices-and-local-programs) | high | high | A helper that calls out |
| 3 | [Parity while the Windows app changes](#3-parity-while-the-windows-app-changes) | high | middle | A script, and a rule by area |
| 4 | [Security of a web app with health data](#4-security-of-a-web-app-with-health-data) | middle | high | Small target, office network, outside review |
| 5 | [X-rays: quality, size, speed](#5-x-rays-quality-size-speed) | middle | high | Small first, then every pixel |
| 6 | [Paper that matches](#6-paper-that-matches) | high | middle | PDF on the server |
| 7 | [Learning curve](#7-learning-curve) | middle | high | Old names and places, tests with people |
| 8 | [Sign-in and rights on shared computers](#8-sign-in-and-rights-on-shared-computers) | middle | high | Two kinds of workstation |
| 9 | [Both apps on the same data](#9-both-apps-on-the-same-data) | middle | middle | One API, versions of records |
| 10 | [Operations shaped for the Windows app](#10-operations-shaped-for-the-windows-app) | middle | middle | Screen reads, parts, few additions |
| 11 | [Appointment book: many columns, dragging](#11-appointment-book-many-columns-dragging) | middle | middle | Page elements, spike first |
| 12 | [Tooth chart](#12-tooth-chart) | middle | middle | The same models in WebGL |
| 13 | [Server or network away](#13-server-or-network-away) | middle | high | Copies of the schedule |
| 14 | [Browsers: differences, updates, leaks](#14-browsers-differences-updates-leaks) | high | middle | Few browsers, settings for a practice |
| 15 | [Signatures](#15-signatures) | middle | high | The API's key, tested against the Windows app |
| 16 | [Card payments](#16-card-payments) | middle | high | Never a card number in our page |
| 17 | [Accessibility](#17-accessibility) | middle | middle | In the shared parts from the first day |
| 18 | [Licenses and rules for health software](#18-licenses-and-rules-for-health-software) | low | high | AGPL, a list, a question to someone who knows |
| 19 | [Support and updates at other practices](#19-support-and-updates-at-other-practices) | middle | middle | One file, one check command |
| 20 | [Testing something this large](#20-testing-something-this-large) | high | middle | Comparison with the Windows app on the same data |
| 21 | [Few hands, many helpers](#21-few-hands-many-helpers) | high | middle | Modules that don't touch, shared parts first |

## 1. The size: an app half done for years

Almost a thousand windows need a place ([parity.md](parity.md#totals)). The danger isn't that it can't be built. It is an app that is never
enough to work with, while the Windows app has to be kept as well.

**Noticed early by:** nobody in the office opens it in a normal week; places "first seen" grow faster than places "complete".

| Way | For | Against |
|---|---|---|
| Finish everything, then move | No time with two apps | The longest time without use |
| Only the most used part, never parity | Soon done | Not what was asked; two apps forever |
| **Phases by person's day: each one lets a group of people work a whole day in the web app** | Use from phase 2 on; one can stop after any phase and still have something | Some things come late |

**Also:** setup and lists are about a third of all windows and nearly all alike, so one kind of page described by a few lines covers most of them
([decisions.md](decisions.md#16-setup-pages)). Setup is rarely used: until phase 6 it stays in the Windows app without hurting anybody's day.
A phase isn't called done before its people have worked with it for two weeks.

## 2. Devices and local programs

Sensors, scanners, label printers, card terminals and other programs can't be reached from a page.

**Noticed early by:** spike 4; a list of each practice's devices before phase 4.

| Way | For | Against |
|---|---|---|
| The page calls a program on the same computer | Quick | Browser rules, permission questions, an open door |
| A desktop program around the page | Full access | A second Windows app |
| **A helper that calls out to the web server** | Every browser, no door, prints for tablets too | Pairing; images take the way over the server |
| Keep these jobs in the Windows app for good | No work | The Windows app never goes |

**What can still hurt:** a device whose software exists only for the Windows app's way of working; drivers for 32 bit only. The helper then starts a
small 32-bit part of its own for that device. What can't be made to work is named in the list of devices and stays with the Windows app.

## 3. Parity while the Windows app changes

The goal moves: the Windows app gets new windows and rules while this one is built.

**Noticed early by:** `tools/inventory.py` and `tools/parity.py`, run each week: they name new windows, entries and operations without a place.

| Way | For | Against |
|---|---|---|
| Freeze the Windows app | The goal stands still | The practice waits |
| Follow everything at once | Always equal | Double work |
| **By area: new things go where the area lives** | Done once | Needs discipline |

Rules (estimates, aging, statuses) don't drift, because both apps ask the API for them. Only what a screen shows can differ.

## 4. Security of a web app with health data

One address now opens what needed a program and a computer before.

**Noticed early by:** tests that try forged requests, foreign sessions, other people's records; checks of every dependency; a review from outside
before the first real use.

| Way | For | Against |
|---|---|---|
| Rely on the office network | Nothing to do | One infected computer is enough |
| **Build as if it were on the internet, run it only inside** | Two walls | More work at the start |
| Put a ready access product in front | Second factor, logs | Cost, one more system; fits some practices and can be added |

The worst case is the web server taken over while people are signed in. Against it: no access to the database, no tokens on disk, one certificate to
withdraw, the API's own checks, limits and audit for each request.

## 5. X-rays: quality, size, speed

Dentists decide from these pictures. A picture that is a little wrong is worse than none.

**Noticed early by:** spike 2; a set of test images, drawn by both apps and compared point by point.

| Way | For | Against |
|---|---|---|
| Everything in full, always | Exact | Slow for series, heavy on tablets |
| Compressed like photos | Fast | Loses what may matter |
| **Small for the overview, full and lossless to read, with a word until it is there** | Fast and exact | Two paths to test |

**What can still hurt:** 16-bit images on weak graphics cards (then the web server prepares them in 8 bit for the chosen brightness range and the page
says so); uncalibrated screens, which is so today; memory on tablets, so only a few full images are held at a time.

## 6. Paper that matches

Claim forms have boxes, labels have edges, practices have designed their own forms.

**Noticed early by:** spike 3; a comparison of both apps' PDFs for each kind of paper.

| Way | For | Against |
|---|---|---|
| Print the page | No work | Nothing is where it should be |
| **PDF on the server from the filled layout** | Exact, the same everywhere | Fonts and line breaks must be made to fit |
| PDF by the API | One for all clients | Work elsewhere first |

**What can still hurt:** line breaks. A word more on a line moves the rest. So the letter widths must be equal, and the rule for breaking lines is taken
from the Windows app and tested with long texts. Without a helper there is a print dialog each time, which is felt at a busy front desk.

## 7. Learning curve

Staff know their screens by heart. A better screen that is different is worse for some weeks.

**Noticed early by:** the test with people at the end of each phase; counted steps of the five everyday tasks; searches that found nothing (only the
count of them, and the words only if they are names of pages).

| Way | For | Against |
|---|---|---|
| Copy the windows | Nothing to learn | Not what the owner wants; slow on the web |
| Training | Helps all | Costs time in each practice, again for each new person |
| **Old names, places, colors and keys; old names in the search; "where was this?"** | One can start at once | Limits the design |

**What can still hurt:** people who work with both apps in the same hour. So each area should be complete before it is recommended.

## 8. Sign-in and rights on shared computers

An operatory has one computer and four people. Nobody types a password twenty times a day; somebody will leave it signed in.

**Noticed early by:** the audit trail shows one person doing everything in a room.

| Way | For | Against |
|---|---|---|
| One account for the room | Easy | Nobody knows who did what. Not acceptable |
| Password at each change | Clear | Hated, so it will be avoided |
| **Names or badge, then the password; the screen covered after a short time; each person's last page comes back** | Clear and bearable | A password is still typed |
| Windows Hello or a security key for coming back within the day | A finger instead of a password | Needs devices; a second way in must be thought through. Kept as a later step, as it would change the rule "Windows accounts only" |

A second danger is a tab that belongs to somebody else. The server refuses it ([design.md](design.md#33-several-people-at-one-computer)).

## 9. Both apps on the same data

For a long time people work with both at once.

**Noticed early by:** the same task in both apps in the tests; the count of refused saves.

| Way | For | Against |
|---|---|---|
| Lock records while somebody edits | No conflicts | Forgotten locks stop the office |
| Last one wins | Simple | Work is lost unseen. Not acceptable |
| **Versions of records, and a clear picture of both changes** | Nothing is lost | Now and then somebody enters something again |

Both apps save through the same API, so the checks are the same, and each sees the other's changes through events.

## 10. Operations shaped for the Windows app

The API's screen reads were made for windows. A page that puts five windows together could need five requests, or get much it doesn't show.

**Noticed early by:** the speed tests count requests for each page; more than three to show a page is a fault.

| Way | For | Against |
|---|---|---|
| The web server puts answers together | Fast for the page | A second place with knowledge of the data |
| A new operation for each page | Perfect fit | The API grows without end |
| **`Parts` of the reads that exist; sections load when they are opened; small additions to existing operations** | Few changes for all | Some sections appear a moment later |

The design found 6 small additions and no new operation with rules of its own ([parity.md](parity.md#operations-that-are-missing)). That will not
be all: each page's design checks again.

## 11. Appointment book: many columns, dragging

It is open all day, on large screens, and every stutter is felt.

**Noticed early by:** spike 5; the speed test with a full day.

| Way | For | Against |
|---|---|---|
| A ready calendar | Quick start | None knows operatories, time patterns, blockouts, pinboard |
| A canvas | Always fast | Text, focus and reading out by hand |
| **Page elements, only those in view** | Readable, testable | Must be measured |

**What can still hurt:** live changes while somebody drags (they wait until the drop), and touch, where dragging and scrolling are the same movement
(long press first).

## 12. Tooth chart

It is recognized in a second by those who know it. A chart that looks foreign won't be trusted.

**Noticed early by:** spike 6; pictures of 30 made-up mouths from both apps side by side, judged by a dentist.

| Way | For | Against |
|---|---|---|
| Flat drawing only | Simple, prints well | Another look |
| **The Windows app's tooth models in WebGL, flat as the second choice** | The same look | More work: implants, missing and primary teeth, movements, text |
| Pictures from the server | The same everywhere | Each click waits |

The real work isn't the drawing but the rules for what is drawn on what. They are built and tested apart from it.

## 13. Server or network away

The Windows app has the same dependence on the API. But a web page can't even be opened without its server.

**Noticed early by:** tests that pull the plug while somebody types.

| Way | For | Against |
|---|---|---|
| A second server | Goes on by itself | Cost and care; the database is still one |
| Work offline in the browser | No dependence | Patient data in each browser, conflicts afterwards |
| **Open pages stay readable, typed text stays, copies of the schedule on server and helper, paper** | Covers what an office needs for an hour | No new saves |

Web server and API on one computer fail together. So the copy that helps in the worst case is the helper's, and paper.

## 14. Browsers: differences, updates, leaks

Browsers change every month without asking, and they try to help: they remember what was typed, check spelling in the cloud, translate, sync
history between computers.

**Noticed early by:** the tests run each week on the coming versions of Chrome, Edge and Firefox too; a test looks into storage and history
after a visit.

| Way | For | Against |
|---|---|---|
| Support all browsers | Nobody is left out | Each page costs more |
| Only Chrome | Simple | No Macs or iPads without care |
| **Two in full, two without devices; only what has been in all browsers for a while** | Covers nearly all | Two engines more to test |

Against leaks: fields say that they aren't to be remembered, pages that they aren't to be translated, titles and addresses carry no names, and the
setup guide has a list of browser settings that a practice's administrator sets for all computers. What the page can't prevent (an extension that
reads every page) is said plainly in that guide.

## 15. Signatures

Signed notes, treatment plans and forms must stay valid in both apps. The signature is kept together with a mark of the signed text.

**Noticed early by:** spike 7: signed here, checked there, and the other way round.

| Way | For | Against |
|---|---|---|
| Keep a picture of the signature only | Easy | Nobody can tell whether the text was changed afterwards |
| **The same form as today, with the key from the API (`getProcedureNoteSignatureKey` and its sisters)** | Valid in both apps | Must be exact to the letter, also for line ends and blanks |

Signing with the finger, a pen or a mouse works in every browser; the pad on USB needs the helper.

## 16. Card payments

**Noticed early by:** a look at each processor before phase 5.

| Way | For | Against |
|---|---|---|
| A field for the card number in our page | Looks simple | The practice's whole web app falls under the card industry's strictest rules. **Not done** |
| **The processor's own page or terminal, through the API** | Card data never touches our page or server | Each processor looks different |
| The terminal's program on the computer, through the helper | Works with what is there | Per processor; later |

An answer that doesn't come must never lead to a second charge. The API has this settled ("in doubt", with a way to look it up), and the page only
shows it.

## 17. Accessibility

A dense screen for experts and a screen for everybody pull apart. Repairing it at the end is the most expensive way.

**Noticed early by:** axe-core on every page in every test run; one day a phase with the keyboard only.

| Way | For | Against |
|---|---|---|
| At the end | Quick now | Expensive, never complete |
| **In the shared parts from the first day, with densities to choose** | Each page gets most of it for nothing | The shared parts take longer |

The appointment book and the chart get a list beside the picture that says the same.

## 18. Licenses and rules for health software

| Question | Way |
|---|---|
| May code and tooth models from the Windows app be used here? | Yes, if this repository is under AGPL-3.0-or-later, with a `NOTICE` ([decisions.md](decisions.md#21-license)) |
| May each library be used? | A list with licenses, checked in the build; what isn't on the list stops it |
| Names and texts of procedure codes | Belong to their owner. The repository and its tests have none; they come from the practice's own data |
| Windows fonts on a Linux server | Not shipped; free ones with equal widths |
| Is a program that shows X-rays a medical device? | In the United States, programs that only store and show images are treated differently from ones that help to find disease. **To be confirmed by someone who knows** before the app is offered to other practices. Until then the viewer does what the Windows app's viewer does and no more; findings of other services are shown as theirs |
| Privacy rules (HIPAA) | The app gives what a practice needs for it: own accounts, audit trail, log-off, encryption on the way. The practice's own duties stay its own |

**Noticed early by:** the check in the build; the question asked before phase 4.

## 19. Support and updates at other practices

Practices differ: certificates, old tablets, no directory, a server in a closet.

**Noticed early by:** a clean install on an empty computer in every release, done only from the guide.

| Way | For | Against |
|---|---|---|
| We host it for all | One place | Everybody's data with us; another business |
| Containers | Same everywhere | One more thing a small practice must know |
| **One program file, `openpms-web check`, a guide that is tested** | Little to go wrong | Linux knowledge still needed once |

- **A practice without a directory of Windows accounts** can't sign anybody in. That is a rule of the whole system, not of this app, and is said at
  the top of the guide.
- **The certificate** is where most first installs fail. `check` tests it from the point of view of the office's computers and says which step is
  missing.
- Web app and API of different age: [design.md](design.md#17-installing-and-updating).

## 20. Testing something this large

**Noticed early by:** faults found by people that no test had seen, counted by area.

| Way | For | Against |
|---|---|---|
| By hand before each release | Sees everything | Weeks each time |
| Only small automatic tests | Fast | Don't see whether it is *right* |
| **The same task in both apps on the same made-up practice, then compare records and audit lines; small tests for rules; a few whole journeys** | "Right" has a measure | Needs the trial server and the Windows app in one place |

The comparison is worth most for money, claims, and the chart. It needs made-up data with enough odd cases; each fault found adds one.

## 21. Few hands, many helpers

Much of the work can be done side by side by several people or AI helpers. They then meet in the same files, or build the same button five times.

**Noticed early by:** changes that touch another module's folder; two parts in `ui` that do the same.

| Way | For | Against |
|---|---|---|
| One after the other | No meeting | Slow |
| All at once | Fast at first | Five styles, many collisions |
| **Shared parts first and alone; then one helper per module, with a fixed order of work for each page and a comparison at the end** | Fast where it can be | The first weeks show little |

How: [plan.md](plan.md#working-in-parallel).

## Spikes

A spike is a small try-out that is thrown away. Each answers one question. They come before the phase that depends on them.

| | Question | It proves | As small as | Before |
|---|---|---|---|---|
| **1** | Can people sign in with their Windows account without typing? | A ticket from Chrome, Edge and Firefox is accepted; without one the form comes; a wrong clock is explained; HTTP/2 doesn't get in the way | One page, a test domain of two virtual machines. Size S | Phase 0 ends |
| **2** | Are 16-bit X-rays fast and right in a browser? | Ten made-up images of all kinds look the same as in the Windows app, opened within a second, brightness moves without stutter, also on a tablet | One page with one image, no sign-in. Size M | Phase 3 ends |
| **3** | Does our paper match? | One statement, one claim form, one label, laid over the Windows app's: nothing off by more than half a millimeter; same line breaks | A command that makes three PDFs. Size M | Phase 2 |
| **4** | Can the helper take an image? | From a click in the page to an image filed in the trial server, with two different TWAIN sources; pulling the cable loses nothing | One window-less program with one job. Size M | Phase 4 |
| **5** | Is an appointment book from page elements fast enough? | 30 columns, 400 appointments, dragging at 60 frames on an ordinary office computer; which function keys each browser gives us | One page with made-up data. Size S | Phase 1 |
| **6** | Does the tooth chart look the same? | The Windows app's models in the browser; five made-up mouths side by side; under 50 ms for a change | One page. Size M | Phase 3 |
| **7** | Is a signature valid in both apps? | Signed here and checked there, both ways, with notes that have line breaks and special characters | One page with a box, on the trial server. Size S | Phase 3 |

**Order:** 5 and 1 first, as the frame depends on them; 3 next, as it is needed for the first phase in which people work; 2, 6, 7; 4 last.
What a spike shows is written into this file, and the question is taken out.

## Related

[design.md](design.md) · [ui.md](ui.md) · [parity.md](parity.md) · [plan.md](plan.md) · [decisions.md](decisions.md)
