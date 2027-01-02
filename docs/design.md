# Design of the Open PMS web app

**What this is.** How the web app version of Open PMS - Dental is built: its parts, how staff sign in, how data comes to the screen and
stays current, what happens when something fails, and how it is kept safe, fast and testable. How it looks and is used is in
[ui.md](ui.md). What it must be able to do is in [parity.md](parity.md).

**Status.** 2027-01-01. Designed on 2026-12-31, built ([plan.md](plan.md)), and being tested. What is built and differs from here is changed here too. Where something has to be tried before it can be relied on, the text says **Spike** and a
number; the spikes are listed in [obstacles.md](obstacles.md#spikes).

**Words used here.**

| Word | Meaning |
|---|---|
| Windows app | The Open PMS - Dental program for Windows ([OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental)) |
| API | The OpenPMS API, the service every client talks to ([OpenPMS-Dental-API](https://github.com/Marysville-Dental-Center/OpenPMS-Dental-API)) |
| Web server | The Rust program of this repository. It serves the pages and talks to the API |
| Page | The React program in the browser |
| Helper | A small program on a Windows computer with an X-ray sensor ([section 11](#11-devices-and-the-helper)) |
| Operation | One request the API answers, named as in its specification, for example `getFamilyModule` |

## Contents

1. [Goals](#1-goals)
2. [Architecture](#2-architecture)
3. [Sign-in and sessions](#3-sign-in-and-sessions)
4. [Permissions](#4-permissions)
5. [How data comes to the screen](#5-how-data-comes-to-the-screen)
6. [Live updates](#6-live-updates)
7. [Two people, one record](#7-two-people-one-record)
8. [Errors and outages](#8-errors-and-outages)
9. [Files and images](#9-files-and-images)
10. [Printing and PDF](#10-printing-and-pdf)
11. [Devices and the helper](#11-devices-and-the-helper)
12. [Drawn screens: schedule, tooth chart, perio](#12-drawn-screens-schedule-tooth-chart-perio)
13. [Look, themes and accessibility](#13-look-themes-and-accessibility)
14. [Speed](#14-speed)
15. [Security](#15-security)
16. [Patient data: where it is and where it never is](#16-patient-data-where-it-is-and-where-it-never-is)
17. [Installing and updating](#17-installing-and-updating)
18. [Watching it run](#18-watching-it-run)
19. [Testing](#19-testing)
20. [Code layout](#20-code-layout)

## 1. Goals

| | Goal | How it is checked |
|---|---|---|
| G1 | **Everything the Windows app does can be done here.** What counts is what a person can do, not the number of windows | Every window and menu entry has a place in [parity.md](parity.md); a script fails when one has none |
| G2 | **It works like a web app and is easy for someone who knows Open Dental.** Addresses, back, tabs and search; the module names, words, colors and main keys stay | The five everyday tasks of [ui.md](ui.md#five-everyday-tasks) take no more steps than before; the [test at the end of each phase](plan.md#the-test-with-the-owner) |
| G3 | **No client touches the database.** The browser talks to the web server, the web server talks to the API | The web server has no database driver; a test looks for one |
| G4 | **Fast.** A screen is there before one waits for it, and shows a colleague's change by itself | The budgets of [section 14](#14-speed), measured in every release |
| G5 | **Patient data leaves no traces** in the browser, in addresses or in logs | [Section 16](#16-patient-data-where-it-is-and-where-it-never-is); tests that read the logs and the browser's storage |
| G6 | **Useful early.** Each phase is usable beside the Windows app, on the same data | [plan.md](plan.md) |
| G7 | **Any practice can run it.** One program beside the API server, no built-in names, values in settings | A clean install with the API's made-up practice |

Not goals: an app for patients, one hosted installation for many practices, working for a whole day without the server.

## 2. Architecture

```mermaid
flowchart LR
  subgraph PC["Any computer or tablet"]
    B["Browser<br/>React page"]
    H["Helper<br/>(Windows, only where<br/>there is a sensor)"]
    D["X-ray sensor"]
    H --- D
  end
  N["Scanners and printers<br/>in the network"]
  subgraph SRV["The practice's server"]
    W["Web server (Rust)<br/>pages, sessions, images, PDF"]
    A["OpenPMS API"]
    DB[("Database<br/>and files")]
    A --- DB
  end
  DIR["The practice's directory<br/>(Windows accounts)"]
  B -- "HTTPS, cookie" --> W
  H -- "HTTPS, its own key,<br/>always outward" --> W
  W -- "mutual TLS,<br/>the user's token" --> A
  W -- "who is this?" --> DIR
  W -- "scan, print" --> N
```

**The browser never talks to the API.** Four reasons:

- The API wants a client certificate and a token. Both would have to live in the browser, where any script of the page could use them.
- Staff sign in to their client, and the client tells the API who they are. That statement must come from a program the practice controls.
- Pictures and paper need work that belongs on a server: making small pictures of large X-rays, making PDFs.
- One address, one certificate, one place to switch off.

The price is one more program in the path. On a local network it adds a few milliseconds ([section 14](#14-speed)).

### 2.1 What the web server does

| Job | How |
|---|---|
| Serves the page | The built React files are inside the one program file |
| Signs staff in and keeps sessions | [Section 3](#3-sign-in-and-sessions) |
| Passes requests on | `/api/v1/...` goes to the API as it is, with the user's token, if the operation is on the list of operations the page uses |
| Live updates | Reads the API's event stream and passes it to the tabs |
| Pictures | Makes sizes and decodes what browsers can't show |
| Paper | Makes PDFs; sends them to printers in the network ([section 10](#10-printing-and-pdf)) |
| Scanning | Asks scanners in the network for pages ([section 9.4](#94-scanning-documents)) |
| Helper | The meeting point of page and helper |

**It decides nothing about patients or money.** Rules, figures and permissions are the API's. When the page needs a figure the API doesn't
give, the API gets it, not the web server.

### 2.2 Passing requests on

The page uses the API's own paths and field names. So the specification is the only contract, types are generated from it, and nobody
writes a second layer of 2,500 operations.

| Kept strict | How |
|---|---|
| Which operations | A list (`web/src/api/operations.txt`), which the page's types are made from too. Anything else gets 404 from the web server. The operations for signing in, for clients and certificates, and for patients' own access are never on it |
| Which headers | Only those the page may set: `If-Match`, `If-None-Match`, `Idempotency-Key`, `Openpms-Screen`, `Openpms-Background`. The token, the certificate and the signer are added by the web server |
| Size and time | Limits per kind of request; uploads are passed through as a stream, never held whole in memory |
| Answers | `Cache-Control: no-store` is set, whatever the API says |

Requests that are the web server's own stand under `/app/...`: session, events, pictures, paper, scanning, helper.

### 2.3 Parts of the page

| Part | Choice |
|---|---|
| Language | TypeScript, strict |
| Build | Vite |
| Addresses | TanStack Router (typed addresses and search parameters) |
| Data | TanStack Query, in memory only |
| Types | Generated from the API specification for the operations on the list (`tools/api_types.py`) |
| Controls | React Aria Components under the app's own look |
| Lists | One grid of our own, over TanStack Virtual |
| Style | CSS modules and CSS variables |
| Tests | Vitest, Testing Library, Playwright, axe-core |

Why each, against what, and with which license: [decisions.md](decisions.md#building-blocks).

## 3. Sign-in and sessions

**Staff have one account: their Windows account.** The web app keeps no passwords and makes no accounts. Which Open PMS user belongs to
which Windows account is set in the Windows app and later in Setup > Security here.

### 3.1 The ways in

| | When | What happens |
|---|---|---|
| **1. Without a question** | An own computer in the practice's domain | The browser proves the Windows account with a Kerberos ticket at one address, `/signin/windows`, asked once. NTLM is refused |
| **2. Name and password** | A tablet, a Mac, a computer outside the domain, a shared computer | The form asks for the Windows account and its password, and sends them over HTTPS to the web server, which asks the practice's directory over LDAPS. The password is never stored, logged or sent to the API |
| **3. A badge** | A shared computer with a badge reader | The badge finds the person; the password is still asked |

After any of them the web server:

1. finds the linked Open PMS user (`findAuthDirectoryUsers`; `getSignInScreen` gives the names where the practice shows them);
2. opens the API session (`createAuthSession` with `Method` `Client`, how the person was checked, the computer's name, and `LogSignIn`, so
   the security log has its line);
3. gets the person's rights (`getAuthMe`);
4. gives the browser a cookie.

A wrong password is told to the API (`recordAuthDirectoryAttempt`), so the lock after too many attempts is one lock for both apps.

**When the directory doesn't answer, nobody new can sign in.** There is no second door. Sessions that are open go on.

Way 1 works with Chrome, Edge and Firefox against a test domain ([what spike 1 showed](obstacles.md#what-spike-1-showed-2026-12-31)); a real Windows computer is still to be tried.
The page asks for it by itself only in a browser where it has worked before.

### 3.2 The session

| Thing | Where | Life |
|---|---|---|
| Cookie `__Host-session` | The browser: a random number that means nothing. `HttpOnly`, `Secure`, `SameSite=Strict` | Until the browser closes, sign-out, or the end of the session |
| The session: user, API tokens, CSRF secret | The web server's memory only | Ends after the practice's time without use, or 12 hours |
| API access token | The web server's memory | 15 minutes, renewed by the web server (`refreshAuthSession`) |
| Client certificate for the API | The web server's key store, never in a file others can read | Renewed before it expires (`addAuthClientMeCertificate`) |

- **A restart of the web server ends all sessions.** Chosen on purpose: no token on disk. With Windows sign-in people are back without
  noticing; the others type a password once. An update therefore runs outside office hours.
- **Automatic log-off** follows the practice's own settings, including a user's own time. What counts as use is a key, a click or a touch.
  What the page does by itself is marked `Openpms-Background: true` and doesn't count.
- One minute before the end a quiet bar says so, with **Stay signed in**.
- **At the end the screen is covered, not thrown away.** The page blanks the data, keeps what was typed in memory, and asks for the
  password. The same person goes on where they were. When another person signs in, the first
  person's typed text is dropped at once, and the page starts clean. So nothing of one person lies in the memory of another's session.
- **What saves by itself waits under the cover.** The numbers of a perio exam and the note of a pay period go out once the same person is signed
  in again. Nothing that was typed on one person's page is saved in the name of another.

### 3.3 Several people at one computer

Operatories and the front desk share computers. So there are two kinds of workstation, chosen once per browser by someone with the Setup
permission:

| | Own computer | Shared computer |
|---|---|---|
| Sign-in | Without a question | Names or badge, then password |
| Who | One person | **Switch user** covers the screen and shows the names |
| After a switch | | The next person sees the same address with their own rights. Coming back shows one's own last page |

**A tab can never write under the wrong name.** All tabs of a browser share the cookie. Each page also sends the number of the session it was
opened in. If another person has signed in since, the web server answers 409 `another_user`, and the tab covers itself and says who is
signed in now.

**A second person signs** (a dentist under a hygienist's note, an instructor): a small sign-in inside the signature box. The web server opens
that person's session, sends it as `Openpms-Signer` with the one save, and ends it. The page knows only a number for it, and wrong
passwords count as at the sign-in. The first person stays signed in, and all but the signature is theirs
([web-server.md](web-server.md#a-second-person)).

**A patient holds the tablet** to read and to sign. **Hand to patient** hides the whole page, in every tab of that browser, and shows only what the patient is to see.
Neither a key nor the button Back leads out of it, and a page that is loaded anew begins with the sign-in. As soon as the patient has signed, the session ends.
**Give back** ends it too. The web server holds the session meanwhile: it answers one of the saves that were named for the patient, the reads named with them, and nothing else, for 30 minutes at the most
([3.6](#36-in-a-patients-hands), [web-server.md](web-server.md)). Where it can't do that yet, the button says so and hands nothing over. After either of them somebody of the staff signs in with a password; the Windows account of the computer isn't offered, where there is a form.
The same person goes on where they were.
If something that was filled isn't saved, **Give back** asks the patient first. Five minutes before the end, and again two minutes before it, a line says so; the second one has **I need more time**
as long as the web server gives any.

### 3.4 Forged requests

Every request that changes something needs all three: the cookie (`SameSite=Strict`), a header with a secret the page got at sign-in, and
`Sec-Fetch-Site: same-origin` (or a matching `Origin`). If one is missing, nothing is passed on.

### 3.5 Who did it

The API writes the practice's audit trail, with the user and the computer. The web server adds nothing of its own about patients. It tells
the API what only a client can know: that something was printed (`logPrinting`), that a copy of the schedule was opened
(`logScheduleCopyUse`).

### 3.6 In a patient's hands

A patient reads and signs on a tablet or a computer of the practice, with the session of whoever handed it over. **The web server holds it so,
and the page shows what is so**: what a page covers is still there for whoever asks the server another way.

| Question | Decided |
|---|---|
| What can be asked | One save of one record, or one of up to five between which the patient chooses, and the reads that the paper needs, all named by the staff's page at the moment of handing over, each held to its record, and only kinds that are on a list. Nothing else, in no tab and for no program |
| How often | Until an answer says that it is done. In doubt only the very same again, so that nothing else is signed in place of a lost answer |
| How it ends | With the session: when it is given back, after the practice's time without use, and after 30 minutes, or the two times 15 more that a patient can ask for. There is no request that takes it back, as the patient could send it too |
| Who gets the browser back | Somebody of the staff who signs in with name and password. The Windows account of the computer isn't taken there, as it says nothing about who holds it now |
| What remembers it | The session; the browser, by a mark that scripts can't read, so that neither the session's end nor a restart opens it; and the address, only to leave out the Windows account for another browser on that computer |
| What an address never does | Refuse name and password. Many computers can come from one address, and a tablet that was forgotten in a patient's hands must not keep others out |

## 4. Permissions

| Level | What it does | Weight |
|---|---|---|
| The API | Checks every request | The only one that counts |
| The page | Knows the rights from `getAuthMe` | Shows before the click what will happen |
| The web server | Checks only "is signed in" and "is on the list" | So rules stand in one place |

**What the screen does without a right.** A missing right doesn't hide an entry. It stays in its place, with a lock, and says which
permission is needed. Only what the practice has turned off for everybody is hidden. This is the Windows app's rule too, so people are told
the same in both.

- Dates count too: with a right that ends after 7 days, the button for an older payment is grey and says why.
- Clinics: lists and menus offer only the clinics the person may work in.
- Masked numbers and birth dates stay masked as the API sends them. **Show** asks the API again.
- When rights change, the page asks `getAuthMe` again, without a new sign-in.

## 5. How data comes to the screen

**One screen, one request.** The API has an operation for each large screen, with everything on it. The page uses those first.

| Screen | Operation |
|---|---|
| Appointment book | `getAppointmentPeriod`, `getWaitingRoom` |
| Appointment | `getAppointmentEdit`, `saveAppointmentEdit`, `moveAppointment` |
| Family, Account, Treatment Plan, Chart, Imaging | `getFamilyModule`, `getAccountModule`, `getTreatPlanModule`, `getChartModule`, `getImagesModule` |
| Payment, Claim | `getPaymentEdit`, `savePayment`, `getClaimEdit`, `saveClaimEdit` |
| The lists of setup (providers, definitions, codes) | `getReferenceData`: all in one request at the start, then only what changed |

**Rules for the page's code**

1. Data from the API lives in TanStack Query, in memory, and nowhere else.
2. What belongs to the screen only (an open panel, a sort order) lives in the address when somebody could want to come back to it, otherwise
   in the component.
3. The page works out no amount that is saved or printed. Sums, estimates, balances and aging come from the API. A running total while
   somebody types is shown as *not saved*, and the saved answer replaces it.
4. Money is kept in cents, dates in the practice's time zone (`TimeZone` of `getCapabilities`), never in the computer's.
5. A save names the screen it belongs to (`Openpms-Screen`), and the answer brings the new state of that screen. No second request.
   Which screens a save can bring along the specification says (`x-screens`, in `web/src/api/screens.ts`); the API refuses any other, so those are read again.
6. Every save has an `Idempotency-Key`. The same save sent again after a lost answer has the same key, also when another one was tried in
   between, so a second click or a retry can't save twice. Another text or another file is another save, with a key of its own.
7. Long lists are fetched in pages and drawn only where they are seen.

**Start of the app.** Session, `getReferenceData` and the first screen are asked for at the same time. The program code is split by module:
opening Accounting for the first time loads Accounting. The modules next to the current one are loaded quietly when the computer is idle.

## 6. Live updates

**What a colleague saves appears by itself.** The API tells on one stream (`streamEvents`) what changed, without the content.

```mermaid
sequenceDiagram
  participant Other as Another client
  participant API
  participant Web as Web server
  participant Tab as Each tab
  Other->>API: moves an appointment
  API-->>Web: event: an appointment changed, number 5012
  Web-->>Tab: the same event, on the tab's stream
  Tab->>Tab: which shown screens does it touch?
  Tab->>Web: read the day again (If-None-Match, Background)
  Web->>API: the same, with the user's token
  API-->>Tab: the day as of 5012, or 304: nothing new
```

- **One stream from the API for each session**, shared by all tabs of that browser. The API sends only what this person may know.
- **Which screen an event touches** is not written by hand. The specification says it for each screen (`x-changed-by`), and a script makes the
  table from it.
- **Nothing is read twice.** Each answer carries its place in the series of events (`Openpms-As-Of`). An event older than what is shown is
  ignored. While a save is on its way changes wait, for they may be its own, and its answer brings the screen. Five seconds at most,
  and whatever becomes of the save: what somebody else has changed meanwhile is read late, never lost. What comes close together, as the many events of one save, is one read.
- **What nobody tells of isn't kept.** Some reads have no `x-changed-by`, and the page that reads them names no events either (`old` of `useApi`). Such an answer is read anew each time that
  something opens, and after each save of one's own; until it is there, a window that opens shows nothing of what was before. Parts of one page that ask for the same within 2 seconds share one
  answer. `python3 tools/check_reads.py --list` names them, for each costs a request at each opening; and the check fails where a page keeps an answer without `useApi` and doesn't say what makes it old.
- **Nothing is missed.** The stream says every 5 seconds how far it is. When three of these are missing, the tab shows that changes may not
  show, and connects again from where it was. On `reset` or `system.changes_unknown` everything shown is read again.
- **Typing is never disturbed.** A form with unsaved text isn't overwritten; it gets a line "Changed by someone else just now" with **Show**
  ([section 7](#7-two-people-one-record)).
- **Hidden tabs** keep the events and read only when they are looked at.

Goal: a change made elsewhere is on the screen within 2 seconds.

**Which patient is selected** is told from window to window in the same browser without the server (`BroadcastChannel`, the number only).

## 7. Two people, one record

The API answers each record with its version (`ETag`) and refuses a save of an older one (412). So nothing is ever overwritten unseen. What
the page makes of it:

| Case | What the person sees |
|---|---|
| The other change touched other fields | "Phone was changed by someone else at 10:42. Your change to Address is kept." One click saves both |
| The same field | Both values side by side; choose one; save |
| Money, claims, signed notes | Never put together by the page. The new state is shown with the typed values beside it, and the person enters them again where they still fit |
| The record was deleted | What was typed stays, to be copied |
| `record_busy` (409): two saves in the same moment | The page tries again by itself, twice, with the same key |
| `save_in_doubt` (409), or no answer at all, to a save **with** a version | "It may have been saved. Look before you save again", with the record beside it. Never repeated by the page, except what it saved by itself: that goes again as the very same, with its key (owner, 2027-01-01) |
| The same to a save **without** a version: it makes something new, or does something | The page is closed under a question: "No answer came, so the payment may be saved already. Press Save again: it is saved only once. Then you can change it." So it is after a fault of the server too (500, 502, 504, or a 503 that can come halfway: `save_stopped`, `database_unavailable`, `settings_unavailable`), as a part may be stored; it begins "Something went wrong" then. A refusal before anything was done leaves the page open and shows its words: `api_unreachable`, any other 503 that names its reason, another company's no. The button sends that very save, with its key, whatever stands in the fields. With the answer the page goes on as after any save. Who leaves instead is warned first (owner, 2027-01-01) |
| `idempotency_in_progress` (409): sent again while the first try still runs | The same as in doubt: "It is still being saved". The save keeps its key, or the next try would do it twice |
| A claim somebody has open | `getClaimEditLock` says who, before one starts |

An appointment dragged to a place that was taken a moment ago goes back to where it was, with the reason.

## 8. Errors and outages

### 8.1 One way to say what is wrong

The API answers every error with a code and a sentence. The page has one place that turns codes into what to do next. Three forms only:

| Form | For |
|---|---|
| At the field | The value can't be right; the text says what would be |
| A bar at the top of the page or panel | The save was refused; what was typed stays |
| A bar across the window | The connection; changes don't show; signing out soon |

No error is only a color. No error window must be clicked away, except before something that can't be undone.

### 8.2 When something is away

| What is away | What goes on | What the person sees |
|---|---|---|
| The network to this computer | The open page stays readable, marked "As of 10:42 AM". Typed text stays. Nothing can be saved | The bar, with a count until the next try |
| The web server | The same. After its return the page signs in again and keeps the typed text | The same |
| The API | The web server still answers. The copy of the schedule is offered | "Open PMS can't reach its server" and **Schedule copy** |
| The directory | Open sessions go on | Only on the sign-in page |
| The event stream | Everything, but changes of others don't show by themselves | "Changes may not show. Reload" |
| The helper | All but the sensor | The button for X-rays says so, with the steps to start it |
| A scanner or printer in the network | All else. Upload and the camera take the scanner's place, the print dialog the printer's | Its name and what it answers: out of paper, cover open, no answer |

Nothing is saved later by itself. A queue of saves, sent when the server is back, would write old values over new ones, and nobody would
know whether a payment was taken. The one exception is X-rays just taken ([section 11.3](#113-taking-x-rays)).

### 8.3 The schedule while the server is away

The Windows app keeps a locked copy of today's and the next working day's schedule on each computer. A browser can't do this as safely: it
has no key store tied to the Windows user, and its storage may be cleared. So, in this order:

| | Who keeps it | Helps when | Protected by | When it comes |
|---|---|---|---|---|
| **A** | The web server, encrypted, renewed every 15 minutes | The API or the database is away | The server's key store; for a session that was open before. Whether others get in with their Windows password is open ([the page](pages/schedule-copy.md#open-questions)) | Phase 2 |
| **B** | Paper: the web server prints the next day's schedule each evening to a chosen printer in the network | Everything is away | A locked drawer | Phase 2 |
| Until the Windows app goes | Its own copy on each computer | The server or the network is away | The Windows user's own key | There already |
| Not done | The browser's own storage | | Nothing a practice could rely on. If ever wanted, it is a decision of its own ([decisions.md](decisions.md#copy-of-the-schedule)) | |

Decided by the owner on 2026-12-31 ([decisions.md](decisions.md#copy-of-the-schedule)). The printout is off until the practice chooses a printer and a time.

All copies are read only, hold at most the days the practice's settings say (`ScheduleCopyOn`, `ScheduleCopyMinutes`,
`ScheduleCopyDaysAhead`), are deleted after their last day, and each opening is told to the audit trail when the API is back.

## 9. Files and images

### 9.1 Two kinds of picture

| | For looking quickly | For reading |
|---|---|---|
| Used in | Lists, mounts, the chart's strip | The opened image |
| What is sent | A small picture the web server makes, in the size it is shown at, 8 bit | The full image, every pixel, 16 bit where the original has it, without loss |
| Size, usual | 10 to 120 KB | 1 to 5 MB |
| Operation | `getDocumentFile`, made smaller by the web server | `getDocumentFile`, decoded by the web server where the browser can't |

- **The first look is fast, the real one follows by itself.** The opened image shows the small picture at once and sharpens when the full one
  is there. Until then it says "Loading full image", so nobody reads from a small one.
- **Brightness, contrast, filters, measuring** run on the graphics card in the browser (WebGL2), on the full depth. They are saved where the
  Windows app saves them (`saveImageAdjustments`, `createImageDraw`), so both apps show the same picture.
- **The same picture in both apps** is a test: a set of made-up images is drawn by both and compared.
- **DICOM** is read by the web server. The browser gets pixels and the few values needed to show them, never the file's own header.
- **Large series** (18 images and more): the mount opens with small pictures; the full ones are fetched one ahead of the person.
- The web server keeps small pictures in memory for a while, never on disk. Each request still asks the API whether this person may see the
  image; only the work of making it smaller is saved.
- Three-dimensional scans open in their own program: by its web-style link where it has one, later through the helper.

**Tried** with made-up 16-bit images, not yet on a tablet: [image-viewer.md](image-viewer.md).

### 9.2 Other files

PDFs open in a viewer inside the page. Office files and unknown kinds are only offered as a download. Nothing that could run is shown:
the API answers such files as downloads, and the web server adds `nosniff` and a closed sandbox.

Uploads: drag onto the page, paste, choose, or scan ([section 9.4](#94-scanning-documents)). The file goes to the API with a key made once
(`uploadDocumentFile`), so a broken upload can be repeated without a second copy; then it is recorded (`createDocument`).

### 9.3 A folder that is watched

Some programs put their pictures into a folder. In Chrome and Edge the page can read a folder that the person has chosen, as long as the page is open
([File System Access](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access)). That does what **Import Automatically** does in
the Windows app. The browser may ask for permission again on another day. Firefox and Safari don't have it; there one uploads.

### 9.4 Scanning documents

**The web server scans, not the computer.** Many scanners and printers with a scanner in the network speak **eSCL**, also called AirScan or AirPrint
scanning: a few requests over HTTP, with answers in XML, and no driver. Its description is
[published by the Mopria Alliance](https://mopria.org/specifications). So nothing is installed on any computer, and a tablet can scan too.

| Way | For |
|---|---|
| **A scanner in the network** | Insurance cards, letters, forms with many pages |
| The camera of a tablet or phone | One page, a card, away from the desk |
| A file | Everything else, also what a scanner's own program has saved |
| Not supported | A scanner attached to a computer by USB. The owner, 2026-12-31: *"USB scanners: don't need to support it"* |

**How a scan goes**

```mermaid
sequenceDiagram
  participant P as Page
  participant W as Web server
  participant S as Scanner
  P->>W: what can this scanner do?
  W->>S: ScannerCapabilities, ScannerStatus
  P->>W: scan: feeder, both sides, 300 dpi, gray
  W->>S: new scan job
  loop until there is no more page
    W->>S: next page
    S-->>W: one page
    W-->>P: one more page is there
    P->>W: show it
    W-->>P: the page
  end
  P->>W: file it: patient, category, pages in this order
  W->>W: one PDF, filed with the API
```

- **Set up by address.** Setup has a list of scanners: name, address, which computers offer it first. Nothing searches the network. **Test** in
  Setup asks the scanner what it can do. It connects only to private networks ([web-server.md](web-server.md#scanners-and-printers-in-the-network)).
- **Feeder and both sides** are offered when the scanner says it has them. Some scanners say so wrongly or deliver only the front sides; the first scan of both sides shows it.
- **Pages are shown before they are filed.** One can turn, move, drop and add pages. Until then they are in the web server's memory only and are gone
  after 15 minutes.
- **HTTPS where the scanner has it.** Scanners make their own certificates, which nobody has signed. So Setup shows the certificate's mark once, and
  from then on only that certificate is accepted. Where a scanner speaks only HTTP, Setup says that pages cross the office's network unlocked.
- **A scanner that asks for a name and password** isn't supported in the first version, nor one that wants a code typed at the scanner itself. The
  page says that it asks. Whether scanners do so over eSCL is not verified. `crates/scanning` can sign in already, and only over HTTPS.
- **The page can't name an address, and neither can a scanner.** The page names a scanner from the list. No redirect is followed, and of the address
  a scanner gives a job only the path is used. Otherwise the web server could be used to reach other machines.
- **Busy** is said with the scanner's name. A job that was left is ended, so that the next person can scan.

**Which scanners.** The open source program [sane-airscan](https://github.com/alexpevzner/sane-airscan) keeps a list of tried devices: 207, of them 138
with eSCL, mostly office printers with a scanner. Of the seven on it that are only scanners, four speak eSCL (two of them only over USB) and three
only WSD, a protocol of Windows. For the common desktop sheet scanners of other makers nothing could be found out; many are attached by USB. So before buying one, the words
*AirPrint scanning* or *eSCL* must be in its description. WSD is not planned.

**Spike 8** proves it with one scanner.

## 10. Printing and PDF

**Paper must look the same from both apps.** Practices have forms, labels and statements set to the millimeter. So printing never means
printing the web page. Lists, the appointment book, labels and cards are drawn by the browser from their data ([why](decisions.md#paper)); all else goes this way:

| Step | What |
|---|---|
| 1. Fill | The API fills the layout: `fillSheet`, `fillClaimForms`, `getStatementPdf`, the rows of a report |
| 2. Draw | The web server draws a PDF from it, with the positions the layout says. Statements and receipts come as PDF from the API and aren't drawn again |
| 3. Show | The PDF opens in the page's viewer |
| 4. Print | One of the two ways below |
| 5. Note | `logPrinting` tells the audit trail |

- **Drawing** uses one library, Typst, for running text and for placed fields. Alternatives: [decisions.md](decisions.md#paper).
- **Fonts.** Layouts name Windows fonts. Those can't be shipped with a Linux server. Free fonts with the same letter widths are used
  (Liberation for Arial, Times New Roman and Courier New, Carlito for Calibri); a practice that owns others can add them to a folder. A
  layout that uses a font without a match is named in a check at setup. Until a practice adds the real one, another font can stand in for it: lines
  stay where they were, but right edges and line breaks can move. This concerns every table and label, as they use Microsoft Sans Serif, which has no
  free match.
- **The tooth chart on paper** is drawn by the browser and sent along. A PDF made without a browser uses the flat chart.
- **Letters from Word templates** are filled by the page, in the browser, when they are `.docx`. The template and the values come from the API as they are,
  the page adds no words, and the letter with what it says of a patient passes through no further program. The result is a Word file; a PDF of it, later,
  is made from that same file, so there is one merge and not two that could differ. What can't be filled is said before; a template with macros or with
  links to outside is refused. Older `.doc` templates have to be saved as `.docx` once.
- **Which printer** is set per computer and kind of paper, in the records the API already has (`listPrinters`, `setPrinter`).

**Two ways to the printer, neither with a program on the computer**

| | The browser prints | The web server prints |
|---|---|---|
| To | The printers of this computer | Printers in the network |
| How | The print dialog. Or without it: the browser's policy `SilentPrintingEnabled` | The print system of the server, which knows the printers and their drivers (CUPS, over IPP) |
| Good for | The ordinary sheet at one's own desk | Labels, receipts, another tray, another desk, a tablet, the evening's schedule |
| Against | With the policy there is no choice left: always the computer's default printer with its default settings, for every website | The printer must be in the network; the server's administrator adds it once |

**The policy** is set by the practice's administrator, for each computer or for all. It exists in
[Edge on Windows and macOS from version 144](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-browser-policies/silentprintingenabled) and in
Chrome's [own list of policies](https://github.com/chromium/chromium/blob/main/components/policy/resources/templates/policy_definitions/Miscellaneous/SilentPrintingEnabled.yaml),
there for all desktop systems and ChromeOS from version 144. Firefox and Safari aren't covered.

**What is asked of a helper then?** Looked at one by one:

| Need | Without a helper |
|---|---|
| One printer, no dialog | Policy |
| Labels on a second printer | The label printer in the network. If it hangs on USB: the dialog, or that computer's default printer is the label printer |
| Another tray | Printer in the network; the tray is a printer of its own in the server's print system. Else the dialog |
| At another desk, from a tablet | Printer in the network |
| A printer on USB at another desk | Not possible |

So **printing needs no helper.** What is left over, a second printer on USB, keeps the print dialog.

- The choice in the page is honest: a printer that this computer can't reach isn't offered.
- The network's printers get patient data. They are reached locked (IPPS) where they can.

**Spike 3** proves the paper with one statement, one claim form and one label, laid over the Windows app's. **Spike 8** proves both ways to the printer.

## 11. Devices and the helper

### 11.1 What works without a program on the computer

| Need | In the browser and the web server | What is left for the helper | Until then |
|---|---|---|---|
| **X-ray sensor** | **No.** A device on USB with its maker's driver | **Its reason to be**, phase 4 | Windows app |
| Document scanner | Yes, in the network ([section 9.4](#94-scanning-documents)) | Nothing. On USB: not supported | |
| Printing | Yes ([section 10](#10-printing-and-pdf)) | Nothing | |
| Intraoral camera | Yes, as a normal camera. Its button only if it types a key | The button, phase 6 | A click or a key |
| A folder that is watched | Chrome and Edge, while the page is open ([section 9.3](#93-a-folder-that-is-watched)) | Nothing | |
| A file for another program | The browser saves it into the folder that is set there | Nothing | |
| Picture of another program's window | Windows+Shift+S, then paste | Nothing | |
| Card terminal at the desk | Those driven over the internet through the API | Those with a program on the computer, phase 5 | Windows app |
| Typing a card number | **Never into our page.** The processor's own page opens, or a saved card is used | | |
| Opening other programs with the patient (imaging, 3D) | Those that register a web-style link | The others, phase 6 | Windows app |
| Signature pad on USB | Mostly not. Finger, pen or mouse on the screen works | Perhaps, phase 6 | Sign on a tablet or touch screen |
| Accounting program on the computer | No | Phase 6 | Windows app |
| Badge reader | Yes: it types like a keyboard | | |
| Phone calls (softphone) | Possible in principle (WebRTC), if the phone system offers it | Nothing known, phase 7 | Desk phone; the page shows who is calling |
| Dictation microphone | Yes | Its button, phase 6 | Browser |

### 11.2 The helper

**One small Windows program for computers with an X-ray sensor.** The owner, 2026-12-31: *"Yes, build the small helper program for windows."* It is
designed on a page of its own: [helper.md](helper.md). In short:

- **It calls the web server, not the other way round.** No port is open on the computer, no browser permission for local programs is needed, and it
  works with every browser.
- **Paired once per computer** with a code that someone with the Setup permission types into the web app.
- **It does only what the person at the browser beside it asks**, from a fixed list of jobs. In phase 4 the list is: take X-rays.
- **It is signed and updates itself** from the practice's own web server.

Why not let the page talk to a program on `localhost`? Chrome asks the person for permission when a website reaches into the local network or
computer ([Local Network Access](https://developer.chrome.com/blog/local-network-access)), rules differ by browser and change, and any
website could try the same door. Products called "web TWAIN" work that way. The full comparison, and what the helper is written in:
[decisions.md](decisions.md#the-helper).

### 11.3 Taking X-rays

The person chooses mount and slot and clicks **Take X-rays**. The web server tells the helper beside that browser to arm the sensor, for this patient
and this slot. Each image goes from the sensor to the helper, from there to the web server, and is filed with the API (`uploadDocumentFile`,
`fileCapture`). The page shows it in its slot and the next one is armed.

- **An X-ray is never lost.** The patient was exposed for it. The helper keeps each image, encrypted, on the computer until the API has filed it.
  Images left over are listed under **Unassigned captures**.
- **Which patient and slot an image belongs to** is fixed when the sensor is armed, not when the image arrives.
- **Spike 4** proves one sensor source from click to filed image.

Everything else, with the failures one by one: [helper.md](helper.md).

## 12. Drawn screens: schedule, tooth chart, perio

| Screen | How it is drawn | Why |
|---|---|---|
| **Appointment book** | Normal page elements, placed by time and column. Only columns in view are drawn. Dragging moves a copy and asks the API at the drop (`moveAppointment`) | A day has some hundreds of boxes, which browsers draw easily; elements can be read by screen readers and tested. **Spike 5** with 30 columns and 400 appointments; if it stutters, the boxes go on a canvas |
| **Tooth chart** | WebGL without a library (`web/src/ui/tooth-chart`), with the tooth models and the straight-on view of the Windows app, refined, in a look of its own ([decisions](decisions.md#14-tooth-chart)); where nothing can be drawn, a list that says the same in words | It must be recognized at a glance. [Spike 6](obstacles.md#what-spike-6-showed-2026-12-31): it does |
| **Perio chart** | The numbers as a grid of our own, the graph in SVG | Typing speed counts most |
| **Ortho chart, growth charts, graphs** | SVG | Few shapes |

Rules for all: the drawing takes its colors from the same definitions as the Windows app, can be worked by keyboard, and has a list beside it
that says the same in words.

**What is drawn is decided in one place.** Which procedures color which surface, in which order, is a set of rules in plain TypeScript
without any drawing, tested with examples from the Windows app.

## 13. Look, themes and accessibility

- **One shared set of parts** (buttons, fields, grid, panels, bars), built first, used by all modules. Nobody styles a button alone.
- **Colors, sizes and distances are variables** with names by purpose (`web/src/ui/tokens.css`). A dark look comes later, from the same names. The practice's own colors
  (statuses, operatories, providers, categories) come from the definitions; text on them turns black or white by itself, by contrast.
- **Three densities:** dense (front desk, mouse), normal, and touch (tablets; targets of at least 44 pixels). The density follows the device
  and can be set per computer.
- **Measured against WCAG 2.2 AA.** All by keyboard, visible focus, labels read out, nothing said by color alone, text up to 200 percent
  without loss. Every page is checked by axe-core in the tests; the appointment book and the chart also by hand with a screen reader.
- **Words** are American English. They stand in one place per module, so a translation is possible later. Patients' languages on forms and
  letters come from the practice's own translations, as now.
- **Browsers.** Full: Chrome and Edge, the current version and the one before. Without printing that skips the dialog and without
  watched folders: Firefox and Safari, the current version and the one before. Older ones get a page that says so.

## 14. Speed

Times from the click until one can read what one came for, on a cabled office computer, with 30 people working. They are goals; the first
measurement confirms or corrects them.

| | Goal | At most |
|---|---|---|
| First visit, everything new, to the sign-in page | 1.0 s | 2.0 s |
| Signed in, to the first screen, program files known to the browser | 0.6 s | 1.2 s |
| Another day in the appointment book | 150 ms | 300 ms |
| Another patient in Family, Account, Treatment Plan | 150 ms | 300 ms |
| Another patient in Chart, without images | 200 ms | 400 ms |
| A letter typed in Select Patient | 80 ms | 200 ms |
| A save, until the screen shows it | 200 ms | 500 ms |
| A colleague's change, until it shows | 1 s | 2 s |
| A full-mouth series, all slots as small pictures | 0.5 s | 1.0 s |
| One full X-ray, sharp | 0.4 s | 1.0 s |
| Drag in the appointment book | 60 frames a second | never below 30 |
| What the web server adds to a request | 3 ms | 10 ms |

**How they are held**

- One request per screen; unchanged answers come back as 304 without content.
- Program files have a mark of their content in the name and are kept by the browser for a year. They hold no patient data.
- First load at most 250 KB compressed for the frame, 200 KB for a module. The build fails above it (`web/tools/size.mjs`). It names the ten largest
  parts of the frame. What only some pages need comes with them, and a panel that any page may open comes a moment after the first page, as Select Patient does.
- Pointing at a day in the calendar for a moment starts loading it. Patients are not loaded ahead: opening a patient is written in the audit
  trail, and a line there must mean that somebody opened the patient.
- Lists draw only the rows in view.
- The web server measures each request by operation; the browser sends its own times without any content ([section 18](#18-watching-it-run)).

## 15. Security

**What is at stake** is health data of a whole practice, and the right to act in a person's name.

| Threat | What stands against it |
|---|---|
| A foreign script in the page | Content Security Policy without any foreign source, no inline script, Trusted Types; React writes text, never HTML; formatted e-mail is shown in a closed frame without scripts. Its pictures on the web load only after **Show Images**, in a frame of their own (below) |
| A stolen cookie | `HttpOnly`, `Secure`, `__Host-`; short idle time; a list of one's open sessions with **Sign out** (`listAuthSessions`, `revokeAuthSession`) |
| A forged request from another site | [Section 3.4](#34-forged-requests); the page can't be framed by others |
| Guessing passwords | One count for both apps, in the API; slower answers per address |
| Someone at an unattended screen | Automatic log-off, a key to lock at once, shared-computer mode |
| A request the page would never make | The list of operations; the API checks each one anyway |
| The web server taken over | It runs without rights on the system, has no database access, and holds only the sessions of who is signed in. Its certificate can be withdrawn in one place. It is the most valuable target, so it is small, has few dependencies, and is meant for the office network and VPN only |
| A poisoned dependency | Few of them, locked versions, license and advisory checks in every build (`cargo deny`, `npm audit`), no install scripts, updates by hand on purpose |
| A wrong patient | Name, age and picture stand on every patient page, the bar has another color on a page that doesn't follow the selected patient, and saves go to the record the page shows, never to "the current patient" |

**The policy, as sent**

```text
default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; media-src blob:; font-src 'self';
connect-src 'self'; worker-src 'self'; frame-src 'self' blob:; form-action 'self'; base-uri 'none';
frame-ancestors 'none'; trusted-types filter-worker read-xml; require-trusted-types-for 'script'
```

Beside it `Permissions-Policy` names what of the computer the page may ask for: the camera for photos and the microphone for dictation, each for our own page alone and only after the person has
allowed it in the browser. The place of the computer, payments, and devices on USB, serial lines or Bluetooth are off.

**One empty page has another policy**, `/message-frame`. The pictures that a received e-mail has on the web stand in it, once somebody has pressed Show Images
([email-compose.md](pages/email-compose.md#a-formatted-message)):

```text
default-src 'none'; img-src https: blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-same-origin
```

It allows pictures and nothing else, no script above all, and only our own page can frame it. It is the same for everybody, asks for no sign-in and has nothing of the message. Before the message goes in, the page adds a second policy
that names just the places of its pictures, so that none of them can send the browser on to another one. The page itself stays as closed as before.

Nothing else is loaded from other servers: no fonts, no counting, no error service. Outside pages that are part of the work (electronic
prescriptions, patient financing, card entry) open in their own tab at an address the API gives.

**Only inside the office.** The first versions are meant for the office network and VPN. Opening it to the internet would need a second
factor and a review of its own; setup says so and has no switch for it ([decisions.md](decisions.md#19-reach)).

**Before the first real use:** a review by someone who didn't write it, against the OWASP Application Security Verification Standard, level 2.

## 16. Patient data: where it is and where it never is

| Place | Rule |
|---|---|
| Browser memory | Yes, while signed in. Emptied at log-off and when another person signs in |
| `localStorage`, `sessionStorage`, IndexedDB, caches of a service worker | **Never.** `npm run look` opens the pages in a browser and then looks there |
| The browser's disk cache | Never: every answer with data has `no-store` |
| Addresses | Only record numbers: `/patients/912/account`. Never a name, a birth date or what was searched for |
| Title of the tab | Module and number, "Account 912", because browsers keep titles in their history. The name stands in the page |
| The browser's own memory for typed text | Turned off for all fields (`autocomplete="off"`). The setup guide lists browser settings for a practice: no cloud spell checking, no cloud translation, no syncing of history, no unknown extensions |
| Downloads and exports | Only where the person asks for a file and has the right. The page says that the file now lies on the computer |
| The web server's memory | While a request runs; small pictures for some minutes; scanned pages until they are filed, 15 minutes at most |
| The web server's disk | Only the encrypted copy of the schedule ([section 8.3](#83-the-schedule-while-the-server-is-away)) |
| Logs and measurements | Never. Addresses are logged by their pattern: `/patients/{PatNum}/account` |
| The helper's disk | X-rays not filed yet, encrypted with a key of that computer ([helper.md](helper.md#the-locked-store)) |
| Scanners and printers in the network | What passes through them. Jobs are deleted after printing; the page names a scanner that speaks without encryption |

What is kept in the browser: which computer this is, its density. Nothing else.

**How a screen is arranged** (widths, sort orders, saved lists) belongs to the user and goes with them to another computer. It is kept in the
API's user settings (`setUserOdPrefs`).

## 17. Installing and updating

**What a practice installs**

| | |
|---|---|
| On the server | One program file, one service, one settings file, from [one package](../packaging/INSTALL.md). Linux, 64 bit, beside the API or on a computer of its own |
| Needs | The API in a version that has the operations of the modules in use; a name and a certificate for HTTPS that the office's computers trust; for sign-in without a question a service account in the directory |
| On computers | Nothing but a browser. The helper where there is an X-ray sensor |
| In the network | Scanners that speak eSCL; printers for labels and other trays |

`openpms-web-setup check` looks at all of it before the first start and says in plain words what is missing: the certificate, the clock, the
directory, the API and its version, the fonts.

**The practice's settings are in Open PMS** and are changed there. The settings file holds only what the server needs to start: addresses,
names of keys. No secret stands in it; those are in the system's key store.

**Updating**

1. The new program file is put beside the old one; its signature is checked; the service restarts on it. If it doesn't come up, the old file runs
   again by itself. Going back later is one command.
2. Open pages are told "A new version is ready". They reload at the next change of page when nothing is unsaved. No one is thrown out of a
   form.
3. The program files of the version before are still served for a day, so that an open page doesn't break.
4. The web app and the API may be of different age: at the start the web server asks `getCapabilities`. A module whose operations the API
   doesn't have yet says so and points to the Windows app. The API only ever adds, so a newer API is no problem.
5. Nothing looks for updates at anyone's server unless the practice turns that on.

## 18. Watching it run

| What | Where | Without |
|---|---|---|
| Requests: pattern, operation, result, time, a request number, the user's number | The system's log | Patients, addresses with numbers, content |
| Counts and times by operation, sessions, streams, helpers | `/metrics`, only from the server itself or a named address | The same |
| Errors in the page: what kind, where in the code, which version | The web server's log | Values, texts of the page |
| Is everything reachable: API, directory, certificate days left | `/healthz`, and the page About | |

Each error shown to a person has the request number, so support can find it. Nothing is sent anywhere else.

## 19. Testing

| Level | What | How |
|---|---|---|
| Units | Each rule by itself: what colors a tooth, how a time bar is laid out, money, dates, what a form sends, what an event touches | Vitest without a browser: `npm run test:unit`, all together in seconds |
| Parts | The shared controls: keyboard, focus, reading out | Testing Library, axe-core, pictures compared |
| Pages | Each page with made-up answers that are checked against the specification | Vitest in a browser, mock answers (MSW) |
| Web server | Sessions, the list of operations, headers, refused requests, logs without patient data | Rust tests with a stand-in API |
| Whole | The five everyday tasks and one journey for each page, in the engines of Chrome, Edge, Firefox and Safari | Playwright against the API's trial server with its made-up practice |
| Speed | The budgets of section 14 | The same, with 30 simulated people |
| Paper and pictures | PDFs and X-rays against those of the Windows app | Compared point by point, with allowed differences listed |
| **Parity** | The same task done in both apps on the same data; then the records and the audit lines are compared | A script for each page before it is called done |
| By hand | The owner does ten everyday tasks at the end of each phase, without help | [plan.md](plan.md#the-test-with-the-owner) |

**Which suite a test is in, its file's name says.** `one.test.ts` is a unit test: it needs nothing around it, no page, no network and nothing that another
file left behind, for these files share their modules and run in any order. Every other test, usually `one.test.tsx`, is in the suite of the pages
(`npm run test:page`). So each test is in exactly one. A unit test that asks for a page or the network is red and says what to do. `npm run test` runs both.

Whoever changes something runs all unit tests, and the page tests that the change reaches: `python3 tools/reached.py --since origin/main --page` names them. A rule gets its cases as unit tests; a page's test shows that the
page asks the rule, and what it does with an answer, a refusal and silence.

Every request of every test is held against the API's specification (`web/src/api/requests.json`, `web/src/app/tests-requests.ts`). One that doesn't fit is
refused, as the real server would, and makes its test red, whatever the test's own made-up server would have said.

The API's trial server is a copy of the API with a made-up practice, for trying clients
([described in the Windows app's repository](https://github.com/Marysville-Dental-Center/OpenPMS-Dental/blob/main/docs/specs/api-trial.md)). For tests there,
the web server has a development sign-in: it is compiled in only with a build option, and release builds refuse that option.

All tests use invented people. Tests remove what they make.

## 20. Code layout

```text
Cargo.toml            Rust workspace
crates/
  web-server/         the program: pages, sessions, passing on, events
  api-client/         mutual TLS, tokens, the generated list of operations
  paper/              PDF from filled layouts, printers in the network
  scanning/           scanners in the network (eSCL)
  helper-protocol/    the jobs, shared by server and helper
  helper/             the Windows helper
  pixels/             reads the images of a chart, makes small pictures and the files of X-rays
web/
  src/app/            frame, addresses, session, search, selected patient
  src/ui/             the shared parts; no patient words in here
  src/api/            generated types, queries, events
  src/modules/        appointments, family, account, treatment-plan, chart, imaging, manage, reports, crm, setup, ...
  dev/, tools/        a made-up web server to work without the real one; checks of size and looks
  e2e/                Playwright                                   (comes with the first journey)
tools/                scripts: inventory, parity, checks
docs/
```

**A module imports from `app`, `ui` and `api`, never from another module.** What two modules need moves to `ui` or `api`. A check in the build
enforces it. That is what lets several people or helpers work at the same time ([plan.md](plan.md#working-in-parallel)).

## Related

[ui.md](ui.md) · [parity.md](parity.md) · [plan.md](plan.md) · [decisions.md](decisions.md) · [obstacles.md](obstacles.md)
