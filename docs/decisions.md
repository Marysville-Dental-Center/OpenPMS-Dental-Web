# Decisions

**What this is.** The choices behind the Open PMS web app: what was weighed, what speaks for and against, and what it costs to change one's
mind later. At the end stand the [owner's answers](#the-owners-answers) and the [questions for the owner](#open-questions-for-the-owner).

**Status.** 2026-12-31. *Owner* means the owner decided. *Proposed* means decided in this design and open to a word from the owner. A date alone
means decided on that day.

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
| 9 | [A helper for X-ray sensors, that calls out](#the-helper) | Owner, ways proposed |
| 10 | [Copy of the schedule on the server, and a printout](#copy-of-the-schedule) | Owner |
| 11 | [No saving while offline](#11-saving-while-offline) | Proposed |
| 12 | [Forms as PDF from the server, lists and labels drawn by the browser; printed by the browser or the server](#paper) | Proposed |
| 13 | [X-rays: small first, then every pixel](#13-x-rays) | Proposed |
| 14 | [Tooth chart with the same models, looking like real teeth](#14-tooth-chart) | Owner |
| 15 | [Appointment book from page elements](#15-appointment-book) | Proposed |
| 16 | [Setup pages from descriptions](#16-setup-pages) | Proposed |
| 17 | [Beside the Windows app, the front desk first](#17-how-it-comes-into-use) | Owner |
| 18 | [New features always into both apps](#18-new-features-while-both-exist) | Owner |
| 19 | [Only in the office and over VPN](#19-reach) | Owner |
| 20 | [Browsers](#20-browsers) | Proposed |
| 21 | [License: AGPL-3.0-or-later](#21-license) | Decided 2026-12-31 |
| 22 | [What isn't built](#22-what-isnt-built) | Proposed; scanners on USB: Owner |
| 23 | [The rarely used areas, all of them, in order](#23-the-rarely-used-areas) | Owner |
| 24 | [Scanners in the network, asked by the web server](#24-scanning-documents) | Owner, way proposed |
| 25 | [The first screens now, alongside the plan](#25-when-the-real-screens-begin) | Owner |
| 26 | [Procedures are entered by button or code; the API holds the rules](#26-entering-procedures) | 2026-12-31 |
| 27 | [Save TP names the procedures, not the amounts](#27-saving-a-treatment-plan) | 2026-12-31 |
| 28 | [The API fills the paper of a treatment plan](#28-the-paper-of-a-treatment-plan) | 2026-12-31 |
| 29 | [No silent saves in phase 1](#29-no-silent-saves-in-phase-1) | 2026-12-31 |
| 30 | [The columns of a grid come from the practice's Display Fields](#30-columns-of-a-grid) | 2026-12-31 |
| 31 | [Patient fields are edited in place](#31-patient-fields) | 2026-12-31 |
| 32 | [One look of our own, in one blue](ui.md#theme) | Owner |
| 33 | [Birth dates and Social Security numbers are whole on paper](#33-birth-dates-and-social-security-numbers-on-paper) | Owner, 2026-12-27 |
| 34 | [Two places vouch for text against the page's policy, by name](#34-who-vouches-for-text) | 2027-01-01 |
| 35 | [Behind a proxy on the same computer, its word for the browser's address](#35-behind-a-proxy) | 2027-01-01 |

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
| Types of the API | A script of our own, `tools/api_types.py` | | Only the operations that the page uses, and the web server's list from the same source | openapi-typescript 7.13, MIT: needs TypeScript 5, the page has 7. Full generators: much code for 2,500 operations |
| Controls | The browser's own button, input, select and dialog; React Aria Components for the first part that needs more (not in use yet) | 1.23, Apache-2.0 | The browser's own are known to every keyboard, tablet and screen reader and weigh nothing. React Aria: keyboard, touch and screen readers done well, no look of its own | Base UI 1.10, MIT (fewer parts for dates and tables); MUI (a look of its own) |
| Tables | One grid of our own (`web/src/ui/grid`) over TanStack Virtual | 3.15, MIT | Virtual works out which rows are in view. Selecting, sorting, sizing and copying are to be as in the Windows app, and are about 250 lines | TanStack Table 9.3, MIT: brings its own idea of each of these. AG Grid: its free edition lacks things a practice needs, the other costs |
| Style | CSS modules, CSS variables | built in | Nothing to learn, nothing that runs in the browser, fits a strict security policy | Tailwind (MIT): fine too, but a second language in each line |
| Letters | Figtree, as `@fontsource-variable/figtree`: two files, for Latin and for extended Latin | 6.0.1, OFL-1.1 | Clear at small sizes, its numbers stand under each other, all weights in one file of 19 KB. Our own web server serves it; the package has no install script and no code. Fontsource looks after it | Inter, OFL: as good, more often seen. The system's own letters: each computer looks different |
| Icons | Our own drawings, lines in a square of 18 (`web/src/ui/icons.data.ts`) | | About fifty are needed, in one hand with the theme; an image library has thousands | Lucide, ISC; Fluent UI System Icons, MIT: the pictures of the Windows app |
| Dates | Days without a time: a few functions of our own (`web/src/ui/dates.ts`). Times: Temporal with its polyfill, when the first page needs it (not in use yet) | 1.0, MIT | Right with time zones; becomes part of the browser | date-fns, Luxon |
| The practice's clock in the web server | jiff, with the system's own list of time zones (tzdata) | 1.1, MIT or Unlicense | The API says its own time in UTC and names the practice's zone, and the web server writes times into X-rays and days on papers. Right with the change of clocks; looked after by the author of Rust's own library for patterns | chrono with chrono-tz, MIT: brings its own list, which is as old as the program |
| Tooth chart | WebGL2 of our own (`web/src/ui/tooth-chart`), no library | | One still picture of 32 teeth under fixed light: little is needed | three.js 0.188, MIT: not needed for it. Babylon.js |
| PDF on screen | PDF.js | 6.5, Apache-2.0 | The same viewer in every browser, no download bar | The browser's own |
| Tests | Vitest, Testing Library, Playwright, axe-core, MSW | 5.1, 16.3, 1.66, 4.14 (MPL-2.0), 3.0 | Each the usual one for its job | |
| Checks of style | Biome | 2.6, MIT or Apache-2.0 | One fast tool | ESLint with Prettier |
| Web server | axum on tokio | 0.8 and 1.55, MIT | The usual one in Rust, small, well kept | actix-web |
| HTTPS | rustls, with ring for the mathematics | 0.23, Apache-2.0, ISC or MIT; 0.17, Apache-2.0 and ISC | Safe language, client certificates. One library for the mathematics in all parts: ring needs no further tools on Windows, where the helper is built, and the API uses it too. ISC is as free as MIT; parts under rustls (rustls-webpki, untrusted) have no other license | OpenSSL; aws-lc-rs |
| HTTPS to a scanner | tokio-rustls; ring for the mark of a certificate (SHA-256); rcgen for the certificates of tests | 0.26, MIT or Apache-2.0; 0.17, Apache-2.0 and ISC; 0.14, MIT or Apache-2.0 | All three are in use in other parts | Own code |
| To the API | hyper, with hyper-util and hyper-rustls | 1.13, MIT; Apache-2.0, ISC or MIT | Streams without copying, and events | reqwest 0.13, MIT or Apache-2.0: a layer more |
| Small things of the web server | serde and serde_json; getrandom; subtle; futures-util | 1.0, 0.4, 0.3, MIT or Apache-2.0; 2.6, BSD-3-Clause | JSON; the system's random numbers; comparing secrets in even time; streams to the page. Each is used by the libraries above anyway | |
| Kerberos | libgssapi over the system's library; base64 for the header, and for the tooth chart that a page sends for a paper | 0.11, MIT; 0.22, MIT or Apache-2.0 | The system's proven Kerberos, not one of our own. It needs `libkrb5-dev` and clang to build, so it is a feature of its own (`kerberos` in `crates/windows-sign-in`) | A Rust Kerberos |
| Directory | Two questions to it: a sign-in (RFC 4511, "simple bind") and "Who am I?" (RFC 4532), in our own 100 lines, over rustls (`crates/windows-sign-in/src/directory.rs`) | | They are always the same questions with short answers. The program that staff passwords go through stays small | ldap3 0.12, MIT or Apache-2.0: the whole of LDAP, with 63 more packages in the lock file |
| Images | zune-jpeg; png, with flate2 under it, which also opens deflated DICOM; image; jpeg2k (not in use yet) | 0.5, 0.18, 1.1.9, 0.25, 0.11, MIT or Apache-2.0 | Cover the formats that are stored. DICOM is read and written by our own code (`crates/pixels`), after the Windows app's, so that both show the same and the same files are refused. zune-jpeg, used in its strict way, refuses a damaged picture; png reads 16 bits, notices a file that is cut off, and keeps its memory in bounds; it also writes the X-rays of 8 bits. flate2 is held at 1.1.9: later versions bring zlib-rs, whose license (Zlib) `deny.toml` doesn't have yet. image writes the JPEG of a small picture and reads BMP | image for reading JPEG too: it uses zune-jpeg, but fills up with gray what is damaged. A library for GIF: our own reader of its first picture has 150 lines |
| PDF | Typst as a library: `typst`, `typst-layout`, `typst-pdf`, and `comemo`, which empties its memory after each paper | 0.15 and 0.5, Apache-2.0 or MIT | Text that flows and fields at fixed places from one tool. Looked after by the Typst project. It brings some 300 further libraries; accepted for what it does | See [Paper](#paper) |
| Widths and heights of letters | ttf-parser | 0.25, MIT or Apache-2.0 | Typst reads fonts with it too, so nothing more comes in. Nobody looks after it any more (RUSTSEC-2026-0192); it reads only the server's own fonts, and goes together with Typst's step to skrifa | skrifa now: one more reader of fonts beside Typst's; own reader of font files |
| Scanned pages to one PDF | Own code, some 100 lines (`crates/web-server/src/scans/pdf.rs`) | | The scanner's pictures go in byte for byte, and the same pages give the same file, which filing twice without a second document needs | lopdf: a library for tests only until now; Typst: unpacks each picture first |
| Reading PDFs in tests | lopdf | 0.48, MIT | Shows what stands where in a PDF; only in tests. One owner with several contributors, so the rule of more than one person holds only half | Own reader of PDFs |
| Messages of the helper, and what a source says about an X-ray | serde, serde_json | 1.0, MIT or Apache-2.0 | The usual ones; readable in a log of a test | A format of our own; Protocol Buffers: one more tool |
| Checksums | sha2 | 0.11, MIT or Apache-2.0 | SHA-256 in Rust, from the RustCrypto project, as the images' mark on the way | ring: C and assembler, more than is needed |
| The helper's locked store | aes-gcm; getrandom; zeroize | 0.11, 0.4, 1.9, MIT or Apache-2.0 | AES-256-GCM in Rust with the processor's own instructions; the system's random numbers; a key is wiped from memory after its use | ring: C and assembler; Windows' own encryption (CNG): couldn't be tested on Linux |
| The helper's connection | tokio-tungstenite, in axum's version, which the web server uses through axum's own `ws`; tokio-rustls; hyper with http-body-util and hyper-util for the uploads; rcgen for the certificates of tests | 0.29, MIT; 0.26, Apache-2.0 or MIT; 1.13, MIT; 0.14, MIT or Apache-2.0 | WebSocket with the same library at both ends, over the HTTPS that the other parts use | fastwebsockets, Apache-2.0: fewer people look after it |
| XML from scanners, and the formatted texts of eForms | quick-xml | 0.43, MIT | Gives one piece after the other and never loads or expands anything, so limits are ours; three people look after it, many use it | roxmltree 0.21, MIT or Apache-2.0: builds the whole tree first |
| Printers in the network | ipp, to the server's print system | 8.0, MIT or Apache-2.0 | Speaks the language of printers and of CUPS. Only its reading and writing of messages is used; hyper carries them | Starting `lp` as a program |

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

The owner, 2026-12-31: *"Yes, build the small helper program for windows."*

**What it is for.** X-ray sensors. Such a sensor is a USB device that works only with its maker's driver, and no browser can speak to one. The owner asked
whether there is a TWAIN for browsers: no browser can use TWAIN by itself. What is sold under that name installs a service on each computer, so it is a
helper too, bought from somebody else. Scanning documents and printing need none ([24](#24-scanning-documents), [Paper](#paper)).

**How page and sensor meet**

| Option | For | Against | Changing later |
|---|---|---|---|
| A bought product ("web TWAIN", by Dynamsoft and others) | Much is done; knows many devices | Installs [a service on each computer](https://www.dynamsoft.com/web-twain/docs/indepth/deployment/service.html) that the page reaches on `localhost`, so it has the next line's faults as well; costs for each practice; closed source beside an AGPL program; X-ray rules (nothing lost, right patient) would still be ours to build | Medium |
| The page calls a program of ours on `localhost` | Common, quick to build | The browser asks for permission and its rules change ([Chrome's](https://developer.chrome.com/blog/local-network-access)); an open door on each computer; certificates for `localhost` | Medium |
| A browser extension with a program behind it | No open door | One extension for each browser and store; still a program to install | Medium |
| The page inside a desktop program (Tauri, Electron) | Full access to devices | A second Windows app to install and update; ordinary browsers still have no sensor | High |
| The browser's own ways to USB and serial devices | Nothing to install | Only Chrome and Edge; a sensor needs its maker's driver, which a page can't use | |
| **A helper that calls out to the web server** | No open door, no permission, works with every browser | Images go through the server; needs pairing | Small: only the helper's connection |

**What it is written in**

| Option | For | Against |
|---|---|---|
| **Rust, all of it** | One language; small; no runtime to install; shares the protocol with the server | TWAIN is written anew, with what the Windows app's code knows about sensors |
| .NET, with the capture code of the Windows app | That code exists, with many tests | A second language and toolchain; a large installation |
| Rust, with the Windows app's capture as a program of its own behind it | Both strengths | Two programs to sign and update |

Chosen: Rust, and spike 4 decides. If TWAIN with one sensor source isn't solid within the spike, the third option is taken. The protocol between page
and helper is the same in all three, so the page doesn't notice. The design: [helper.md](helper.md).

## Copy of the schedule

The owner, 2026-12-31: *"Server copy + printout (Recommended)."*

What is at hand when the server is away. The Windows app keeps a locked copy on each computer, which only the same Windows user can open.

| Option | For | Against | Changing later |
|---|---|---|---|
| None, or paper only | Nothing to protect | The front desk is blind, or reads yesterday's paper | Small |
| **A: The web server keeps one** | Well protected; works on tablets too | Doesn't help when the network or this server is away | Small |
| **B: The web server prints the next day each evening** | Works when everything is away | Paper must be locked away; yesterday's state | Small |
| In the browser's storage, encrypted | Works without the server, on any device | The key must lie beside it, as a browser has no safe place tied to the person; whoever uses that Windows account can open it; the browser may delete it at any time | Small |
| C: A small program on the computer keeps one | As safe as the Windows app's copy; works without the server | The front desk needs it most and has no helper, as that is for computers with a sensor. It would be installed there for this alone | Small |

Chosen: A for short outages of the API or the database, and B, tomorrow's schedule, which can print each evening, for when the network or the whole
server is down. Both come in phase 2. Nothing about patients is kept in the browser. C isn't built.

## 11. Saving while offline

| Option | For | Against |
|---|---|---|
| Keep saves and send them later | Work goes on | Two truths about one account; a payment may be entered twice; conflicts come hours later to somebody else |
| **Nothing is saved; typed text stays on the screen** | What is saved is saved | Work waits |
| Only X-rays just taken are kept and filed later | A patient isn't exposed twice | The helper must keep them safely |

Chosen: the second, with the third as its one exception. Changing later: possible for single things, such as a note.

## Paper

| Option | For | Against | Changing later |
|---|---|---|---|
| The browser prints the page | Nothing to build | Each browser prints differently; no exact places; no labels | Medium |
| A browser without a screen on the server makes the PDF | The page's own look | A whole browser on the server, heavy, with its security updates | Small |
| **Typst in the web server** | One file, exact places, good text, no extra program | Layouts must be translated into it; fonts have to fit | Small: behind one interface |
| The API makes all PDFs, as it does for statements | One drawing for every client | Work on the API side; each client waits for it | Small: statements are done so already |

Chosen: the third, and wherever the API has a PDF, the API's is used. If a second client needs the same drawing, it moves to the API.

**What the browser draws after all** (2027-01-01, while building; open to a word from the owner): what has no form that somebody has agreed on with others, or needs only places and plain text.

| Drawn by | What | Why |
|---|---|---|
| The web server, or the API | Claims, statements, deposit slips, treatment plans | They go to an insurer, a bank or a patient, are kept, and must be the same for everybody |
| The browser, from data and never from the page itself | Lists (`PrintList`), the appointment book, labels, postcards, appointment cards, and filled layouts without signatures or pictures of teeth (`usePrintSheets`) | It prints at once, in the sizes that the layout says, in hundredths of an inch. Nobody keeps it |

Against the browser speaks still that somebody can set margins or a scale in its print window, and then labels don't meet their places; the panel says which to choose. None of this is tried on real label
sheets yet. If it doesn't hold there, labels and cards move to the web server: what each has on it is worked out apart from the drawing, so that only the drawing changes.

**How the PDF gets to the printer.** The owner, 2026-12-31: *"Browser can print."*

| Option | For | Against | Changing later |
|---|---|---|---|
| **The browser, with its dialog** | Works everywhere, all printers of the computer | A click more each time | Small |
| **The browser without its dialog**, by the policy `SilentPrintingEnabled` ([Edge](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-browser-policies/silentprintingenabled), [Chrome](https://github.com/chromium/chromium/blob/main/components/policy/resources/templates/policy_definitions/Miscellaneous/SilentPrintingEnabled.yaml), both from version 144) | No click | Always the default printer with its default settings, for all websites; the practice's administrator sets it | Small |
| **The web server, to printers in the network** | Labels, trays, another desk, tablets | The printer must be in the network | Small |
| A helper on each computer | Also a second printer on USB | One more program on every desk, for one rare case | Small |

Chosen: the first three, by computer and kind of paper. What is left without a good way is a second printer on USB: it keeps the dialog.

## 13. X-rays

| Option | For | Against | Changing later |
|---|---|---|---|
| Always the full image | Simple | A full series is slow on a tablet | Small |
| Compressed images only | Fast | Not every pixel: not to be read from | |
| **Small pictures for the overview, every pixel for the opened one** | Fast and exact | Two paths | Small |
| A ready DICOM viewer (OHIF, Cornerstone) | Much is done | Made for hospitals and DICOM servers; most images here aren't DICOM; large | Medium |

## 14. Tooth chart

**Owner, 2027-01-01:** *"Webapp tooth chart looks out dated. Improve it. Make it look realistic. It doesn't need to match the windows app"*. Gums around the necks
were tried and shown; the owner chose them from two pictures, and on the same day decided: *"remove the gum in the tooth chart for the webapp"*. So:

- **The same:** what is drawn on which tooth, in the practice's color; the places of teeth and numbers; what a click means.
- **Teeth only, by the owner's word:** no gums, nowhere in the web app's chart, and no switch for them. The roots stand free, with a clear line and a soft shade at the neck.
- **Its own:** the look. The models are refined, enamel, root, ceramic and metal are reckoned in the browser, and the numbers stand in the app's font. Nothing for it is
  downloaded: no pictures, no library.
- **No mark is added for planned, completed or existing.** Their colors say it, as the practice has chosen them, and the words of a tooth come by resting the mouse, by a long press
  and with the keyboard. Red beside green is hard to tell apart for who sees these two alike: another color can be chosen in the practice's settings.

How the ways were weighed before:

| Option | For | Against | Changing later |
|---|---|---|---|
| **The Windows app's models, drawn with WebGL** | The teeth and surfaces that staff know (spike 6); prints from the screen | Needs WebGL | Medium: the rules of what is colored are apart |
| Flat drawing in SVG | Fast, easy to read out, prints well | Another look | A list in words takes its place where nothing can be drawn |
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

The owner, 2026-12-31, on what should be usable first: *"Front desk (Recommended)."* So after the foundation and a first phase in which one can only
look, the front desk's day is the first area in which people work.

It works because both apps use the same API: the same rules, the same conflicts, the same live changes, the same audit trail.

## 18. New features while both exist

The owner, 2026-12-31: *"Always into both."*

| Option | For | Against |
|---|---|---|
| **Everything new in both** | No difference; nobody has to know which program has what; a person can change over on any day | The screen is made twice, for as long as both programs exist |
| The Windows app stands still | Parity gets easier | The practice waits |
| By area: where an area is complete here, new things go here only | Work is done once, mostly | The programs drift apart; people need both |

**What it asks for**

| Rule | So that |
|---|---|
| A feature counts as done when both programs have it | Nobody calls half of it done |
| One description for both: what it does, its words, its rights, its settings. It stands in the repository where the feature is built first, and the other links to it | Both do the same |
| Its rules, sums and checks go into the API | Only the screens are made twice |
| A feature in an area that the web app doesn't have yet is added to that area's place here, and built with it. It stays open until then | The web app doesn't get single screens in the middle of nothing |
| `tools/parity.py` shows what one program lacks ([parity.md](parity.md#new-features-and-which-program-lacks-one)) | It isn't forgotten |

**What it costs, honestly**

- Description, rules, API and their tests are made once. Screen, texts, help and the screen's tests are made twice, in two languages (C# and
  TypeScript). How much more that is isn't known; a guess is half as much again for a feature that is mostly rules, and nearly double for one that
  is mostly screen. The first ten are measured and the guess is replaced.
- A feature is done only as fast as the slower program gets it. One may have it some weeks before the other.
- Each new feature in the Windows app makes the web app's remaining work larger. If more is added than is built, parity moves away. The size of what is
  open is in the table of [parity.md](parity.md#by-phase-and-size) each week, so one sees it.
- It ends only when one of the programs ends.

## 19. Reach

The owner, 2026-12-31: *"Office and VPN only (Recommended)."*

| Option | For | Against | Changing later |
|---|---|---|---|
| **Office network and VPN** | Most attacks never reach it | From home one needs the VPN | |
| Open to the internet | Convenient | Health data behind one password; needs a second factor, a review, constant care | From inside to outside: possible at any time, with that work |

## 20. Browsers

Chrome and Edge in full, Firefox and Safari without printing that skips the dialog and without watched folders, each the current version and the one
before.
Against "Chrome only": tablets and Macs. Against "all and old ones": each old browser costs in every page. Changing later: small.

## 21. License

The owner, 2026-12-31: *"For both of the repos, add the basic repo structure with license."* The license follows the recommendation that stood here: AGPL,
version 3 or later. Its text is in [LICENSE](../LICENSE).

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

With it come a [NOTICE](../NOTICE) that says which parts come from the Windows app and from others, and later a page *About* with a link to the
source, which the AGPL asks for.

## 22. What isn't built

| What | Why |
|---|---|
| The wiki | It leaves the Windows app too; a link to the practice's own site takes its place |
| Queries typed in SQL, report files | They end in the Windows app too. The built-in reports and the lists with chosen fields stay |
| Updater, choice of the database, graphics settings, scaling | Mechanics of a Windows program |
| Services, replication, conversion of the database | Work of the administrator on the server |
| Plug-ins | Programs in the Windows app's own language can't run here. Program links stay. A way to add things to the web app is a design of its own, if ever asked for |
| Daycare | It leaves the Windows app too (owner, 2027-01-01): [23](#23-the-rarely-used-areas) |
| Scanning from document scanners on USB | The owner, 2026-12-31: *"USB scanners: don't need to support it."* Scanners in the network, the camera and files take their place ([24](#24-scanning-documents)) |
| The two windows that examine the link to eClinicalWorks | They read that program's own database. An administrator does that on its server |

## 23. The rarely used areas

Dental school, public health screening, the EHR windows, Canadian claims, the Central Manager for several databases, and the rest of phase 7.

The owner, 2026-12-31: *"Build all of them in order."*

| Option | For | Against |
|---|---|---|
| Each when a practice asks | No work for nothing | "Not yet" may stay forever; parity is never reached |
| **All, in an order of their own** | Parity is reached and can be shown | About a fifth of the whole work, for areas that few use |

The order with its reasons: [plan.md](plan.md#phase-7-specialties). They still come last, as each of them is used by few.

**Daycare is left out** (owner, 2027-01-01). Asked whether the web app should leave it out, the owner said: *"Yes, and remove it from Windows too"*. Open Dental made it for the staff daycare at its own headquarters: children,
their parents, rooms with teachers, and check-in. A dental practice has no use for it, and the API has no operation for it. So it isn't missing here: its 14 windows and the two buttons in Manage,
Daycare and Daycare Check-In, count as falling away, as the wiki's do.

## 24. Scanning documents

The owner, 2026-12-31: *"Is there a twain for browser? Can you research?"*, and later: *"USB scanners: don't need to support it."*

| Option | For | Against | Changing later |
|---|---|---|---|
| Through a helper with TWAIN | Scanners on USB too | A program on each desk that scans | Medium |
| **The web server asks scanners in the network (eSCL)** | Nothing on any computer; tablets scan too; one published protocol, no drivers | Only scanners that speak it; the server must reach them | Small |
| The scanner sends by mail or into a folder | Every scanner can | Nobody knows which patient; pages lie around | |
| **Camera, or a file** | Always there | Slow for many pages | Needed anyway |

**With what the web server speaks eSCL**

| Option | For | Against |
|---|---|---|
| **A small part of our own** ([`crates/scanning`](../crates/scanning)) | Five kinds of request; we decide about certificates, limits and time | Each maker's oddities must be learned |
| The libraries on crates.io (`escl` 0.3, `escl-scan` 0.1) | Exist | Young, few users |
| [sane-airscan](https://github.com/alexpevzner/sane-airscan) through SANE | Tried with 207 devices, speaks WSD too; GPL 2 or later with an exception, which fits | A package more on the server; made for one person at one computer; certificates, limits and time would be its own matter, not ours |

Chosen: our own, with sane-airscan's list and source as the teacher of oddities. Should spike 8 show that these cost too much, sane-airscan takes its
place behind the same interface.

It comes in **phase 2**, because insurance cards and papers are scanned at the front desk.

## 25. When the real screens begin

The owner, 2026-12-31: *"Now, alongside (Recommended)."*

| Option | For | Against |
|---|---|---|
| After other work on the system is done | One thing at a time | Nothing to click for long; faults of the design show late |
| **Now, alongside** | Sign-in, patient search and the day's schedule can be clicked early, and show whether the design holds | Shares computers and attention with other work |

So [the smallest first slice](plan.md#the-smallest-first-slice) is built now, with spikes 5 and 1 before it. Where computers are shared, the tests of the
server's release always go first.

## 26. Entering procedures

2026-12-31. A procedure button, a quick button, and a code that is typed or picked go through `createProcedures`, with teeth and surfaces.

| Option | For | Against | Changing later |
|---|---|---|---|
| The page makes the entries, as the Windows app does | Nothing new in the API | Clinical rules in the page, and made twice | High: two programs to change |
| **The API makes them** | One place for area, teeth, auto codes and visits; the page holds none of these rules | One more way into an operation that is there, before phase 3 | Small |

- **When something lacks, nothing is written.** The answer names everything that lacks at once, and the page asks for it in one panel. The Windows app opens a window
  for each and enters the rest meanwhile.
- **The request says whether it is a button or a code.** Without a tooth a button's quadrant codes take the quadrants in turn; a typed or picked one is asked about.
- It holds for the [Chart](pages/chart.md#what-is-missing) and for Add Procs in the [Treatment Plan](pages/treatment-plan.md#what-is-missing).

## 27. Saving a treatment plan

2026-12-31. **Save TP** sends `ProcNums` with `ExpectedPatAmt` to `saveTreatPlan`, and two members that are to be built: without the maximum, and `AsOf`.

| Option | For | Against | Changing later |
|---|---|---|---|
| The rows as shown (`Rows`), as the Windows app | Nothing new in the API | The page would work out texts and amounts that are stored | Small |
| **The procedures, and the patient's sum that was shown** | The API works out what is stored. If the sum differs, nothing is saved, so nobody signs other amounts than those shown | Two more members | Small |

**An active or inactive plan** (its panel) is read right before its save, and only what one has added or taken off oneself is changed in it. `saveTreatPlanEdit`
takes all procedures of the plan; so what somebody else has put on or taken off since the panel opened stays as it is.

## 28. The paper of a treatment plan

2026-12-31. `fillSheet` fills the practice's layout for a treatment plan too, with its grids and sums, for printing, e-mail and signing. Against the web server doing
it: then it would know fields and sums, which are the API's. The web server still draws the PDF ([12](#paper)).

## 29. No silent saves in phase 1

2026-12-31. The Windows app saves some things by itself when a patient is opened: it brings treatment plans in step and stores their estimates, repairs a coverage
whose link to its plan is broken, and takes off a discount plan when there is insurance as well. In phase 1 one can only look, so the page sends none of these. It
shows what the API answers, and what would be put right stays as it is. They come with the phase in which the page can save: [Family](pages/family.md) in phase 2,
[Treatment Plan](pages/treatment-plan.md) and [Chart](pages/chart.md) in phase 3.

## 30. Columns of a grid

2026-12-31. Where the practice has *Display Fields* for a grid, they say which columns there are, in which order, how wide and under which names; without a list of
its own the Windows app's usual ones. That is where each person starts. What a person changes, widths and hidden columns, lies on top and is kept for that person
only.

Against "each person's own from the start": staff who help each other would look at different lists, and the practice's setup would mean nothing here.

## 31. Patient fields

2026-12-31. The practice's own patient fields are changed where they stand, in [Family](pages/family.md) and [Account](pages/account.md): click or Enter, type, Enter
or leave the field. Only these. Address, phone and the like open `patient-edit`, as it asks whether a change holds for the family too.

## 33. Birth dates and Social Security numbers on paper

2026-12-27, by the owner, for both programs. Should letters, labels, sheets and insurance forms hide them from who may not see them on the screen? *"No, print in full (Recommended)"*. So they are
whole on paper, as before, whoever prints it. The screen goes on hiding them.

## 34. Who vouches for text

The web server's policy lets the browser take no plain text as markup or as the address of a script (Trusted Types). That also stops the browser's own reader of XML, though what it reads is never shown and runs nothing: imports of files failed on a real web server, and no test had said so.

| Option | For | Against |
|---|---|---|
| Leave the rule out | Nothing stops | A mistake anywhere in the page could run a foreign script |
| A policy for everything (`default`) | No code changes | It vouches for whatever comes, so the rule is worth nothing |
| A reader of XML of our own, or a library | No exception | More code, for a thing that the browser does well |
| **Two policies by name:** `read-xml` in `web/src/app/xml.ts`, `filter-worker` in `web/src/ui/image-viewer/useFiltered.ts` | Each vouches for one thing, and gives nobody else what it vouched for. The web server's header names both, so the browser refuses a third | A new one needs the header, this list and `tools/check_imports.py` |

`rootOf` gives out elements that were read, to take words and numbers from. They never go into the page. A file that ends too soon is refused. The made-up servers take their headers from the web server's source (`web/dev/headers.mjs`), so that what it would stop, stops there too.

## 35. Behind a proxy

2027-01-01. Where nginx already serves other sites on a server, the web app can stand there too, under its own name and without a port. Without a proxy everything stays as it is.

| How the web app learns whose browser asks | For | Against |
|---|---|---|
| Not at all | Nothing to believe | All browsers are one: the wrong passwords of one person keep everybody from signing in for five minutes, a tablet that was handed to a patient takes the sign-in with the Windows account from all, and the security log has one address |
| From `X-Real-IP` over a socket that only nginx's group opens | No other program can write it | Users and groups of two packages have to fit; one more thing that can go wrong at an installation |
| **From `X-Real-IP`, over a port of `127.0.0.1`, only if the practice has set it** | One setting; the usual way of nginx | Another program on the same server can connect there too, and write what it likes |

What the last one means: a program on the server itself could get round the count of wrong passwords by giving itself new addresses, and could write a wrong address into the security log. It
can sign nobody in by that: a name and a password are still asked, and the lock of each account, in Open PMS and in Windows, doesn't depend on the address. Who can start programs on that
server can do worse. A browser can't do it, as nginx sets the header anew. So nothing is allowed because of an address: who may open the page is said in nginx (`allow`, `deny`).

## The owner's answers

All of 2026-12-31, in the owner's words.

| Question | Answer | What follows |
|---|---|---|
| What should be usable first? | *"Front desk (Recommended)"* | Phase 2 is the front desk's day ([17](#17-how-it-comes-into-use)) |
| Where do new features go while both programs exist? | *"Always into both"* | [18](#18-new-features-while-both-exist) |
| May rarely used areas wait until a practice asks? | *"Build all of them in order"* | [23](#23-the-rarely-used-areas) |
| Is a small extra program on computers with devices all right? | *"Is there a twain for browser? Can you research? Browser can print"*, then *"Yes, build the small helper program for windows"* | [The helper](#the-helper), [Paper](#paper) |
| Scanners on USB | *"USB scanners: don't need to support it"* | [22](#22-what-isnt-built), [24](#24-scanning-documents) |
| What should be at hand when the server is down? | *"Server copy + printout (Recommended)"* | [Copy of the schedule](#copy-of-the-schedule) |
| Reachable from outside? | *"Office and VPN only (Recommended)"* | [19](#19-reach) |
| Who tries it out at the end of each phase? | *"You only"*, the card's words for: the owner alone | [plan.md](plan.md#the-test-with-the-owner) |
| When do the real screens begin? | *"Now, alongside (Recommended)"* | [25](#25-when-the-real-screens-begin) |
| License | *"For both of the repos, add the basic repo structure with license"* | [21](#21-license) |

Of 2027-01-01:

| Question | Answer | What follows |
|---|---|---|
| While somebody writes a commlog, it is saved by itself every ten seconds. If no answer comes, may the page send the same save once more by itself? | *"Yes, send it again (Recommended)"* | It goes as the very same, with its key, so that the API does it once. Every other save in doubt waits for a person |
| Should Lock ask for the password on a computer that signs in with the Windows account? | *"No, one click is fine"* | As it is: Lock hides the page, and one click with the Windows account opens it again |
| May daycare be left out of the web app? | *"Yes, and remove it from Windows too"* | [23](#23-the-rarely-used-areas) |
| The tooth chart with gums, or the teeth alone? | *"With gums (Recommended)"*, and later that day: *"remove the gum in the tooth chart for the webapp"* | The teeth alone: [14](#14-tooth-chart) |
| May a received e-mail show its pictures from the web? | *"Yes, same button (Recommended)"* | By the button Show Images, as in the Windows app: only on the press, for this opening of this message, and only pictures. They come by https from public names, never from an address in the practice's own network, without the browser's cookies and without saying which page asked. They load in [a frame with a policy of its own](pages/email-compose.md#a-formatted-message); the page itself stays closed. Whoever sent the message can learn that it was opened, when, and from which internet address, and the page says so beside the button |
| May the web app leave out two columns of a commlog's history, Hist Source and Cust. Phone Raw? | *"if those are obsolete, you can delete everywhere"* | They are left out. In the Windows app nobody sees them: the button that opens the history is always hidden (`butCommlogHist` in `FrmCommItem`), and nothing calls the function that would fill them. The earlier versions themselves, which the server keeps, are shown in the [web app](pages/commlog.md#what-it-shows) |

Of 2027-01-02:

| Question | Answer | What follows |
|---|---|---|
| May practices use the web app before it has passed all its tests? | *"don't say practice can't use it. Say anybody is welcome to try it at your own risks."*, *"Why not have GitHub build beta releases now"*, *"Just say the webapp is in beta. People can try it now"* | It is in beta: every version before 1.0 is published as a beta, built by GitHub for its tag (`.github/workflows/release.yml`) |

## Open questions for the owner

None at the moment: all that stood here were answered on 2026-12-31.

## Related

[design.md](design.md) · [helper.md](helper.md) · [ui.md](ui.md) · [parity.md](parity.md) · [plan.md](plan.md) · [obstacles.md](obstacles.md)
