# Obstacles

**What this is.** What can go wrong with the Open PMS web app, how one notices early, which ways around there are, and which one is taken. And
the [spikes](#spikes): small try-outs that answer a question before much is built on it.

**Status.** 2026-12-31. Spikes 2, 5 and 6 are done; nothing else was tried yet.

*Likely*: how likely it is that it costs us something. *Bad*: how much. Both low, middle, high.

| | Obstacle | Likely | Bad | Way taken |
|---|---|---|---|---|
| 1 | [The size: an app half done for years](#1-the-size-an-app-half-done-for-years) | high | high | Phases that are useful alone; setup pages from descriptions |
| 2 | [Devices and local programs](#2-devices-and-local-programs) | high | high | A helper for sensors only; the server scans and prints |
| 3 | [Parity while the Windows app changes](#3-parity-while-the-windows-app-changes) | high | middle | Always into both, rules in the API, a script |
| 4 | [Security of a web app with health data](#4-security-of-a-web-app-with-health-data) | middle | high | Small target, office network, outside review |
| 5 | [X-rays: quality, size, speed](#5-x-rays-quality-size-speed) | middle | high | Small first, then every pixel |
| 6 | [Paper that matches](#6-paper-that-matches) | high | middle | PDF on the server |
| 7 | [Learning curve](#7-learning-curve) | middle | high | Old names and places, the owner's test |
| 8 | [Sign-in and rights on shared computers](#8-sign-in-and-rights-on-shared-computers) | middle | high | Two kinds of workstation |
| 9 | [Both apps on the same data](#9-both-apps-on-the-same-data) | middle | middle | One API, versions of records |
| 10 | [Operations shaped for the Windows app](#10-operations-shaped-for-the-windows-app) | middle | middle | Screen reads, parts, few additions |
| 11 | [Appointment book: many columns, dragging](#11-appointment-book-many-columns-dragging) | middle | middle | Page elements; tried, fast enough |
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
A phase in which people work isn't called done before it has been worked with for two weeks.

## 2. Devices and local programs

A page can't reach an X-ray sensor, a scanner, a second printer or another program. Each program installed on a computer has to be paired, updated and
explained.

**Noticed early by:** spikes 4 and 8; a list of each practice's devices before phases 2 and 4.

| Way | For | Against |
|---|---|---|
| One helper for everything | One answer for all devices | On nearly every desk; large |
| A bought product ("web TWAIN") | Quick | Also a program on each computer, with a door on `localhost`; costs; closed |
| The page calls a program of ours on the same computer | Quick | Browser rules, permission questions, an open door |
| **Scanners and printers in the network through the web server; a helper that calls out only where there is a sensor** | Most computers need nothing but a browser | Scanners must speak eSCL, label printers must be in the network |
| Keep these jobs in the Windows app for good | No work | The Windows app never goes |

**What can still hurt**

| | Way |
|---|---|
| A sensor whose software exists only for 32 bit | The helper starts a small 32-bit part for it ([helper.md](helper.md#drivers-of-32-bit)) |
| A sensor that doesn't keep to TWAIN | It is named in the list of devices and stays with the Windows app until its way is known |
| A practice's scanner is on USB, or speaks only WSD | Not supported. Its own program saves a file, which is uploaded; or the camera. The guide says before the start which words to look for when buying one |
| A scanner promises more than it does (both sides, feeder) | What it says it can't do isn't offered; the first scan shows the rest |
| A label printer on USB | Print dialog, or that computer's default printer |

## 3. Parity while the Windows app changes

The goal moves: the Windows app gets new windows and rules while this one is built.

**Noticed early by:** `tools/inventory.py` and `tools/parity.py`, run each week: they name new windows, entries and operations without a place.

| Way | For | Against |
|---|---|---|
| Freeze the Windows app | The goal stands still | The practice waits |
| By area: new things go where the area lives | Done once | The programs drift apart, people need both |
| **Always into both** (the owner, 2026-12-31) | Always equal | Screens made twice |

What makes it bearable: one description, rules in the API, and a list that shows what one program lacks
([decisions.md](decisions.md#18-new-features-while-both-exist)).

**What can still hurt:** new things are added faster than old ones are built. Then the open size in [parity.md](parity.md#by-phase-and-size) grows from
week to week. That is a number to show the owner, who decides whether to add less or to wait longer.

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

**No key exchange here withstands a quantum computer of the future.** ring, the library for the mathematics of HTTPS, has none
([decisions.md](decisions.md#building-blocks)). Somebody who records the traffic today could read it then. In the office's own network and its VPN that is accepted for now (2026-12-31).
**It is decided again before a practice opens the app to anything but office and VPN.**

## 5. X-rays: quality, size, speed

Dentists decide from these pictures. A picture that is a little wrong is worse than none.

**Noticed early by:** a set of test images, drawn by both apps and compared point by point.

| Way | For | Against |
|---|---|---|
| Everything in full, always | Exact | Slow for series, heavy on tablets |
| Compressed like photos | Fast | Loses what may matter |
| **Small for the overview, full and lossless to read, with a word until it is there** | Fast and exact | Two paths to test |

**Tried** (spike 2, 2026-12-31): 16-bit X-rays are right in a browser, and fast enough even without a graphics card. Ten made-up images through eleven windows
each gave the same gray as the Windows app's formulas in all of 253 million points. Drawn in software, the worst case, an intraoral image of 16 bits stood 0.11 seconds
after the request and a panoramic one 0.21, without a network between; a change of brightness took 33 and 51 ms. Numbers, and what they don't cover:
[image-viewer.md](image-viewer.md#trying-and-measuring).

**What can still hurt**

- **Real devices.** No tablet and no real graphics card was there. In software, in the size of a tablet, the slider ran at 34 frames a second with an intraoral image and 23 with a panoramic one. Before phase 4
  is called done, `trial/` is opened on a tablet and an office computer.
- **The Windows app itself** beside it: its formulas were compared, not its screen.
- **Negatives** (MONOCHROME1) are shown as they are stored, and the page says so. Whether they are to be turned into positives is still to be decided, for both apps together.
- **A device without WebGL 2.** The page says so and shows nothing. Plain JavaScript would be fast enough as a second way; it is built when such a device turns up.
- Uncalibrated screens, which is so today; memory on tablets (about 7 MB of textures for an intraoral image, 14 for a panoramic one), so only a few full images are held at a time.

## 6. Paper that matches

Claim forms have boxes, labels have edges, practices have designed their own forms.

**Noticed early by:** spike 3; a comparison of both apps' PDFs for each kind of paper.

| Way | For | Against |
|---|---|---|
| Print the page | No work | Nothing is where it should be |
| **PDF on the server from the filled layout** | Exact, the same everywhere | Fonts and line breaks must be made to fit |
| PDF by the API | One for all clients | Work elsewhere first |

**What can still hurt:** line breaks. A word more on a line moves the rest. So the letter widths must be equal, and the rule for breaking lines is taken
from the Windows app and tested with long texts.

**The print dialog** each time is felt at a busy front desk. It goes away with a policy of the browser for the computer's default printer, and with
printers in the network that the web server prints to ([design.md](design.md#10-printing-and-pdf)). Both are tried in spike 8. What stays: a second
printer on USB.

## 7. Learning curve

Staff know their screens by heart. A better screen that is different is worse for some weeks.

**Noticed early by:** the owner's test at the end of each phase, and where the owner stopped to look ([plan.md](plan.md#the-test-with-the-owner)); counted steps of the five everyday tasks; searches that found nothing (only the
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

**Noticed early by:** [spike 5](#what-spike-5-showed-2026-12-31), done; the speed test with a full day.

| Way | For | Against |
|---|---|---|
| A ready calendar | Quick start | None knows operatories, time patterns, blockouts, pinboard |
| A canvas | Always fast | Text, focus and reading out by hand |
| **Page elements, only those in view** | Readable, testable | Must be measured |

**What can still hurt:** live changes while somebody drags (they wait until the drop), and touch, where dragging and scrolling are the same movement
(long press first).

## 12. Tooth chart

It is recognized in a second by those who know it. A chart on which teeth, numbers or colors stand elsewhere won't be trusted. Its look is its own since 2027-01-01
([decisions](decisions.md#14-tooth-chart)); what stands where isn't.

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
| **Open pages stay readable, typed text stays, a copy of the schedule on the server, paper each evening** | Covers what an office needs for an hour | No new saves |

Web server and API on one computer fail together. So what helps in the worst case is paper, and the Windows app's copy as long as that is installed.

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

Signing with the finger, a pen or a mouse works in every browser. A pad on USB would need the helper, later if at all.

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
| May code and tooth models from the Windows app be used here? | Yes: this repository is under AGPL-3.0-or-later, and its `NOTICE` names each part ([decisions.md](decisions.md#21-license)) |
| May each library be used? | A list with licenses, checked in the build; what isn't on the list stops it |
| Names and texts of procedure codes | Belong to their owner. The repository and its tests have none; they come from the practice's own data |
| Windows fonts on a Linux server | Not shipped; free ones with equal widths |
| What may the image viewer do? | What the Windows app's viewer does, and no more: store and show. Findings of other services are shown as theirs. The owner, 2026-12-31: questions of medical devices don't hold up phase 4 |
| Privacy rules (HIPAA) | The app gives what a practice needs for it: own accounts, audit trail, log-off, encryption on the way. The practice's own duties stay its own |

**Noticed early by:** the check in the build.

## 19. Support and updates at other practices

Practices differ: certificates, old tablets, no directory, a server in a closet.

**Noticed early by:** a clean install on an empty computer in every release, done only from the guide.

| Way | For | Against |
|---|---|---|
| We host it for all | One place | Everybody's data with us; another business |
| Containers | Same everywhere | One more thing a small practice must know |
| **One program file, `openpms-web check`, a guide that is tested** | Little to go wrong | Linux knowledge still needed once. Built: [packaging](../packaging/INSTALL.md) |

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
| **3** | Does our paper match? | One statement, one claim form, one label, laid over the Windows app's: nothing off by more than half a millimeter; same line breaks | A command that makes three PDFs. Size M | Phase 2 |
| **4** | Can the helper take an X-ray? | From a click in the page to an image filed in the trial server, with one sensor source: first the TWAIN Working Group's sample source, later one real sensor; stopping anything in the middle loses nothing | The helper with its one job. Size M | Phase 4 |
| **6** | Does the tooth chart look the same? | The Windows app's models in the browser; five made-up mouths side by side; under 50 ms for a change | One page. Size M | Phase 3 |
| **7** | Is a signature valid in both apps? | Signed here and checked there, both ways, with notes that have line breaks and special characters | One page with a box, on the trial server. Size S | Phase 3 |

| **8** | Do scanning and printing work with nothing on the computer? | Ten sheets, both sides, from a scanner in the network by its address, over HTTPS with its own certificate; a PDF printed from Chrome and Edge without the dialog; a label on a printer in the network, its size right | A command that scans and prints, and one page. Size S | Phase 2 |

**Order:** 3 and 8 first, as they are needed for the first phase in which people work; 6, 7. Spike 4 runs
beside them, as the owner has asked for the helper and it depends on no other part.
What a spike shows is written into this file, and the question is taken out: spike 2 is in [section 5](#5-x-rays-quality-size-speed).

### What spike 1 showed (2026-12-31)

**The browsers sign in with the Windows account, without typing. Not tried yet: a Windows computer in a real domain.**

Tried on a computer of GitHub's with Linux, in a made-up domain (Samba) that is built anew for each run: `tools/test-domain/run.sh`, run by the workflow "Sign-in" whenever this part
changes.

| | |
|---|---|
| curl, Chrome, Edge, Firefox | Each is let in with its ticket (AES), on a port with HTTP/2 and on one with HTTP/1.1 alone |
| No ticket, NTLM, a broken ticket | Nobody is let in; the form can follow |
| A clock that is ten minutes off | Refused, and the page can say that it is the clock |
| Name and password over LDAPS | Right, wrong, must be changed, switched off, locked, a server with a foreign certificate, a directory that is away: each is told apart. A wrong password counts once |

What it means for the app:

- **HTTP/1.1 must stay switched on beside HTTP/2.** All three browsers ask over HTTP/2, and then send the ticket over HTTP/1.1. They do that by themselves, and one sees nothing of it.
- **Each browser must be told once, by the practice's policies, that it may show the Windows account to this address**: `AuthServerAllowlist` for Chrome and Edge,
  `Authentication`, `SPNEGO` for Firefox. Otherwise it shows nothing, and the form comes.
- On Linux, Chrome and Edge showed the ticket only from the second start of a profile on. Windows uses another way to the tickets, where this isn't expected.
- A directory can say yes for somebody else than the one it was asked about. So it is asked afterwards for whom it said yes.

**Open, to be tried before the first practice:** Windows with Chrome and Edge in a real domain, with the policies set there; what Chrome and Edge do on a Windows computer that has no
policy (a window of their own for name and password is expected, so the page asks by itself only where it has worked before); Active Directory itself in place of Samba.

### What spike 3 showed so far (2026-12-31): paper, measured against the source

**A statement, a claim form and a label come out at the places that the Windows app's source gives. Nothing was laid over a page printed on Windows
yet,** so whether our paper matches is still open.

[`crates/paper`](../crates/paper) draws them with Typst. `cargo run -p paper --example three_papers` makes the three PDFs, all with made-up content.

- **The reference is the Windows app's print,** not its PDF button.
- **Tried:** the places in the PDFs are read back and compared with numbers worked out by hand from the source: fields, lines, rows of tables, the
  place where a page ends. A long description breaks in its column; what grows moves what stands below; a table of 2,000 rows and a text over many
  pages lose nothing. Letters with accents can be read back from the PDF. Nothing in a text is taken as a command of Typst. A letter that no font has
  is named, and the paper refused.
- **Microsoft Sans Serif has no free font of the same widths.** Every table and label uses it. For now Liberation Sans stands in, with the line heights
  of the real font. So lines stand where they should, but right edges and line breaks can differ from Windows until the real font is there.
- **Not tried:** a comparison with pages printed on Windows, the half millimeter above all; how Windows breaks lines at tabs and hyphens; any printer.
- **Not built:** colored backgrounds of rows, feet of tables, other fonts for scripts that a font
  lacks, text from right to left.
- **Still to do for this spike:** the same three papers printed by the Windows app with the same content, laid over ours.

### What spike 5 showed (2026-12-31)

**Page elements are fast enough for the appointment book. The function keys can be used.**

Measured in Chromium 159 on Linux, without the graphics card, on a processor of 2020 (8 cores, 2.9 GHz) that had much other work. "4 times slower" is the browser's own brake. Each
appointment had its name and up to eight lines, its stripe of times and color, and overlapping ones stood side by side.

| | Goal | 30 columns, 400 appointments | The same, 4 times slower | 12 columns, 150 appointments, 4 times slower |
|---|---|---|---|---|
| Another day, drawn whole | 150 ms, at most 300 | 87 to 146 ms | 298 to 446 ms | 125 to 149 ms |
| A colleague's change, drawn | | 7 to 9 ms | 27 to 60 ms | 18 to 27 ms |
| Dragging | 60 frames a second, never below 30 | 60 | 36 to 39 | 61 |
| After letting go | | 17 ms | 44 to 49 ms | 28 ms |

- The time the API needs comes on top for another day. So the largest book on a slow computer misses the goal of 300 ms; an ordinary one does not.
- How it must be built: the appointment stays where it is, and a copy of its picture moves without React; each column is drawn only when one of its own appointments has changed, so one
  change draws 1 to 6 boxes of 400; appointments that didn't change must stay the same objects in memory.
- Not tried: an ordinary office computer with Windows, a tablet, dragging by touch, Edge, Firefox.

**Keys,** pressed for real in the same browser, on Linux:

| | A page in a tab | The page installed as an app, or opened in a window of its own |
|---|---|---|
| `F1` to `F12`, `Ctrl` with P, F, S, O, K, D, H, J, G, E, R, U and 1 to 9, `Alt` with letters and the left arrow | The page gets them, and can keep the browser from acting | The same |
| `Ctrl+N`, `Ctrl+T`, `Ctrl+W`, `Ctrl+Tab` | The browser keeps them | The page gets them |

So `F1` to `F12` can be the views, as in the Windows app. Keys that only an installed app gets are not used, as the keys would differ from computer to computer. `Ctrl+R` is left to the
browser on purpose. Windows itself keeps some keys (`Alt+F4`, those with the Windows key); that and Edge are looked at with the first slice.

### What spike 6 showed (2026-12-31)

**The tooth chart looks the same, drawn by the browser without a library.**

- Looked at in Chromium on Linux with an Intel graphics processor, beside the picture of the chart in the Windows app's documents: no difference seen in teeth, colors, lines and
  numbers. Five made-up mouths are drawn; a click finds the right tooth and surface; when the graphics processor is taken away, the same is said in words, and the chart comes back
  with it.
- The chart's own work for a change is under 1 ms. The whole change, waiting for the graphics processor included, took about 50 ms in the middle and up to 455 ms, on a computer that
  was compiling and with six charts on one page. **The goal of 50 ms is not shown yet**; it is measured again on a quiet computer.
- Not compared with a picture of the Windows app: implants, pontics, moved and unerupted teeth, orthodontics. They follow from its source alone, and a dentist should judge them.
- Not tried: touch, Safari, a screen reader, zoom. Not built: the perio chart in pictures, and the tools that draw on the chart.
- The room that is made for primary tooth L beside 21 is given to L; the Windows app moves J.

### What spike 8 showed so far (2026-12-31): scanning, against a stand-in

**The code for scanning stands and holds against a scanner that behaves badly. No real scanner was asked yet,** so the question is still open.

[`crates/scanning`](../crates/scanning) asks one scanner, by its address, over HTTP or HTTPS. It was tried only against a stand-in: a small server in
the tests, on the same computer, which says what a test tells it.

- **Tried:** ten sheets, both sides, in the right order; the glass; over HTTPS (TLS 1.2 and 1.3) with a certificate of its own that is expired and
  has another name; a scanner that is busy, warms up, has no paper, a jam or an open cover; one that is cancelled in the middle.
- **Tried, and refused or ended in time:** another certificate, and the right one from somebody without its key; answers without end, too large, broken
  off or silent; XML that isn't any, is too deep or brings its own entities; redirects; pages that aren't pictures. Every job is ended at the scanner,
  also when nobody waits for it any more.
- **Where the protocol is known from:** the source of [sane-airscan](https://github.com/alexpevzner/sane-airscan), which is tried with many devices.
  The specification can be had only by accepting a license and was not read. What neither shows is marked "not verified" in the code.
- **Not tried:** any real scanner. So not known: whether scanners can speak TLS 1.2 or later with a certificate that is accepted here (older ones may
  not), whether and how they ask for a name and password, whether the limits of time and size fit, and whether both sides really come.
- **Still to do for this spike:** ten sheets on a real scanner, with `cargo run -p scanning --example scan`; a PDF printed without the dialog; a label on a
  printer in the network.

## Related

[design.md](design.md) · [image-viewer.md](image-viewer.md) · [helper.md](helper.md) · [ui.md](ui.md) · [parity.md](parity.md) · [plan.md](plan.md) · [decisions.md](decisions.md)
