# Decisions

**What this is.** The choices behind the Open PMS web app: what was weighed, what speaks for and against, and what it costs to change one's
mind later. At the end stand the [questions for the owner](#open-questions-for-the-owner).

**Status.** 2026-12-31. *Owner* means the owner decided. *Proposed* means decided in this design and open to a word from the owner.

| | Decision | By |
|---|---|---|
| 1 | [Rust on the server, React in the browser](#1-rust-and-react) | Owner |
| 2 | [Parity is what one can do; the web app works like a web app](#2-parity-and-the-web-way) | Owner |
| 3 | [The browser talks only to the web server](#3-who-talks-to-the-api) | Proposed |
| 4 | [Requests are passed on as they are](#4-passing-on-or-an-own-interface) | Proposed |
| 5 | [A page that runs in the browser, not pages made on the server](#5-where-pages-are-made) | Proposed |
| 6 | [Building blocks](#building-blocks) | Proposed |
| 7 | [Sign-in with the Windows account, three ways](#7-sign-in) | Owner, ways proposed |
| 8 | [Sessions in memory only](#8-sessions) | Proposed |
| 9 | [A helper that calls out](#the-helper) | Proposed |
| 10 | [Copy of the schedule](#copy-of-the-schedule) | Proposed |
| 11 | [No saving while offline](#11-saving-while-offline) | Proposed |
| 12 | [Paper as PDF from the server](#paper) | Proposed |
| 13 | [X-rays: small first, then every pixel](#13-x-rays) | Proposed |
| 14 | [Tooth chart with the same models](#14-tooth-chart) | Proposed |
| 15 | [Appointment book from page elements](#15-appointment-book) | Proposed |
| 16 | [Setup pages from descriptions](#16-setup-pages) | Proposed |
| 17 | [Beside the Windows app, area by area](#17-how-it-comes-into-use) | Proposed |
| 18 | [New features while both apps exist](#18-new-features-while-both-exist) | Proposed |
| 19 | [Only in the office network at first](#19-reach) | Proposed |
| 20 | [Browsers](#20-browsers) | Proposed |
| 21 | [License](#21-license) | Proposed |
| 22 | [What isn't built](#22-what-isnt-built) | Proposed |

## 1. Rust and React

The owner, 2026-12-31: *"Build the web app version of openPMS. It should be parity with the windows app. This needs design. The public repo
already exists. Use it. Use rust and react. Maybe design and plan comprehensive."*

## 2. Parity and the web way

The owner, 2026-12-31: *"For the web app. It shouldn't just copy the windows screens as-is. It should navigates like a web app, but somebody
familiar with od can still easily find things and low learning curve."*

| Option | For | Against | Changing later |
|---|---|---|---|
| Copy each window | Nothing to learn; easy to check | Slow on the web, no addresses, windows upon windows, useless on a tablet | High: everything is built on it |
| A new design from scratch | Could be the nicest | Staff must learn anew; parity can't be checked | High |
| **Web ways, familiar names and places** | Works as people expect of a website; the old knowledge stays useful | Each window needs a thought about its new place | Small: places can be moved, as all are in one table |

What follows from it: [ui.md](ui.md). Every old name leads to the new place through the search.

## 3. Who talks to the API

| Option | For | Against | Changing later |
|---|---|---|---|
| The browser, directly | One program less | Tokens and a client certificate in the browser; a foreign script could take them; no place for PDFs and image sizes | High |
| **The web server, in the user's name** | Tokens never leave the server; one place to check and to switch off | A few milliseconds; the web server is a target | Small: the page's paths are the API's |

## 4. Passing on, or an own interface

| Option | For | Against | Changing later |
|---|---|---|---|
| An own interface for the page, written by hand | Each page gets exactly what it wants | A second specification to keep; rules creep into it | High |
| **The API's operations, passed on from a list** | One contract; types come from it; new operations need no work | The page must live with the API's shape | Small: a composed request can be added for one page |

If a page needs more than three requests to show, the first answer is a better operation in the API, which helps every client.

## 5. Where pages are made

| Option | For | Against | Changing later |
|---|---|---|---|
| On the server, in Rust | No large program in the browser | Dragging, charting, live changes need a program in the browser anyway; not React | High |
| On the server with a React framework (Next.js and others) | Fast first page for the public web | Needs Node.js as a third server; its strength, search engines and strangers, isn't needed here | High |
| **In the browser; the server sends files and data** | One simple server, feels like a program, works with live data | The first load is larger; held by splitting into modules | Medium |

## Building blocks

Few, widely used, looked after, and with licenses that fit. Versions are those of 2026-12-31 in the public registries (npm, crates.io).

| For | Chosen | Version, license | One reason | Instead of |
|---|---|---|---|---|
| Language | TypeScript | 7.1, Apache-2.0 | Finds wrong field names before anybody runs it | JavaScript |
| Pages | React | 19.3, MIT | Owner's choice | |
| Build | Vite | 8.4, MIT | The usual one for React without a framework | Webpack, own scripts |
| Addresses | TanStack Router | 1.172, MIT | Addresses and their filters are typed, and lists live in the address here | React Router 8.5, MIT: equal in most, filters less typed |
| Data from the API | TanStack Query | 5.109, MIT | Knows what is old, asks again, puts nothing on disk | Own code; Redux |
| State of the screen | React itself | | Little is left when data and address are elsewhere | Zustand 5.1, MIT, if it ever hurts |
| Types of the API | openapi-typescript | 7.13, MIT | Types only, no code in the page | Full generators: much code for 2,500 operations |
| Controls | React Aria Components | 1.23, Apache-2.0 | Keyboard, touch and screen readers done well, no look of its own | Base UI 1.10, MIT (fewer parts for dates and tables); MUI (a look of its own) |
| Tables | TanStack Table and Virtual | 9.3 and 3.15, MIT | The logic without a look, so one dense grid of our own | AG Grid: its free edition lacks things a practice needs, the other costs |
| Style | CSS modules, CSS variables | built in | Nothing to learn, nothing that runs in the browser, fits a strict security policy | Tailwind (MIT): fine too, but a second language in each line |
| Icons | Fluent UI System Icons | 1.1, MIT | The same pictures as in the Windows app | Lucide, ISC |
| Dates | Temporal with its polyfill | 1.0, MIT | Right with time zones; becomes part of the browser | date-fns, Luxon |
| Tooth chart | three.js | 0.188, MIT | The usual 3D library; loads the same models | Babylon.js; own WebGL |
| PDF on screen | PDF.js | 6.5, Apache-2.0 | The same viewer in every browser, no download bar | The browser's own |
| Tests | Vitest, Testing Library, Playwright, axe-core, MSW | 5.1, 16.3, 1.66, 4.14 (MPL-2.0), 3.0 | Each the usual one for its job | |
| Checks of style | Biome | 2.6, MIT or Apache-2.0 | One fast tool | ESLint with Prettier |
| Web server | axum on tokio | 0.8 and 1.55, MIT | The usual one in Rust, small, well kept | actix-web |
| HTTPS | rustls | 0.23, Apache-2.0, ISC or MIT | Safe language, client certificates | OpenSSL |
| To the API | hyper | 1.13, MIT | Streams without copying, and events | reqwest 0.13, MIT or Apache-2.0: a layer more |
| Kerberos | libgssapi over the system's library | 0.11, MIT | The system's proven Kerberos, not one of our own | A Rust Kerberos |
| Directory | ldap3 | 0.12, MIT or Apache-2.0 | The usual one | |
| Images | image; dicom-object; jpeg2k | 0.25, 0.10, 0.11, MIT or Apache-2.0 | Cover the formats that are stored | |
| PDF | Typst as a library | 0.15, Apache-2.0 | Text that flows and fields at fixed places from one tool | See [Paper](#paper) |

**Rules for adding one:** it does something we'd do worse; more than one person looks after it; the license fits AGPL-3.0-or-later; it is written
here with its reason. MPL-2.0 (axe-core) is used in tests only.

**Changing later:** controls and grid are behind our own parts in `web/src/ui`, so a change touches one folder. Router and data layer touch all
pages: these two are to be right from the start.

## 7. Sign-in

Fixed by the owner for all clients: staff sign in to their client, with Windows accounts only, and the client tells the API.

| Option | For | Against |
|---|---|---|
| Only a form with name and password | Simple, works everywhere | Typed many times a day |
| Only Kerberos | Nothing to type | Not on tablets, Macs, shared computers |
| **Kerberos first, the form as the other way, a badge to pick the name** | Each computer gets what fits | Two ways to test |
| An identity service of its own (OpenID Connect) | Standard, second factor possible | One more server for a small practice. Can be added as a fourth way when a practice has one |

**Changing later:** small. All ways end in the same step, "this is that Windows account".

## 8. Sessions

| Option | For | Against | Changing later |
|---|---|---|---|
| **In the web server's memory** | No token on any disk; nothing to clean up | A restart signs everybody out; one server only | Small: a store can be put behind it |
| In a store on disk | Restarts go unnoticed | Tokens on disk must be locked and deleted | |
| In the browser, encrypted (a token cookie) | No memory needed | Can't be taken back at once | High |

## The helper

**How page and devices meet**

| Option | For | Against | Changing later |
|---|---|---|---|
| The page calls a program on `localhost` | Common, quick to build | The browser asks for permission and its rules change ([Chrome's](https://developer.chrome.com/blog/local-network-access)); an open door on each computer; certificates for `localhost`; the tablet can't print at the desk | Medium |
| A browser extension with a program behind it | No open door | One extension for each browser and store; still a program to install | Medium |
| The page inside a desktop program (Tauri, Electron) | Full access to devices | A second Windows app to install and update; ordinary browsers still have no devices | High |
| The browser's own ways to USB and serial devices | Nothing to install | Only Chrome and Edge; sensors and scanners don't speak to them | |
| **A helper that calls out to the web server** | No open door, no permission, works with every browser; any browser can print at any desk | Images go through the server; needs pairing | Small: only the helper's connection |

**What it is written in**

| Option | For | Against |
|---|---|---|
| **Rust, all of it** | One language; small; no runtime to install; shares the protocol with the server | TWAIN is written anew |
| .NET, with the capture code of the Windows app | That code knows many scanners and sensors already | A second language and toolchain; a large installation |
| Rust, with the Windows app's capture as a program of its own behind it | Both strengths | Two programs to sign and update |

Chosen: Rust, and spike 4 decides. If TWAIN with the first two devices isn't solid within the spike, the third option is taken. The protocol
between page and helper is the same in all three, so the page doesn't notice.

## Copy of the schedule

What is at hand when the server is away. The Windows app keeps a locked copy on each computer, which only the same Windows user can open.

| Option | For | Against | Changing later |
|---|---|---|---|
| None, or paper only | Nothing to protect | The front desk is blind, or reads yesterday's paper | Small |
| **A: The web server keeps one** | Well protected; works on tablets too | Doesn't help when the network or this server is away | Small |
| In the browser's storage, encrypted | Works without the server, on any device | The key must lie beside it, as a browser has no safe place tied to the person; whoever uses that Windows account can open it; the browser may delete it at any time | Small |
| **B: The helper keeps one** | As safe as the Windows app's copy; works without the server | Only on Windows computers with the helper | Small |

Chosen: A in phase 2, B in phase 4, the Windows app's copy in between, and a printed day for the worst case.

## 11. Saving while offline

| Option | For | Against |
|---|---|---|
| Keep saves and send them later | Work goes on | Two truths about one account; a payment may be entered twice; conflicts come hours later to somebody else |
| **Nothing is saved; typed text stays on the screen** | What is saved is saved | Work waits |
| Only X-rays just taken are kept and filed later | A patient isn't exposed twice | Needs the helper |

Chosen: the second, with the third as its one exception. Changing later: possible for single things, such as a note.

## Paper

| Option | For | Against | Changing later |
|---|---|---|---|
| The browser prints the page | Nothing to build | Each browser prints differently; no exact places; no labels | Medium |
| A browser without a screen on the server makes the PDF | The page's own look | A whole browser on the server, heavy, with its security updates | Small |
| **Typst in the web server** | One file, exact places, good text, no extra program | Layouts must be translated into it; fonts have to fit | Small: behind one interface |
| The API makes all PDFs, as it does for statements | One drawing for every client | Work on the API side; each client waits for it | Small: statements are done so already |

Chosen: the third, and wherever the API has a PDF, the API's is used. If a second client needs the same drawing, it moves to the API.

## 13. X-rays

| Option | For | Against | Changing later |
|---|---|---|---|
| Always the full image | Simple | A full series is slow on a tablet | Small |
| Compressed images only | Fast | Not every pixel: not to be read from | |
| **Small pictures for the overview, every pixel for the opened one** | Fast and exact | Two paths | Small |
| A ready DICOM viewer (OHIF, Cornerstone) | Much is done | Made for hospitals and DICOM servers; most images here aren't DICOM; large | Medium |

## 14. Tooth chart

| Option | For | Against | Changing later |
|---|---|---|---|
| **three.js with the Windows app's models** | Looks the same; prints from the screen | Needs WebGL; 32 teeth have to draw fast | Medium: the rules of what is colored are apart |
| Flat drawing in SVG | Fast, easy to read out, prints well | Another look | Needed anyway as the second choice |
| Pictures made on the server | The same everywhere | Each click waits for the server | |

## 15. Appointment book

| Option | For | Against | Changing later |
|---|---|---|---|
| **Page elements** | Can be read out, tested, styled; dragging is well known | Could be slow with very many boxes | Medium: layout is worked out apart from drawing |
| A canvas | Fast with thousands of boxes | Everything else by hand: text, focus, reading out | |
| A ready calendar component | Quick start | None has operatories, blockouts, time patterns, pinboard; bending one costs more than building | High |

## 16. Setup pages

Setup and lists are about a third of all windows. Most of them are the same: a list, a form, an order, hide, delete.

| Option | For | Against | Changing later |
|---|---|---|---|
| Each by hand | Each as nice as can be | The work never ends | Small |
| **One kind of page, fed by a description (fields, words, order, rights); by hand only where more is needed** | Most setup windows become a short description; they all look and work alike | The builder must be good before the first page; risk of bending it too far | Small: any page can be replaced by one made by hand |
| All generated from the specification | Almost no work | Unfriendly: names and order of fields mean nothing to people | |

## 17. How it comes into use

| Option | For | Against | Changing later |
|---|---|---|---|
| All at once when everything is done | One move | Nothing is tried by people for very long; most such projects end before the end | High |
| **Area by area, beside the Windows app, on the same data** | Useful after the second phase; problems show early | Two apps for a time; some people need both | |
| A new app only for new things | Small | Never reaches parity | |

It works because both apps use the same API: the same rules, the same conflicts, the same live changes, the same audit trail.

## 18. New features while both exist

| Option | For | Against |
|---|---|---|
| Everything new in both | No difference | Double work for years |
| The Windows app stands still | Parity gets easier | The practice waits |
| **By area: until an area is complete here, new things go into the Windows app and are added to the list; after that they go into the web app, and into the Windows app only if somebody there needs them** | Work is done once, mostly | The rule must be kept |

The script of [parity.md](parity.md#how-this-was-made-and-how-far-to-trust-it) shows each new window of the Windows app that has no place here yet.

## 19. Reach

| Option | For | Against | Changing later |
|---|---|---|---|
| **Office network and VPN** | Most attacks never reach it | From home one needs the VPN | |
| Open to the internet | Convenient | Health data behind one password; needs a second factor, a review, constant care | From inside to outside: possible at any time, with that work |

## 20. Browsers

Chrome and Edge in full, Firefox and Safari without what the helper does beside the computer, each the current version and the one before.
Against "Chrome only": tablets and Macs. Against "all and old ones": each old browser costs in every page. Changing later: small.

## 21. License

| | License | Source |
|---|---|---|
| Windows app, Open Dental's part | GPL, version 2 or later | its `NOTICE` |
| Windows app, this project's part | AGPL, version 3 or later | its `NOTICE` |
| API specification | AGPL, version 3 or later | its `LICENSE` |

| Option | For | Against | Changing later |
|---|---|---|---|
| **AGPL-3.0-or-later** | The same as the other repositories; code and the tooth models can be taken over from the Windows app (GPL 2 "or later" may go into AGPL 3); who offers a changed version over a network must share the changes | Some companies avoid it | Hard as soon as others contribute |
| GPL-3.0-or-later | Known | Changed versions run as a service needn't be shared, and this *is* a service | |
| MIT or Apache-2.0 | Most used by others | Nothing could be taken over from the Windows app | |

With it come a `NOTICE` that says which parts come from Open Dental's GPL code, and a page *About* with a link to the source, which the AGPL asks
for. Until the owner decides, the repository has no license, which means: nobody else may use it yet.

## 22. What isn't built

| What | Why |
|---|---|
| The wiki | It leaves the Windows app too; a link to the practice's own site takes its place |
| Queries typed in SQL, report files | They end in the Windows app too. The built-in reports and the lists with chosen fields stay |
| Updater, choice of the database, graphics settings, scaling | Mechanics of a Windows program |
| Services, replication, conversion of the database | Work of the administrator on the server |
| Plug-ins | Programs in the Windows app's own language can't run here. Program links stay. A way to add things to the web app is a design of its own, if ever asked for |
| Central Manager | A program of its own for several databases. Looked at in phase 7 |

## Open questions for the owner

Each has a recommendation. The design goes on with it until the owner says otherwise.

**1. What should be usable first?**
The front desk's day (schedule, check-in, patients, payments), or the operatory (chart, perio, images on a tablet)?
*Recommended: the front desk's day.* It is used all day by several people, needs no devices, and everything later builds on it. Before that, in phase
1, everybody can already look things up from any computer or tablet.

**2. How long do both programs live side by side, and where do new features go?**
Building everything takes long. During that time the practice has two programs on the same data.
*Recommended: area by area. An area that is complete in the web app gets its new features there only. The Windows program stays as long as anybody
needs it.*

**3. Is a small extra program on computers with X-ray sensors, scanners and label printers all right?**
A browser can't reach them by itself. The program is installed once, updates itself, and has no screen of its own except a small window.
*Recommended: yes, from phase 4 on. Until then these things stay in the Windows program.*

**4. What should be at hand when the server is down?**
The Windows program keeps a locked copy of today's and the next working day's schedule on each computer. A browser can't keep one as safely.
*Recommended: the web server keeps a copy for short troubles, the small extra program keeps one on its computers, and the next day's schedule can be
printed each evening. Nothing is kept in the browser.*

**5. Should the web app be reachable from outside the office?**
*Recommended: no, only in the office and over VPN. Opening it to the internet needs a second factor at sign-in and an independent security check
first.*

**6. Which license?**
It says what others may do with the program.
*Recommended: the same as the Windows program's own part and the API, AGPL version 3 or later. Others may use and change it, and must share their
changes.*

**7. May rarely used areas wait until a practice asks for them?**
Daycare, dental school, public health screening, the older EHR windows, Canadian claims, the manager for several databases.
*Recommended: yes. They stay listed as open, so the web app says honestly "not yet" instead of pretending parity.*

**8. Who tries it out?**
At the end of each phase someone who knows Open Dental and hasn't seen the web app does ten tasks, about an hour.
*Recommended: two people for each phase, one from the front desk, one from the back.*

## Related

[design.md](design.md) · [ui.md](ui.md) · [parity.md](parity.md) · [plan.md](plan.md) · [obstacles.md](obstacles.md)
