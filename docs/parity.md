# What the Windows app can do, and where it is in the web app

**What this is.** The full list behind the word *parity*: every window, menu entry and toolbar button of the Windows app, what becomes of it
in the web app, how large the work is, and in which phase it comes. The phases are explained in [plan.md](plan.md).

**What parity means.** Everything a person can *do* in the Windows app can be done in the web app. It does not mean the same windows. Many
windows become one page with sections ([ui.md](ui.md#pages-panels-dialogs)). Nothing is dropped without being named here.

**Status.** The places were named on 2026-12-31, before anything was built. The web app is built now, and being tested ([plan.md](plan.md)).

## Contents

1. [Totals](#totals)
2. [By phase and size](#by-phase-and-size)
3. [The places](#the-places)
4. [Every menu entry, old and new](#every-menu-entry-old-and-new)
5. [Operations that are missing](#operations-that-are-missing)
6. [New features, and which program lacks one](#new-features-and-which-program-lacks-one)
7. [Known differences](#known-differences)
8. [How this was made, and how far to trust it](#how-this-was-made-and-how-far-to-trust-it)

## Totals

<!-- generated:totals -->

|  | Number |
|---|---|
| Windows in the source of the Windows app | 1083 |
| of them that get a place in the web app | 974 |
| of them that fall away | 109 |
| **Places in the web app** (pages, panels, parts with a title) | 186 |
| Entries of menus, toolbars and right-click menus | 632 |
| of them found by hand, as the script can't see them | 9 |
| Groups of entries | 17 |
| Controls with a screen of their own inside windows, counted with their window | 140 |
<!-- /generated -->

**What becomes of the windows**

<!-- generated:forms -->

| What becomes of a window | Windows |
|---|---|
| Page | 102 |
| Section of a page | 165 |
| Side panel | 135 |
| Edited in place | 189 |
| Picker in a field | 55 |
| Dialog | 57 |
| Choices of a report | 68 |
| Setup page or a part of one | 158 |
| Shared part | 34 |
| Needs the helper | 11 |
| Falls away | 109 |
<!-- /generated -->

**Why windows fall away**

<!-- generated:gone -->

| Why | Windows |
|---|---|
| Ends in the Windows app too (wiki, daycare, queries in SQL, report files) | 37 |
| Not in use in the Windows app | 32 |
| Windows mechanics: the browser or the server does it | 21 |
| Work of an administrator, done on the server | 12 |
| Programmers' test windows | 7 |
<!-- /generated -->

**Not supported, and so not parity:** document scanners that are attached to a computer by USB (the owner, 2026-12-31: *"USB scanners: don't need to
support it"*). Scanners in the network, a tablet's or phone's camera, and files take their place
([design.md](design.md#94-scanning-documents)). Nor is daycare, which leaves the Windows app too (the owner, 2027-01-01, [decisions.md](decisions.md#23-the-rarely-used-areas)).

The list of every window, with what it does, its old and new place, its size and the operations it uses, is
[parity-windows.tsv](parity-windows.tsv). GitHub shows it as a table with a search field.

## By phase and size

*First seen*: the place can be used in part. *Complete*: it can do all that the Windows app can. Sizes are relative: S is one short piece of
work for one helper, M some such pieces, L a piece that is cut up before it is built. They are no promise of time.

<!-- generated:phases -->

| Phase | Places first seen | Places complete | S | M | L | Windows covered | S | M | L |
|---|---|---|---|---|---|---|---|---|---|
| 0 Foundation | 6 | 3 | 0 | 1 | 2 | 42 | 39 | 2 | 1 |
| 1 Look | 17 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| 2 Front desk's day | 38 | 33 | 5 | 19 | 9 | 96 | 59 | 21 | 16 |
| 3 Chairside | 13 | 13 | 2 | 4 | 7 | 47 | 29 | 12 | 6 |
| 4 Images | 8 | 10 | 2 | 4 | 4 | 35 | 19 | 13 | 3 |
| 5 Insurance and billing | 32 | 35 | 8 | 16 | 11 | 134 | 55 | 50 | 29 |
| 6 Running the office | 41 | 56 | 13 | 26 | 17 | 388 | 248 | 111 | 29 |
| 7 Specialties | 31 | 36 | 7 | 17 | 12 | 232 | 168 | 53 | 11 |
| **All** | **186** | **186** | **37** | **87** | **62** | **974** | **617** | **262** | **95** |
<!-- /generated -->

**By area**

<!-- generated:areas -->

| Area | Windows | Places |
|---|---|---|
| Shell | 76 | 13 |
| Chart | 99 | 19 |
| Appointments | 34 | 12 |
| Family | 90 | 21 |
| Setup | 288 | 33 |
| Account | 57 | 18 |
| Treatment Plan | 7 | 3 |
| Imaging | 33 | 9 |
| Manage | 124 | 32 |
| Reports | 78 | 6 |
| CRM | 8 | 2 |
| Lists | 57 | 13 |
| Tools | 23 | 5 |
<!-- /generated -->

## The places

An address in `code` is a page. *(panel)* stands beside a page, *(part of ...)* is a part of another page.

<!-- generated:places -->

### Shell

| Place | Address | What it does | Size | First in | Complete in | Windows it takes in |
|---|---|---|---|---|---|---|
| Sign in | `/signin` | Windows account, by ticket or by form; who is at this screen | M | 0 | 0 | 2 |
| Frame | (every page) | Header with its menus, the patient's header with tabs, search, alerts, connection, windows beside each other | L | 0 | 0 | 4 |
| Search | (Ctrl+K) | One search for patients, pages, settings, reports, and the old menu paths and window titles | M | 0 | 6 | 0 |
| Select Patient | (F2, panel) | Find a patient by name, phone, birth date, number, subscriber ID; recent patients; add | M | 1 | 2 | 1 |
| Patients | `/patients` | No patient is chosen: one field to search, the recent ones, those of today | M | 1 | 2 | 0 |
| Overview | `/patients/{PatNum}/overview` | Where a patient opens: next visit, balance, insurance, what happened last, what is to do, the family | L | 1 | 2 | 0 |
| Popups | (panel) | A patient's popups when the patient is opened, and their history | S | 1 | 2 | 4 |
| Alerts | `/alerts` | The program's and the workflow's alerts in one list | M | 2 | 2 | 1 |
| My settings | `/me` | The user's own settings, e-mail signature, PIN for shared devices, keys, windows | M | 0 | 6 | 5 |
| About | `/about` | Versions, licenses, what the server serves, measures of speed for support | S | 0 | 6 | 5 |
| Shared parts | (parts) | Pickers, dates, messages, progress, notes with auto notes and quick paste, signature, print preview | L | 0 | 0 | 36 |
| Helper | (program) | The small program on a Windows computer: X-ray sensors first, then card terminals, other programs and buttons | L | 4 | 6 | 3 |
| Central Manager | `/central` | Several practices: their state, patients, users and figures together | L | 7 | 7 | 15 |

### Chart

| Place | Address | What it does | Size | First in | Complete in | Windows it takes in |
|---|---|---|---|---|---|---|
| Radiology orders to approve | `/chart/radiology-orders` | Orders that wait for a provider, from all patients | S | 7 | 7 | 1 |
| Chart | `/patients/{PatNum}/chart` | Tooth chart, procedure entry, progress notes, planned appointments | L | 1 | 3 | 0 |
| Progress notes | (part of Chart) | Views, filters, notes in the row, group notes, signing | L | 1 | 3 | 8 |
| Tooth chart | `/patients/{PatNum}/chart/teeth` | Drawing of teeth, conditions, movements, drawings; also large in its own window | L | 1 | 3 | 1 |
| Visit Summary | (panel) | Written from the chart for the patient to take home: what was done, what comes next, aftercare; checked, printed, e-mailed, kept | M | 7 | 7 | 0 |
| Referral Letter | (panel) | A letter to whom the patient was referred, written from the chart; checked, opened on the practice's letter, kept | S | 7 | 7 | 0 |
| Perio chart | `/patients/{PatNum}/perio` | Exams by keyboard or voice, graphical chart | L | 3 | 3 | 2 |
| Medical | `/patients/{PatNum}/medical` | Problems, medications, allergies, family health, tobacco, vital signs | M | 1 | 3 | 10 |
| Prescriptions | `/patients/{PatNum}/prescriptions` | Write, print, templates, alerts, monitoring service | M | 3 | 3 | 3 |
| Electronic prescriptions | (frame or window) | The prescribing vendor's page | M | 3 | 7 | 1 |
| Lab case | `/lab-cases/{LabCaseNum}` | One lab case | S | 3 | 3 | 3 |
| Ortho chart | `/patients/{PatNum}/ortho` | Tabs of ortho fields, hardware, prescriptions | L | 3 | 7 | 6 |
| Exam sheets | `/patients/{PatNum}/exam-sheets` | Exam sheets of a patient | S | 3 | 3 | 1 |
| Dictation and visit notes | (panel) | Dictate, record a visit, review the draft | L | 3 | 7 | 8 |
| Clinical decision support | (panel) | Alerts, education material, triggers | M | 7 | 7 | 4 |
| EHR | `/patients/{PatNum}/ehr` | Summaries, care plans, orders, encounters, vaccines, measures of a patient | L | 7 | 7 | 33 |
| Medical labs | `/patients/{PatNum}/labs` | Lab orders and results | M | 7 | 7 | 15 |
| Screening chart | (part of Public health) | Teeth of a screening | S | 7 | 7 | 1 |
| Observations of an appointment | (panel) | What was seen in a visit, for a public health agency | S | 7 | 7 | 2 |

### Appointments

| Place | Address | What it does | Size | First in | Complete in | Windows it takes in |
|---|---|---|---|---|---|---|
| Appointment book | `/appointments/book` | Day and week by operatory, drag and resize, pinboard, waiting room, provider bars, blockouts | L | 1 | 2 | 4 |
| Appointment | `/appointments/{AptNum}` | One appointment with procedures, times, lab, notes, communication; as panel beside the book or as page | L | 1 | 2 | 7 |
| Patient appointments | `/patients/{PatNum}/appointments` | All appointments of a patient and family, make one, make recall, planned ones | M | 2 | 2 | 2 |
| Find a time | (panel of the book) | Openings that fit, simple and advanced | M | 2 | 2 | 1 |
| Confirmations | `/appointments/confirmations` | Who to confirm, by call, text, e-mail or card | M | 2 | 2 | 3 |
| Recall list | `/appointments/recall` | Patients due, reminders, reactivation | L | 2 | 2 | 5 |
| Unscheduled, Planned, ASAP | `/appointments/worklist` | Three lists of Appointment Lists as one page with a filter | M | 2 | 2 | 4 |
| Insurance verification | `/appointments/insurance-verification` | Whose coverage is to be checked before the visit, with assignments | M | 2 | 5 | 1 |
| Schedules | `/appointments/schedules` | Hours, notes and holidays of providers and the practice | M | 2 | 6 | 3 |
| Lab cases | `/lab-cases` | All lab cases and one case | M | 3 | 3 | 1 |
| Schedule on paper | (print) | Schedule, routing slips, appointment cards | M | 2 | 2 | 2 |
| Copy of the schedule | `/offline` | Today and the next working day when the server is away | M | 2 | 2 | 1 |

### Family

| Place | Address | What it does | Size | First in | Complete in | Windows it takes in |
|---|---|---|---|---|---|---|
| Family | `/patients/{PatNum}/family` | Patient information, family, insurance, recall, referrals, fields; edited in place | L | 1 | 2 | 8 |
| Patient information | `/patients/{PatNum}/edit` | Everything of a patient; also a new patient | L | 2 | 2 | 5 |
| Add family | `/patients/add-family` | A new family with its address, billing and insurance, on one page | M | 2 | 2 | 1 |
| Family changes | (panel) | Move, guarantor, super family, clones, relationships | M | 2 | 2 | 2 |
| Patient's insurance | `/patients/{PatNum}/insurance` | Plans of a patient, subscriber, benefits, eligibility, history, remaining | L | 2 | 5 | 10 |
| Insurance plan | `/insurance/plans/{PlanNum}` | A plan with carrier, benefits, fees, substitution codes | L | 5 | 5 | 9 |
| Insurance plans | `/insurance/plans` | List, combine, overrides | M | 5 | 5 | 7 |
| Eligibility | `/patients/{PatNum}/eligibility` | Ask the payer, answer, raw message, history | M | 2 | 5 | 4 |
| Discount plans | `/insurance/discount-plans` | List, plan, subscribers | S | 5 | 5 | 3 |
| Recall of a patient | (section of Family) | Recalls of one patient and their edit | S | 2 | 2 | 2 |
| Referrals of a patient | (section of Family) | Referred from and to, tracking | S | 2 | 2 | 2 |
| Commlog | (panel) | Write and read communication items | M | 2 | 2 | 2 |
| Communication | `/patients/{PatNum}/communication` | Calls, texts, e-mail, letters and commlog of a patient in one line | M | 2 | 7 | 1 |
| E-mail | (panel) | Write, template, attach, send | M | 2 | 2 | 4 |
| Text message | (panel) | Send a text, with templates and consent | S | 2 | 2 | 1 |
| E-mail inbox | `/email` | The practice's mailboxes | L | 6 | 6 | 2 |
| Letters and labels | (panel) | Quick letter, letter merge, labels | M | 2 | 2 | 2 |
| Forms | `/patients/{PatNum}/forms` | Sheets, eForms and medical histories of a patient, import of answers | M | 2 | 2 | 5 |
| Fill a form | `/forms/{SheetNum}` | Fill, sign, print a sheet or eForm | L | 2 | 3 | 8 |
| Tasks | `/tasks` | Lists, inbox, reminders, search | L | 2 | 2 | 7 |
| Task | `/tasks/{TaskNum}` | One task with notes, attachments, history; as panel or page | M | 2 | 2 | 5 |

### Setup

| Place | Address | What it does | Size | First in | Complete in | Windows it takes in |
|---|---|---|---|---|---|---|
| E-mail address | (panel) | One address with its server, sign-in and certificates, beside the page that uses it | S | 2 | 2 | 0 |
| Setup | `/setup` | All settings on one page with a search, grouped as the old menu | M | 6 | 6 | 0 |
| Preferences | `/setup/preferences/{Page}` | The practice's single choices, by module | L | 6 | 6 | 6 |
| Definitions | `/setup/definitions/{Category}` | Lists of types, colors and categories | M | 6 | 6 | 4 |
| Display fields | `/setup/display-fields` | Columns of the grids, ortho chart tabs | M | 6 | 6 | 7 |
| Practice | `/setup/practice` | Name, address, providers by default | S | 6 | 6 | 1 |
| Setup of appointments | `/setup/appointments/{Page}` | Operatories, views, types, rules, fields, confirmations, recall, reactivation | L | 6 | 6 | 23 |
| Online scheduling | `/setup/appointments/online` | Rule sets for booking online | M | 6 | 6 | 2 |
| Setup of insurance | `/setup/insurance/{Page}` | Claim forms, clearinghouses, categories, filing codes, blue book, payer IDs, predeterminations | L | 6 | 6 | 17 |
| Claim form editor | `/setup/insurance/claim-forms/{ClaimFormNum}` | Place of each field on the form | L | 7 | 7 | 2 |
| Setup of patients | `/setup/patients/{Page}` | Patient fields, required fields | M | 6 | 6 | 6 |
| Fee schedules | `/setup/fees` | Fee schedules, groups, tools, import and export of fees | L | 6 | 6 | 8 |
| Setup of accounts | `/setup/account/{Page}` | Allocations, templates of payment plans, dunning, billing defaults | M | 6 | 6 | 8 |
| Setup of card processors | `/setup/cards` | Accounts of the processors, terminals | M | 5 | 5 | 8 |
| Setup of the chart | `/setup/chart/{Page}` | Procedure buttons, auto codes, code groups, perio, ortho, prescriptions | L | 6 | 6 | 18 |
| Auto notes and quick paste | `/setup/notes` | Texts and prompts for notes | M | 3 | 6 | 9 |
| Setup of imaging | `/setup/imaging/{Page}` | Categories, mounts, devices, shared sensor settings | M | 4 | 6 | 4 |
| Mount editor | `/setup/imaging/mounts/{MountDefNum}` | Layout of a mount | M | 4 | 4 | 3 |
| Setup of the office | `/setup/manage/{Page}` | Automation, e-mail accounts and templates, inventory, messages, tasks, time cards, reports | L | 6 | 6 | 26 |
| Setup of the CRM | `/setup/crm` | Lines, texts, greetings and reasons of the CRM | S | 7 | 7 | 1 |
| Sheets, eForms and letters | `/setup/forms` | Lists of forms and letter templates, rules when due | M | 6 | 6 | 13 |
| Sheet editor | `/setup/forms/sheets/{SheetDefNum}` | Layout of a sheet | L | 7 | 7 | 18 |
| eForm editor | `/setup/forms/eforms/{EFormDefNum}` | Fields of an eForm | L | 7 | 7 | 15 |
| Security | `/setup/security` | Users, groups, permissions, lock date, badges, links to Windows accounts | L | 6 | 6 | 12 |
| Shared devices | `/setup/devices` | Tablets and kiosks of the front desk, paired computers and their helpers | M | 6 | 6 | 5 |
| This computer | `/setup/this-computer` | Density, shared or own, printers by kind of paper, scanners it may use, camera, sensor, helper | M | 2 | 4 | 7 |
| Program links | `/setup/program-links` | Other programs and their settings | L | 6 | 6 | 21 |
| Setup of dictation | `/setup/dictation` | Devices, words, reviewers | M | 7 | 7 | 4 |
| Setup of EHR | `/setup/ehr` | Triggers, education material, vaccines, provider keys | M | 7 | 7 | 21 |
| Advanced setup | `/setup/advanced/{Page}` | Features, scheduled processes, host keys, HIE, HL7 | M | 6 | 7 | 7 |
| HL7 | `/setup/hl7` | Definitions and messages | L | 7 | 7 | 7 |
| Setup wizard | `/setup/wizard` | First setup of a practice, step by step | M | 7 | 7 | 2 |
| Language translation | `/setup/translation` | Texts for patients in other languages | M | 7 | 7 | 3 |

### Account

| Place | Address | What it does | Size | First in | Complete in | Windows it takes in |
|---|---|---|---|---|---|---|
| Account | `/patients/{PatNum}/account` | Ledger of patient and family, balances, notes, claims, plans, quick charges | L | 1 | 2 | 3 |
| Payment | `/payments/{PayNum}` | Payment with its splits, as a guided page; receipt | L | 2 | 2 | 5 |
| Card payment | (panel) | Terminal or hosted page of the card processor, saved cards | L | 2 | 5 | 11 |
| Adjustment | (panel) | One or several adjustments | M | 2 | 2 | 2 |
| Procedure | `/procedures/{ProcNum}` | A procedure with fee, note, insurance estimates, materials; panel or page | L | 1 | 3 | 4 |
| Statement | (panel) | Statement, receipt, invoice, limited statement, walkout | M | 2 | 2 | 4 |
| Payment plan | `/payment-plans/{PayPlanNum}` | Terms, charges, credits, signature | L | 5 | 5 | 8 |
| Repeating charge | (panel) | Repeating charges of a patient | S | 5 | 5 | 1 |
| Saved cards | `/patients/{PatNum}/cards` | Cards of a patient and their recurring charges | M | 5 | 5 | 2 |
| Income transfer | `/patients/{PatNum}/income-transfer` | Unearned income and transfers within a family | M | 5 | 5 | 1 |
| Claim | `/claims/{ClaimNum}` | A claim with procedures, attachments, history, payments, status | L | 2 | 5 | 6 |
| Attachments for the Claim | (panel of Procedure) | Pictures and narrative that the payers want for procedures, chosen before their claim | M | 5 | 5 | 1 |
| Claim Procedure | (panel) | Insurance estimate and payment of one procedure: fee, percent, deductible, write-off, overrides | M | 2 | 2 | 1 |
| Questionnaire | (panel) | A patient's old questionnaire: read, correct an answer, delete | S | 5 | 5 | 1 |
| Claim payment entry | (section of Claim) | Receive a claim by total or by procedure | L | 5 | 5 | 3 |
| Ortho case | `/patients/{PatNum}/ortho-case` | Ortho case, its visits and auto claims | M | 5 | 5 | 3 |
| Service date view | `/patients/{PatNum}/service-dates` | The account by date of service in a tab of its own: print, PDF among the images | S | 5 | 5 | 1 |
| Claim Narrative | (panel) | What the payer is told of a claim, written from the chart; checked, put into Claim Note or attached | S | 7 | 7 | 0 |

### Treatment Plan

| Place | Address | What it does | Size | First in | Complete in | Windows it takes in |
|---|---|---|---|---|---|---|
| Treatment Plan | `/patients/{PatNum}/treatment-plan` | Active and saved plans, priorities, estimates, remaining benefits, preauthorization | L | 1 | 3 | 5 |
| Sign a treatment plan | `/treatment-plans/{TreatPlanNum}/sign` | Show, compare options, sign on a tablet | M | 3 | 3 | 1 |
| Predeterminations | (panel) | Which to send, withdraw, answers | S | 5 | 5 | 1 |

### Imaging

| Place | Address | What it does | Size | First in | Complete in | Windows it takes in |
|---|---|---|---|---|---|---|
| Imaging | `/patients/{PatNum}/images` | Tree of categories, mounts, documents | L | 1 | 4 | 1 |
| Image viewer | `/images/{DocNum}` | One image or mount, enhance, draw, measure, compare; own window on a second monitor | L | 1 | 4 | 11 |
| Mounts | (part of the viewer) | Create, fill, rearrange, regroup | L | 4 | 4 | 4 |
| Item info | (panel) | Category, date, teeth, provider, signature | S | 4 | 4 | 4 |
| Import, paste, scan | (part of Imaging) | Files, clipboard, camera, scanners in the network, a folder that is watched | M | 2 | 4 | 0 |
| Take X-rays and photos | `/patients/{PatNum}/capture` | Sensor through the helper, camera through the browser, series into a mount | L | 4 | 4 | 4 |
| Take pictures | `/patients/{PatNum}/camera` | The camera of this tablet, phone or computer: the same views as last time, or a first set | M | 4 | 4 | 0 |
| Unassigned captures | `/images/unassigned` | Images whose patient is in doubt | S | 4 | 4 | 1 |
| Claim attachments | (panel of Claim) | Choose, snip, annotate and send images with a claim | M | 5 | 5 | 8 |

### Manage

| Place | Address | What it does | Size | First in | Complete in | Windows it takes in |
|---|---|---|---|---|---|---|
| Manage | `/manage` | The day's buttons with their counts, time clock, messages | M | 1 | 6 | 0 |
| Send Claims | `/insurance/claims` | Claims waiting and sent, validate, print, history of transmissions | L | 5 | 5 | 4 |
| Transmission | `/insurance/messages/{EtransNum}` | One message to or from a payer, raw and readable | M | 5 | 5 | 2 |
| Canadian claims | `/insurance/canada` | Messages with the Canadian claims networks: answers, outstanding ones, payments and sums of a day | L | 7 | 7 | 4 |
| Batch insurance | `/insurance/payments` | Insurance payments with their claims | L | 5 | 5 | 3 |
| ERAs | `/insurance/eras` | Electronic remittances and their posting | L | 5 | 5 | 8 |
| Import of plans (834) | `/insurance/plan-import` | Members' file of an employer or payer | M | 7 | 7 | 2 |
| Deposits | `/deposits` | Deposit slips | M | 5 | 5 | 3 |
| Billing: what waits | `/billing` | All that waits for billing in one place, each with its number | S | 5 | 5 | 0 |
| Billing: statements | `/billing/statements` | Choose, review, print and send statements | L | 5 | 5 | 2 |
| Finance, late and repeating charges | `/billing/charges` | Runs of charges, their reports and undo | M | 5 | 5 | 5 |
| Recurring card charges | `/billing/recurring-cards` | The month's charges to saved cards, and history | M | 5 | 5 | 2 |
| Card transactions | `/billing/card-transactions` | All card transactions, those in doubt, reconcile | M | 5 | 5 | 6 |
| Collections | `/collections` | Accounts receivable manager and the collection agency | L | 5 | 5 | 2 |
| Ortho auto claims | `/insurance/ortho-claims` | The month's ortho claims | S | 5 | 5 | 1 |
| Claims held | `/insurance/held` | Claims waiting for something, payer sites that need a person | M | 5 | 5 | 2 |
| Time clock | (part of Manage) | Clock in and out | S | 2 | 6 | 0 |
| Time card | `/time-cards/{EmployeeNum}` | One employee's time card with edits | M | 6 | 6 | 3 |
| Manage time cards | `/time-cards` | All employees of a pay period, print, export | M | 6 | 6 | 1 |
| Office messages | (panel) | Short messages and lights between computers | M | 6 | 6 | 0 |
| Supply inventory | `/supplies` | Supplies, orders, receiving, counts, stock | L | 6 | 6 | 14 |
| Equipment | `/equipment` | List of equipment | S | 6 | 6 | 2 |
| Maintenance | `/maintenance` | Board of routine maintenance, records, history | M | 6 | 6 | 6 |
| Accounting | `/accounting` | Chart of accounts, ledger of one, entries, reconcile, lock | L | 6 | 6 | 14 |
| Certifications | `/certifications` | Employees' certificates | S | 6 | 6 | 4 |
| Workflow | `/workflow` | Runs, history, jobs, templates | L | 6 | 6 | 5 |
| Link to the practice's own site | (link) | A link in the menu; addresses in notes open that site | S | 6 | 6 | 0 |
| Kiosk | `/kiosk` | Who is on each of the screens for patients | M | 7 | 7 | 2 |
| Public health screening | `/public-health` | Screening groups and their entry | M | 7 | 7 | 2 |
| Dental school | `/school` | Courses, students, requirements, evaluations | L | 7 | 7 | 22 |
| Requirements of an appointment | (panel) | What students of a dental school do in an appointment | S | 7 | 7 | 1 |
| Postcards | `/postcards` | Patients for a mailing and its order | M | 7 | 7 | 2 |

### Reports

| Place | Address | What it does | Size | First in | Complete in | Windows it takes in |
|---|---|---|---|---|---|---|
| Reports | `/reports` | All standard reports, favorites, one search; each report has its address and its saved choices | L | 5 | 6 | 2 |
| A report | `/reports/{Report}` | One page for every report: choices, table, totals, print, export | L | 5 | 6 | 58 |
| Graphic reports | `/reports/graphs` | Dashboards of graphs | L | 6 | 6 | 5 |
| Patient dashboards | (part of the frame) | Panels of a patient's facts beside each module | M | 7 | 7 | 2 |
| Laser labels | `/reports/labels` | Sheets of labels | S | 6 | 6 | 1 |
| Reports with a file | `/reports/{Report}` | Files for authorities and measures (UDS, state programs) | M | 7 | 7 | 10 |

### CRM

| Place | Address | What it does | Size | First in | Complete in | Windows it takes in |
|---|---|---|---|---|---|---|
| CRM | `/crm` | Inbox, contacts, calls, texts, voicemail | L | 7 | 7 | 6 |
| Phone | (panel) | Calls in the browser | L | 7 | 7 | 2 |

### Lists

| Place | Address | What it does | Size | First in | Complete in | Windows it takes in |
|---|---|---|---|---|---|---|
| Procedure codes | `/lists/procedure-codes` | Codes with fees, notes, settings, tools; also the picker | L | 2 | 6 | 8 |
| Problems, medications, allergies | `/lists/clinical` | Definitions with merge | M | 3 | 6 | 7 |
| Code systems | `/lists/code-systems` | SNOMED, ICD, LOINC, RxNorm and others, import | M | 7 | 7 | 10 |
| Contacts | `/lists/contacts` | Addresses of the practice | S | 6 | 6 | 2 |
| Referrals | `/lists/referrals` | Referral sources, merge | M | 2 | 6 | 3 |
| Insurance carriers | `/lists/carriers` | Carriers, combine, payer IDs | M | 5 | 5 | 3 |
| Employers | `/lists/employers` | Employers | S | 5 | 5 | 2 |
| Providers | `/lists/providers` | Providers, students, merge, their numbers | M | 6 | 6 | 4 |
| Employees | `/lists/employees` | Employees | S | 6 | 6 | 2 |
| Clinics | `/lists/clinics` | Clinics and their own settings | M | 6 | 6 | 2 |
| Pharmacies | `/lists/pharmacies` | Pharmacies | S | 3 | 6 | 2 |
| Sites, counties, zip codes, states | `/lists/places` | Small lists | S | 6 | 6 | 9 |
| Laboratories | `/lists/laboratories` | Laboratories and turnaround | S | 3 | 6 | 3 |

### Tools

| Place | Address | What it does | Size | First in | Complete in | Windows it takes in |
|---|---|---|---|---|---|---|
| Audit trail | `/audit` | The security log, also of one record | M | 6 | 6 | 2 |
| Merge | `/tools/merge/{Kind}` | Patients, providers, referrals, medications and others: one page with a kind | M | 6 | 6 | 7 |
| Tools | `/tools/{Tool}` | Small jobs on the whole practice: status setter, lock procedures, telephone numbers, income transfers of many families | M | 6 | 6 | 6 |
| Database maintenance | `/tools/maintenance` | Checks and fixes that the server runs | M | 6 | 6 | 6 |
| Backup | `/tools/backup` | When the server was last backed up, back up now | S | 6 | 6 | 2 |

<!-- /generated -->

## Every menu entry, old and new

Menus, toolbars, and the buttons and right-click menus of the modules. The same as a file: [parity-entries.tsv](parity-entries.tsv). The
app's search uses this table, so an old name leads to the new place. Click a line to open it.

<!-- generated:entries -->

<details>
<summary><b>Main menu</b> (181)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| Log Off | Your name at the top right > Log Off | `/signin` |
| File | Group of entries, the same group |  |
| File > User Password | Falls away: staff sign in with their Windows account | (none) |
| File > User Email Address | My settings > E-mail address | `/me` |
| File > User Settings | My settings | `/me` |
| File > Get a new PIN for the shared devices | My settings > PIN for shared devices | `/me` |
| File > Printer | Setup > This computer > Printers | `/setup/this-computer` |
| File > Graphics | Gone: the browser draws the page itself | (none) |
| File > Choose Database | Gone: one address always leads to the same database | (none) |
| File > Exit | Gone: close the browser tab, or log off | (none) |
| Setup | Group of entries, the same group |  |
| Setup > Preferences | Setup > Preferences | `/setup/preferences/{Page}` |
| Setup > Definitions | Setup > Definitions | `/setup/definitions/{Category}` |
| Setup > Display Fields | Setup > Display Fields | `/setup/display-fields` |
| Setup > Practice | Setup > Practice | `/setup/practice` |
| Setup > Appointments | Group of entries, the same group |  |
| Setup > Appointments > Appointment Field Defs | Setup > Appointments > Appointment Field Defs | `/setup/appointments/{Page}` |
| Setup > Appointments > Appointment Rules | Setup > Appointments > Appointment Rules | `/setup/appointments/{Page}` |
| Setup > Appointments > Appointment Types | Setup > Appointments > Appointment Types | `/setup/appointments/{Page}` |
| Setup > Appointments > Online Scheduling | Setup > Appointments > Online Scheduling | `/setup/appointments/online` |
| Setup > Appointments > Appointment Views | Setup > Appointments > Appointment Views; also from the view's list | `/setup/appointments/{Page}` |
| Setup > Appointments > Confirmations | Setup > Appointments > Confirmations | `/setup/appointments/{Page}` |
| Setup > Appointments > Operatories | Setup > Appointments > Operatories | `/setup/appointments/{Page}` |
| Setup > Appointments > Recall | Setup > Appointments > Recall | `/setup/appointments/{Page}` |
| Setup > Appointments > Recall Types | Setup > Appointments > Recall Types | `/setup/appointments/{Page}` |
| Setup > Appointments > Reactivation | Setup > Appointments > Reactivation | `/setup/appointments/{Page}` |
| Setup > Appointments > Schedules | Appointments > Schedules; also linked in Setup > Appointments | `/appointments/schedules` |
| Setup > Family / Insurance | Group of entries, the same group |  |
| Setup > Family / Insurance > Claim Forms | Setup > Family / Insurance > Claim Forms | `/setup/insurance/{Page}` |
| Setup > Family / Insurance > Clearinghouses | Setup > Family / Insurance > Clearinghouses | `/setup/insurance/{Page}` |
| Setup > Family / Insurance > Insurance Blue Book | Setup > Family / Insurance > Insurance Blue Book | `/setup/insurance/{Page}` |
| Setup > Family / Insurance > Insurance Categories | Setup > Family / Insurance > Insurance Categories | `/setup/insurance/{Page}` |
| Setup > Family / Insurance > Insurance Filing Codes | Setup > Family / Insurance > Insurance Filing Codes | `/setup/insurance/{Page}` |
| Setup > Family / Insurance > Insurance Verification | Setup > Family / Insurance > Insurance Verification | `/setup/insurance/{Page}` |
| Setup > Family / Insurance > Patient Field Defs | Setup > Family / Insurance > Patient Field Defs | `/setup/patients/{Page}` |
| Setup > Family / Insurance > Payer IDs | Setup > Family / Insurance > Payer IDs | `/setup/insurance/{Page}` |
| Setup > Family / Insurance > Predeterminations | Setup > Family / Insurance > Predeterminations | `/setup/insurance/{Page}` |
| Setup > Family / Insurance > Required Fields | Setup > Family / Insurance > Required Fields | `/setup/patients/{Page}` |
| Setup > Account | Group of entries, the same group |  |
| Setup > Account > Allocations | Setup > Account > Allocations | `/setup/account/{Page}` |
| Setup > Account > Default CC Procedures | Setup > Account > Default CC Procedures | `/setup/account/{Page}` |
| Setup > Account > Fee Schedules | Setup > Account > Fee Schedules | `/setup/fees` |
| Setup > Account > Fee Schedule Groups | Setup > Account > Fee Schedules, tab Groups | `/setup/fees` |
| Setup > Account > Pay Plan Templates | Setup > Account > Pay Plan Templates | `/setup/account/{Page}` |
| Setup > Chart | Group of entries, the same group |  |
| Setup > Chart > Auto Codes | Setup > Chart > Auto Codes | `/setup/chart/{Page}` |
| Setup > Chart > Auto Notes | Setup > Chart > Auto Notes | `/setup/notes` |
| Setup > Chart > Code Groups | Setup > Chart > Code Groups | `/setup/chart/{Page}` |
| Setup > Chart > Dictation | Setup > Chart > Dictation | `/setup/dictation` |
| Setup > Chart > EHR | Setup > Chart > EHR | `/setup/ehr` |
| Setup > Chart > Laboratories | Lists > Laboratories; also linked in Setup > Chart | `/lists/laboratories` |
| Setup > Chart > Procedure Buttons | Setup > Chart > Procedure Buttons | `/setup/chart/{Page}` |
| Setup > Imaging | Group of entries, the same group |  |
| Setup > Imaging > Camera | Setup > Imaging > Camera | `/setup/imaging/{Page}` |
| Setup > Imaging > Devices | Setup > Imaging > Devices | `/setup/imaging/{Page}` |
| Setup > Imaging > Mounts | Setup > Imaging > Mounts | `/setup/imaging/{Page}` |
| Setup > Imaging > Scanning | Setup > Imaging > Scanning: scanners in the network, by address | `/setup/imaging/{Page}` |
| Setup > Manage | Group of entries, the same group |  |
| Setup > Manage > Automation | Setup > Manage > Automation | `/setup/manage/{Page}` |
| Setup > Manage > E-mail | Setup > Manage > E-mail | `/setup/manage/{Page}` |
| Setup > Manage > Inventory | Setup > Manage > Inventory | `/setup/manage/{Page}` |
| Setup > Manage > Messaging | Setup > Manage > Messaging | `/setup/manage/{Page}` |
| Setup > Manage > Messaging Buttons | Setup > Manage > Messaging Buttons | `/setup/manage/{Page}` |
| Setup > Manage > Reports | Setup > Manage > Reports | `/setup/manage/{Page}` |
| Setup > Manage > Softphone | Setup > Manage > Softphone | `/setup/manage/{Page}` |
| Setup > Manage > Tasks | Setup > Manage > Tasks | `/setup/manage/{Page}` |
| Setup > Manage > Time Cards | Setup > Manage > Time Cards | `/setup/manage/{Page}` |
| Setup > Manage > Workflow | Manage > Workflow; also linked in Setup > Manage | `/workflow` |
| Setup > CRM | Setup > CRM | `/setup/crm` |
| Setup > Forms and Notes | Group of entries, the same group |  |
| Setup > Forms and Notes > eForms | Setup > Forms and Notes > eForms | `/setup/forms` |
| Setup > Forms and Notes > Letters | Setup > Forms and Notes > Letters | `/setup/forms` |
| Setup > Forms and Notes > Questionnaire | Setup > Forms and Notes > Questionnaire | `/setup/forms` |
| Setup > Forms and Notes > Quick Paste Notes | Setup > Forms and Notes > Quick Paste Notes | `/setup/notes` |
| Setup > Forms and Notes > Sheets | Setup > Forms and Notes > Sheets | `/setup/forms` |
| Setup > Forms and Notes > Spell Check | Setup > Forms and Notes > Spell Check | `/setup/notes` |
| Setup > Users and Security | Group of entries, the same group |  |
| Setup > Users and Security > Alert Categories | Setup > Users and Security > Alert Categories | `/setup/security` |
| Setup > Users and Security > Front Desk Devices | Setup > Users and Security > Front Desk Devices | `/setup/devices` |
| Setup > Users and Security > Security | Setup > Users and Security > Security | `/setup/security` |
| Setup > Users and Security > Security Add User | Setup > Users and Security > Security, button Add User | `/setup/security` |
| Setup > Users and Security > Security Badges | Setup > Users and Security > Security, tab Badges | `/setup/security` |
| Setup > Program Links | Setup > Program Links | `/setup/program-links` |
| Setup > Advanced Setup | Group of entries, the same group |  |
| Setup > Advanced Setup > Computers | Setup > Users and Security > Front Desk Devices, tab Computers | `/setup/devices` |
| Setup > Advanced Setup > Data Paths | Setup > Advanced Setup > Data Paths | `/setup/advanced/{Page}` |
| Setup > Advanced Setup > Dental Schools | Dental school > Setup; also linked in Setup > Advanced Setup | `/school` |
| Setup > Advanced Setup > HIE | Setup > Advanced Setup > HIE | `/setup/advanced/{Page}` |
| Setup > Advanced Setup > HL7 | Setup > Advanced Setup > HL7 | `/setup/hl7` |
| Setup > Advanced Setup > Replication | Gone: the administrator sets it on the database servers | (none) |
| Setup > Advanced Setup > Requirements Needed | Dental school > Setup > Requirements Needed | `/school` |
| Setup > Advanced Setup > Show Features | Setup > Advanced Setup > Show Features | `/setup/advanced/{Page}` |
| Setup > Advanced Setup > Scheduled Processes | Setup > Advanced Setup > Scheduled Processes | `/setup/advanced/{Page}` |
| Setup > Advanced Setup > SSH Host Keys | Setup > Advanced Setup > SSH Host Keys | `/setup/advanced/{Page}` |
| Lists | Group of entries, the same group |  |
| Lists > Procedure Codes | Lists > Procedure Codes | `/lists/procedure-codes` |
| Lists > Allergies | Lists > Allergies | `/lists/clinical` |
| Lists > Clinics | Lists > Clinics | `/lists/clinics` |
| Lists > Contacts | Lists > Contacts | `/lists/contacts` |
| Lists > Counties | Lists > Counties | `/lists/places` |
| Lists > Dental School Classes | Dental school > Setup > Classes; also linked in Lists | `/school` |
| Lists > Dental School Courses | Dental school > Setup > Courses; also linked in Lists | `/school` |
| Lists > Discount Plans | Lists > Discount Plans | `/insurance/discount-plans` |
| Lists > Employees | Lists > Employees | `/lists/employees` |
| Lists > Employers | Lists > Employers | `/lists/employers` |
| Lists > Insurance Carriers | Lists > Insurance Carriers | `/lists/carriers` |
| Lists > Insurance Plans | Lists > Insurance Plans | `/insurance/plans` |
| Lists > Lab Cases | Appointments > Lab Cases; also linked in Lists | `/lab-cases` |
| Lists > Medications | Lists > Medications | `/lists/clinical` |
| Lists > Pharmacies | Lists > Pharmacies | `/lists/pharmacies` |
| Lists > Prescriptions | Setup > Chart > Prescriptions; also linked in Lists | `/setup/chart/{Page}` |
| Lists > Problems | Lists > Problems | `/lists/clinical` |
| Lists > Providers | Lists > Providers | `/lists/providers` |
| Lists > Referrals | Lists > Referrals | `/lists/referrals` |
| Lists > Sites | Lists > Sites | `/lists/places` |
| Lists > State Abbreviations | Lists > State Abbreviations | `/lists/places` |
| Lists > Postal Codes | Lists > Postal Codes | `/lists/places` |
| Lists > Zip Codes | Lists > Zip Codes | `/lists/places` |
| Reports | Group of entries, the same group |  |
| Reports > Standard | Reports: all standard reports by group, with one search | `/reports` |
| Reports > Standard Favorites | Reports > Favorites | `/reports` |
| Reports > Graphic | Reports > Graphic Reports | `/reports/graphs` |
| Reports > User Query | Ends, as in the Windows app; built-in reports stay | (none) |
| Reports > User Query Favorites | Ends, as in the Windows app; built-in reports stay | (none) |
| Reports > Unfinalized Payments | Reports > Unfinalized Insurance Payments, also under Batch Insurance | `/reports/{Report}` |
| Custom Reports | Ends, as in the Windows app; built-in reports stay | (none) |
| Tools | Group of entries, the same group |  |
| Tools > Screen Snipping Tool | Windows+Shift+S, then paste in Imaging or on a claim | (part of Imaging) |
| Tools > Print Screen Tool | Print of the browser; every page has its own Print | (parts) |
| Tools > Misc Tools | Group of entries, the same group |  |
| Tools > Misc Tools > Close Payment Plans | Tools > Close Payment Plans | `/tools/{Tool}` |
| Tools > Misc Tools > Create A to Z Folders | Gone: the server keeps the document folders | (none) |
| Tools > Misc Tools > Database Maintenance Pat | Tools > Database Maintenance, choose one patient | `/tools/maintenance` |
| Tools > Misc Tools > Merge Billing Types | Tools > Merge > Billing Types | `/tools/merge/{Kind}` |
| Tools > Misc Tools > Merge Discount Plans | Tools > Merge > Discount Plans | `/tools/merge/{Kind}` |
| Tools > Misc Tools > Merge Image Categories | Tools > Merge > Image Categories | `/tools/merge/{Kind}` |
| Tools > Misc Tools > Merge Medications | Tools > Merge > Medications | `/tools/merge/{Kind}` |
| Tools > Misc Tools > Merge Patients | Tools > Merge > Patients | `/tools/merge/{Kind}` |
| Tools > Misc Tools > Merge Providers | Tools > Merge > Providers | `/tools/merge/{Kind}` |
| Tools > Misc Tools > Merge Referrals | Tools > Merge > Referrals | `/tools/merge/{Kind}` |
| Tools > Misc Tools > Move Subscribers | Tools > Move Subscribers | `/tools/{Tool}` |
| Tools > Misc Tools > Patient Status Setter | Tools > Patient Status Setter | `/tools/{Tool}` |
| Tools > Misc Tools > Procedure Lock Tool | Tools > Procedure Lock Tool | `/tools/{Tool}` |
| Tools > Misc Tools > Service Manager | Gone: services are managed on the server | (none) |
| Tools > Misc Tools > Shutdown All Workstations | Gone: no program to close, pages load the new version themselves | (none) |
| Tools > Misc Tools > Telephone Numbers | Tools > Telephone Numbers | `/tools/{Tool}` |
| Tools > Misc Tools > Test Latency | About > measures of speed | `/about` |
| Tools > Misc Tools > Testing Mode Overrides | Gone: for developers' tests only | (none) |
| Tools > Misc Tools > X-Charge Reconcile | Manage > Card Transactions > X-Charge Reconcile | `/billing/card-transactions` |
| Tools > Advertising | Group of entries, the same group |  |
| Tools > Advertising > Postcards | Manage > Postcards | `/postcards` |
| Tools > Audit Trail | Tools > Audit Trail | `/audit` |
| Tools > Billing/Finance Charges | Manage > Billing > Charges > Billing/Finance Charges | `/billing/charges` |
| Tools > Card Transactions | Manage > Card Transactions | `/billing/card-transactions` |
| Tools > CareCredit Transactions | Manage > Card Transactions, filter CareCredit | `/billing/card-transactions` |
| Tools > CC Recurring Charges | Manage > Billing > CC Recurring Charges | `/billing/recurring-cards` |
| Tools > Certifications | Manage > Certifications | `/certifications` |
| Tools > Database Maintenance | Tools > Database Maintenance | `/tools/maintenance` |
| Tools > Evaluations | Manage > Dental School > Evaluations | `/school` |
| Tools > Kiosk | Manage > Kiosk; the patient's screen is an app of its own | `/kiosk` |
| Tools > Kiosk Manager | Manage > Kiosk > Kiosk Manager | `/kiosk` |
| Tools > Language Translation | Setup > Language Translation | `/setup/translation` |
| Tools > Late Charges | Manage > Billing > Charges > Late Charges | `/billing/charges` |
| Tools > Ortho Auto Claims | Manage > Ortho Auto Claims | `/insurance/ortho-claims` |
| Tools > Patient Dashboards | Patient's header > ... > Patient Dashboards | (part of the frame) |
| Tools > Patient Portal Transactions | Manage > Card Transactions, filter Patient Portal | `/billing/card-transactions` |
| Tools > Online Payments | Manage > Card Transactions, filter Online Payments | `/billing/card-transactions` |
| Tools > Public Health Screening | Manage > Public Health Screening | `/public-health` |
| Tools > Repeating Charges | Manage > Billing > Charges > Repeating Charges | `/billing/charges` |
| Tools > Setup Wizard | Setup > Setup Wizard | `/setup/wizard` |
| Tools > Student Requirements | Manage > Dental School > Student Requirements | `/school` |
| Tools > Zoom | Gone: the browser zooms (Ctrl and plus or minus) | (none) |
| Clinics | Clinic's name at the top of every page | (every page) |
| Alerts (0) | Alerts with their count at the top of every page | `/alerts` |
| Phone | Phone at the top of every page | (panel) |
| Help | Group of entries, the same group |  |
| Help > Payload Monitor | Help > About, part Support: requests of this page | `/about` |
| Help > Query Monitor | Help > About, part Support: requests of this page | `/about` |
| Help > File Monitor | Gone: the browser reads no image folder itself | (none) |
| Help > Update | Help > About: installed and newest version | `/about` |
| Help > About | Help > About | `/about` |

</details>

<details>
<summary><b>Main toolbar</b> (134)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| Select Patient | Ctrl+P, the arrow beside the patient's name, or F2 | (F2, panel) |
| Commlog | Patient's header > Add note, or New > Commlog: a side panel | (panel) |
| E-mail | Patient's header > Message > E-mail: a side panel | (panel) |
| Text | Patient's header > Message > Text: a side panel | (panel) |
| Letter | Patient's header > Message > Letter | (panel) |
| Forms | Tab Forms of the patient | `/patients/{PatNum}/forms` |
| Tasks | Tasks in the header, with its count | `/tasks` |
| Label | Patient's header > Message > Letter > Label | (panel) |
| Popups | Patient's header > ... > Popups | (panel) |
| Dock to Bottom | Tasks stay open beside any page; choose below | `/tasks` |
| Dock to Right | Tasks stay open beside any page; choose right | `/tasks` |
| New for [User] | Tasks > New for me | `/tasks` |
| Reminders | Tasks > Reminders | `/tasks` |
| Referrals: | Label | (panel) |
| Merge | Patient's header > Message > Letter > Letter merge | (panel) |
| LName, FName, Address | Patient's header > Message > Letter > Label > LName, FName, Address | (panel) |
| Name, PatNum | Patient's header > Message > Letter > Label > Name, PatNum | (panel) |
| Radiograph | Patient's header > Message > Letter > Label > Radiograph | (panel) |
| Show its window | Browser's window list, or the module's ... menu | (every page) |
| Put back in the main window | Close the extra window; the module stays in the bar | (every page) |
| Open in its own window | Patient's header > ... > Open in its own window | (every page) |
| Remove from the right side | Close button of the right side | (every page) |
| Show on the right side | Patient's header > ... > Open in its own window: the browser's two windows stand beside each other | (every page) |
| User Password | Falls away: staff sign in with their Windows account | (none) |
| User Email Address | My settings > E-mail | `/me` |
| User Settings | User menu > My settings | `/me` |
| Graphics | Gone: the browser draws the tooth chart | (none) |
| Choose Database | Gone: the web address decides which server is used | (none) |
| Exit | User menu > Sign out, or close the tab | (every page) |
| Preferences | Setup > Preferences | `/setup/preferences/{Page}` |
| Definitions | Setup > Definitions | `/setup/definitions/{Category}` |
| Display Fields | Setup > Display Fields, or Columns in a grid's menu | `/setup/display-fields` |
| Practice | Setup > Practice | `/setup/practice` |
| Program Links | Setup > Program Links | `/setup/program-links` |
| Appointment Field Defs | Setup > Appointments > Appointment Field Defs | `/setup/appointments/{Page}` |
| Appointment Rules | Setup > Appointments > Appointment Rules | `/setup/appointments/{Page}` |
| Appointment Types | Setup > Appointments > Appointment Types | `/setup/appointments/{Page}` |
| Appointment Views | Setup > Appointments > Appointment Views | `/setup/appointments/{Page}` |
| Confirmations | Setup > Appointments > Confirmations | `/setup/appointments/{Page}` |
| Operatories | Setup > Appointments > Operatories | `/setup/appointments/{Page}` |
| Recall | Setup > Appointments > Recall | `/setup/appointments/{Page}` |
| Recall Types | Setup > Appointments > Recall Types | `/setup/appointments/{Page}` |
| Schedules | Appointments > Schedules; also found under Setup > Appointments | `/appointments/schedules` |
| Claim Forms | Setup > Family / Insurance > Claim Forms | `/setup/insurance/{Page}` |
| Clearinghouses | Setup > Family / Insurance > Clearinghouses | `/setup/insurance/{Page}` |
| Insurance Blue Book | Setup > Family / Insurance > Insurance Blue Book | `/setup/insurance/{Page}` |
| Insurance Categories | Setup > Family / Insurance > Insurance Categories | `/setup/insurance/{Page}` |
| Insurance Filing Codes | Setup > Family / Insurance > Insurance Filing Codes | `/setup/insurance/{Page}` |
| Insurance Verification | Setup > Family / Insurance > Insurance Verification | `/setup/insurance/{Page}` |
| Patient Field Defs | Setup > Family / Insurance > Patient Field Defs | `/setup/patients/{Page}` |
| Payer IDs | Setup > Family / Insurance > Payer IDs | `/setup/insurance/{Page}` |
| Required Fields | Setup > Family / Insurance > Required Fields | `/setup/patients/{Page}` |
| Allocations | Setup > Account > Allocations | `/setup/account/{Page}` |
| Fee Schedules | Setup > Account > Fee Schedules | `/setup/fees` |
| Pay Plan Templates | Setup > Account > Pay Plan Templates | `/setup/account/{Page}` |
| Auto Codes | Setup > Chart > Auto Codes | `/setup/chart/{Page}` |
| Auto Notes | Setup > Chart > Auto Notes | `/setup/notes` |
| Code Groups | Setup > Chart > Code Groups | `/setup/chart/{Page}` |
| Laboratories | Lists > Laboratories; also found under Setup > Chart | `/lists/laboratories` |
| Procedure Buttons | Setup > Chart > Procedure Buttons | `/setup/chart/{Page}` |
| Camera | Setup > Imaging > Camera | `/setup/imaging/{Page}` |
| Mounts | Setup > Imaging > Mounts | `/setup/imaging/{Page}` |
| Scanning | Setup > Imaging > Scanning | `/setup/imaging/{Page}` |
| Automation | Setup > Manage > Automation | `/setup/manage/{Page}` |
| E-mail | Setup > Manage > E-mail | `/setup/manage/{Page}` |
| Inventory | Setup > Manage > Inventory | `/setup/manage/{Page}` |
| Messaging | Setup > Manage > Messaging | `/setup/manage/{Page}` |
| Messaging Buttons | Setup > Manage > Messaging Buttons | `/setup/manage/{Page}` |
| Reports | Setup > Manage > Reports | `/setup/manage/{Page}` |
| Softphone | Setup > Manage > Softphone | `/setup/manage/{Page}` |
| Tasks | Setup > Manage > Tasks | `/setup/manage/{Page}` |
| Time Cards | Setup > Manage > Time Cards | `/setup/manage/{Page}` |
| Computers | Setup > Shared devices > Computers | `/setup/devices` |
| Data Paths | Setup > Advanced Setup > Data Paths | `/setup/advanced/{Page}` |
| HIE | Setup > Advanced Setup > HIE | `/setup/advanced/{Page}` |
| Show Features | Setup > Advanced Setup > Show Features | `/setup/advanced/{Page}` |
| Scheduled Processes | Setup > Advanced Setup > Scheduled Processes | `/setup/advanced/{Page}` |
| SSH Host Keys | Setup > Advanced Setup > SSH Host Keys | `/setup/advanced/{Page}` |
| Letters | Setup > Forms and Notes > Letters | `/setup/forms` |
| Questionnaire | Setup > Forms and Notes > Questionnaire | `/setup/forms` |
| Quick Paste Notes | Setup > Forms and Notes > Quick Paste Notes | `/setup/notes` |
| Sheets | Setup > Forms and Notes > Sheets | `/setup/forms` |
| Spell Check | Setup > Forms and Notes > Spell Check; the browser checks spelling | `/setup/notes` |
| Alert Categories | Setup > Users and Security > Alert Categories | `/setup/manage/{Page}` |
| Security | Setup > Users and Security > Security | `/setup/security` |
| Security Add User | Setup > Users and Security > Security > Add User | `/setup/security` |
| Security Badges | Setup > Users and Security > Security > Badges | `/setup/security` |
| Allergies | Lists > Allergies | `/lists/clinical` |
| Discount Plans | Lists > Discount Plans | `/insurance/discount-plans` |
| Employees | Lists > Employees | `/lists/employees` |
| Employers | Lists > Employers | `/lists/employers` |
| Insurance Carriers | Lists > Insurance Carriers | `/lists/carriers` |
| Insurance Plans | Lists > Insurance Plans | `/insurance/plans` |
| Lab Cases | Appointments > Lab Cases; also found under Lists | `/lab-cases` |
| Medications | Lists > Medications | `/lists/clinical` |
| Pharmacies | Lists > Pharmacies | `/lists/pharmacies` |
| Prescriptions | Setup > Chart > Prescriptions; also found under Lists | `/setup/chart/{Page}` |
| Problems | Lists > Problems | `/lists/clinical` |
| Providers | Lists > Providers | `/lists/providers` |
| Referrals | Lists > Referrals | `/lists/referrals` |
| State Abbreviations | Lists > State Abbreviations | `/lists/places` |
| Postal Codes | Lists > Postal Codes (Canada) | `/lists/places` |
| Zip Codes | Lists > Zip Codes | `/lists/places` |
| Graphic | Reports > Graphic | `/reports/graphs` |
| Screen Snipping Tool | Windows+Shift+S, then paste in Imaging or on a claim | (part of Imaging) |
| Print Screen Tool | Gone: the browser prints any page (Ctrl+P) | (none) |
| Audit Trail | Tools > Audit Trail | `/audit` |
| CC Recurring Charges | Manage > Billing > CC Recurring Charges; also under Tools | `/billing/recurring-cards` |
| Certifications | Manage > Certifications; also found under Tools | `/certifications` |
| Database Maintenance | Tools > Database Maintenance | `/tools/maintenance` |
| Kiosk | Manage > Kiosk; the patient's screen is an app of its own | `/kiosk` |
| Kiosk Manager | Tools > Kiosk Manager | `/kiosk` |
| Ortho Auto Claims | Manage > Ortho Auto Claims; also found under Tools | `/insurance/ortho-claims` |
| Setup Wizard | Setup > Setup Wizard; also found under Tools | `/setup/wizard` |
| Zoom | Gone: the browser zooms (Ctrl and +) | (none) |
| Postcards | Tools > Advertising > Postcards | `/postcards` |
| Close Payment Plans | Tools > Misc Tools > Close Payment Plans | `/tools/{Tool}` |
| Database Maintenance Pat | Tools > Database Maintenance > Patient | `/tools/maintenance` |
| Merge Billing Types | Tools > Merge > Billing Types | `/tools/merge/{Kind}` |
| Merge Discount Plans | Tools > Merge > Discount Plans | `/tools/merge/{Kind}` |
| Merge Image Categories | Tools > Merge > Image Categories | `/tools/merge/{Kind}` |
| Merge Medications | Tools > Merge > Medications | `/tools/merge/{Kind}` |
| Merge Patients | Tools > Merge > Patients | `/tools/merge/{Kind}` |
| Merge Providers | Tools > Merge > Providers | `/tools/merge/{Kind}` |
| Merge Referrals | Tools > Merge > Referrals | `/tools/merge/{Kind}` |
| Move Subscribers | Insurance Plans > Move Subscribers; also found under Tools | `/insurance/plans` |
| Patient Status Setter | Tools > Misc Tools > Patient Status Setter | `/tools/{Tool}` |
| Shutdown All Workstations | Gone: a new version loads without closing workstations | (none) |
| Telephone Numbers | Tools > Misc Tools > Telephone Numbers | `/tools/{Tool}` |
| Test Latency | Help > About > Speed | `/about` |
| File Monitor | Gone: the browser opens no image folder; the server does | (none) |
| Update | Help > About shows the version; the server updates the web app | `/about` |
| About | Help > About | `/about` |
| Dictations | Header > Dictations; on a phone in the person's menu | (panel) |

</details>

<details>
<summary><b>Appointments: toolbar</b> (11)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| Wait Rm | Waiting Room in the book's side column; opens in its own window | `/appointments/book` |
| Print | Button Print on the appointment book | (print) |
| Lists | Menu Lists on the appointment book | `/appointments/worklist` |
| Pat Appts | Button Pat Appts on the appointment book | `/patients/{PatNum}/appointments` |
| Make Appt | Button Make Appt on the appointment book | `/patients/{PatNum}/appointments` |
| Make Recall | Button Make Recall on the appointment book | `/patients/{PatNum}/appointments` |
| Unsched | Button Unsched on the selected appointment | `/appointments/{AptNum}` |
| Break | Button Break on the selected appointment | `/appointments/{AptNum}` |
| Complete | Button Complete on the selected appointment | `/appointments/{AptNum}` |
| Delete | Button Delete in the selected appointment's ... menu | `/appointments/{AptNum}` |
| Rapid Call | Button Rapid Call, on computers with the local helper | (program) |

</details>

<details>
<summary><b>Appointments: context menu</b> (39)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| Done (affects all users) | Reminders beside the book: right-click or ... menu > Done | `/tasks` |
| Go To | Reminders beside the book: right-click or ... menu > Go To | `/tasks` |
| Appointment Tasks | Right-click or ... menu of an appointment > Appointment Tasks | `/appointments/{AptNum}` |
| Call Home Phone | Right-click or ... menu of an appointment > Call Home Phone | (panel) |
| Call Work Phone | Right-click or ... menu of an appointment > Call Work Phone | (panel) |
| Call Wireless Phone | Right-click or ... menu of an appointment > Call Wireless Phone | (panel) |
| Send Text | Right-click or ... menu of an appointment > Send Text | (panel) |
| Send Confirmation Text | Right-click or ... menu of an appointment > Send Confirmation Text | (panel) |
| Missed - Delete Appointment | Break Appointment > Missed, then Delete | `/appointments/{AptNum}` |
| Missed - Send to Unscheduled List | Break Appointment > Missed, then Unscheduled List | `/appointments/{AptNum}` |
| Missed - Copy To Pinboard | Break Appointment > Missed, then Pinboard | `/appointments/{AptNum}` |
| Missed - Leave on Appt Book | Break Appointment > Missed, then Leave on Appt Book | `/appointments/{AptNum}` |
| Cancelled - Delete Appointment | Break Appointment > Cancelled, then Delete | `/appointments/{AptNum}` |
| Cancelled - Send to Unscheduled List | Break Appointment > Cancelled, then Unscheduled List | `/appointments/{AptNum}` |
| Cancelled - Copy To Pinboard | Break Appointment > Cancelled, then Pinboard | `/appointments/{AptNum}` |
| Cancelled - Leave on Appt Book | Break Appointment > Cancelled, then Leave on Appt Book | `/appointments/{AptNum}` |
| Copy to Pinboard | Right-click or ... menu of an appointment, or drag to pinboard | `/appointments/book` |
| Send to Unscheduled List | Right-click or ... menu of an appointment > Send to Unscheduled List | `/appointments/{AptNum}` |
| Break Appointment | Right-click or ... menu of an appointment > Break Appointment | `/appointments/{AptNum}` |
| Mark as ASAP | Right-click or ... menu of an appointment > Mark as ASAP | `/appointments/{AptNum}` |
| Set Complete | Right-click or ... menu of an appointment > Set Complete | `/appointments/{AptNum}` |
| Delete | Right-click or ... menu of an appointment > Delete | `/appointments/{AptNum}` |
| Patient Appointments | Right-click or ... menu of an appointment > Patient Appointments | `/patients/{PatNum}/appointments` |
| Print Label | Right-click or ... menu of an appointment > Print Label | (panel) |
| Print Card | Right-click or ... menu of an appointment > Print Card | (print) |
| Print Card for Entire Family | ... menu of an appointment > Print Card for Entire Family | (print) |
| Routing Slip | Right-click or ... menu of an appointment > Routing Slip | (print) |
| Edit Blockout | Click a blockout, or its right-click menu | `/appointments/book` |
| Cut Blockout | Right-click or ... menu of a blockout > Cut; or drag | `/appointments/book` |
| Copy Blockout | Right-click or ... menu of a blockout > Copy | `/appointments/book` |
| Paste Blockout | Right-click an empty time > Paste Blockout | `/appointments/book` |
| Delete Blockout | Right-click or ... menu of a blockout > Delete | `/appointments/book` |
| Add Blockout | Right-click an empty time > Add Blockout | `/appointments/book` |
| Blockout Cut-Copy-Paste | Menu Blockouts of the book > Cut-Copy-Paste opens a panel | `/appointments/book` |
| Clear All Blockouts for Day | Menu Blockouts of the book > Clear All for Day | `/appointments/book` |
| Clear All Blockouts for Day, Op only | Menu Blockouts of the book > Clear Day, Op only | `/appointments/book` |
| Clear All Blockouts for Day, Clinic only | Menu Blockouts of the book > Clear Day, Clinic only | `/appointments/book` |
| Edit Blockout Types | Setup > Definitions > Blockout Types; linked from the Blockouts menu | `/setup/definitions/{Category}` |
| Make Family Recall | Arrow beside Make Recall > Make Family Recall | `/patients/{PatNum}/appointments` |

</details>

<details>
<summary><b>Appointments: button</b> (15)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| Hygienists | Find a time > Hygienists | (panel of the book) |
| Providers | Find a time > Providers | (panel of the book) |
| Providers... | Find a time > provider field with several choices | (panel of the book) |
| Search | Button Search on the appointment book opens Find a time | (panel of the book) |
| Close | Close button of Find a time | (panel of the book) |
| More | Find a time > More | (panel of the book) |
| 4 | Date bar of the book > 4 months ahead | `/appointments/book` |
| 6 | Date bar of the book > 6 months ahead | `/appointments/book` |
| 3 | Date bar of the book > 3 months ahead | `/appointments/book` |
| Advanced | Find a time > Advanced | (panel of the book) |
| M | Date bar of the book > month back or ahead | `/appointments/book` |
| W | Date bar of the book > week back or ahead | `/appointments/book` |
| Today | Date bar of the book > Today | `/appointments/book` |
| Lab Cases | Lab Cases with its count beside the book | `/lab-cases` |
| Clear | Pinboard > Clear | `/appointments/book` |

</details>

<details>
<summary><b>Family: toolbar</b> (14)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| Family Members: | Label | `/patients/{PatNum}/family` |
| Add | Button Add above the family members | `/patients/{PatNum}/edit` |
| Delete | ... menu of the family member > Delete | `/patients/{PatNum}/family` |
| Set Guarantor | ... menu of the family member > Set Guarantor | (panel) |
| Move | ... menu of the family member > Move | (panel) |
| Clones: | Label | (panel) |
| Sync | Clones section of Family > Sync | (panel) |
| Break | Clones section of Family > Break | (panel) |
| Super Family: | Label | (panel) |
| Remove | Super Family section > Remove | (panel) |
| Disband | Super Family section > Disband | (panel) |
| Add Insurance | Button Add Insurance in the Insurance section of Family | `/patients/{PatNum}/insurance` |
| Discount Plan | Button Discount Plan in the Insurance section of Family | `/patients/{PatNum}/insurance` |
| Communication | Patient's header > ... > Communication | `/patients/{PatNum}/communication` |

</details>

<details>
<summary><b>Family: context menu</b> (2)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| Plans for Family | Insurance section of Family, ... menu > Plans for Family | `/patients/{PatNum}/insurance` |
| Drop Discount Plan | Insurance section of Family, ... menu > Drop Discount Plan | `/patients/{PatNum}/insurance` |

</details>

<details>
<summary><b>Account: toolbar</b> (8)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| Payment | Account, button Payment, with patient, insurance and prepayment choices | `/payments/{PayNum}` |
| Adjustment | Account, button Adjustment: panel beside the ledger | (panel) |
| New Claim | Account, button New Claim, for the procedures selected | `/claims/{ClaimNum}` |
| Payment Plan | Account, button Payment Plan: patient or insurance | `/payment-plans/{PayPlanNum}` |
| Installment Plan | Account, Payment Plan menu > Installment Plan | `/patients/{PatNum}/account` |
| Quick Procs | Account, button Quick Procs: type codes or choose from menu | `/patients/{PatNum}/account` |
| Repeating Charge | Account, button Repeating Charge | (panel) |
| Statement | Account, button Statement, with a menu of kinds | (panel) |

</details>

<details>
<summary><b>Account: context menu</b> (34)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| Primary | Account, New Claim menu > Primary | `/claims/{ClaimNum}` |
| Secondary | Account, New Claim menu > Secondary | `/claims/{ClaimNum}` |
| Medical | Account, New Claim menu > Medical | `/claims/{ClaimNum}` |
| Other | Account, New Claim menu > Other: choose the plan | `/claims/{ClaimNum}` |
| Walkout | Account, Statement menu > Walkout | (panel) |
| Email | Account, Statement menu > Email | (panel) |
| Receipt | Account, Statement menu > Receipt | (panel) |
| Invoice | Account, Statement menu > Invoice | (panel) |
| Limited | Account, Statement menu > Limited | (panel) |
| Limited (Custom) | Account, Statement menu > Limited (Custom) | (panel) |
| More Options | Account, Statement menu > More Options | (panel) |
| Standard Monthly | Gone: this menu is not shown; use Repeating Charge | (none) |
| Email Monthly | Gone: this menu is not shown; use Repeating Charge | (none) |
| Canada Monthly | Gone: this menu is not shown; use Repeating Charge | (none) |
| Allocate Unearned | Account, Payment menu > Allocate Unearned | `/payments/{PayNum}` |
| Income Transfer | Account, Payment menu > Income Transfer | `/patients/{PatNum}/income-transfer` |
| Get CareCredit Self-Service Link | Account, Payment menu > Get CareCredit Self-Service Link | (panel) |
| Payment Plan | Account, Payment Plan menu > Payment Plan | `/payment-plans/{PayPlanNum}` |
| Insurance Payment Plan | Account, Payment Plan menu > Insurance Payment Plan | `/payment-plans/{PayPlanNum}` |
| Apply Sales Tax | Account, Adjustment menu > Apply Sales Tax to procedures selected | (panel) |
| Add Multiple | Account, Adjustment menu > Add Multiple | (panel) |
| Add Adjustment | Right-click or ... menu of a procedure > Add Adjustment | (panel) |
| Refund | Right-click or ... menu of a payment > Refund | `/payments/{PayNum}` |
| Edit Charge | Right-click or ... menu of a plan charge > Edit Charge | `/payment-plans/{PayPlanNum}` |
| Delete Charge | Right-click or ... menu of a plan charge > Delete Charge | `/payment-plans/{PayPlanNum}` |
| Snip Attachment for DentalXChange | Windows+Shift+S, then right click of the claim > Paste Attachment(s) | (panel of Claim) |
| Select Attachment for DentalXChange | Right click or ... menu of a claim > Select Attachment | (panel of Claim) |
| Paste Attachment(s) for DentalXChange | Right click or ... menu of a claim > Paste Attachment(s) | (panel of Claim) |
| View Sent Attachments for DentalXChange | Right click or ... menu of a claim > View Attachments | (panel of Claim) |
| Refund (work not performed) | Right-click or ... menu of a payment > Refund (work not performed) | `/payments/{PayNum}` |
| Sales Tax | Account, Quick Procs menu > Sales Tax | `/patients/{PatNum}/account` |
| Service Date View | Right-click or ... menu of the ledger > Service Date View | `/patients/{PatNum}/account` |
| Service Date View Window | Service Date View > open in a window of its own | `/patients/{PatNum}/service-dates` |
| No quick charge procedures defined. Go to Setup / Definitions to add. | Label | `/patients/{PatNum}/account` |

</details>

<details>
<summary><b>Account: button</b> (11)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| Credit Card Manage | Account, button Credit Card Manage | `/patients/{PatNum}/cards` |
| Service Date View | Account, switch between Ledger and Service Date View | `/patients/{PatNum}/account` |
| Today | Account, date filter > Today | `/patients/{PatNum}/account` |
| All Dates | Account, date filter > All Dates | `/patients/{PatNum}/account` |
| Last 90 Days | Account, date filter > Last 90 Days | `/patients/{PatNum}/account` |
| Last 45 Days | Account, date filter > Last 45 Days | `/patients/{PatNum}/account` |
| Refresh | Account updates by itself; date filter applies at once | `/patients/{PatNum}/account` |
| Default | Account > Ortho Case, button Default beside date or months | `/patients/{PatNum}/ortho-case` |
| Override | Account > Ortho Case: change date or months in place | `/patients/{PatNum}/ortho-case` |
| Make Active | Account > Ortho Case, button Make Active | `/patients/{PatNum}/ortho-case` |
| Add Ortho Case | Account > Ortho Case, button Add Ortho Case | `/patients/{PatNum}/ortho-case` |

</details>

<details>
<summary><b>Treatment Plan: toolbar</b> (9)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| PreAuthorization | Button PreAuthorization above the plan | (panel) |
| Discount | Button Discount above the plan | `/patients/{PatNum}/treatment-plan` |
| Update Fees | Button Update Fees above the plan | `/patients/{PatNum}/treatment-plan` |
| LabCase | Button Lab Case above the plan | `/lab-cases/{LabCaseNum}` |
| Consent | Button Consent with its list of forms | `/forms/{SheetNum}` |
| Print TP | Button Print TP | `/patients/{PatNum}/treatment-plan` |
| Email TP | Button Email TP | (panel) |
| Sign TP | Button Sign TP; also on a tablet | `/treatment-plans/{TreatPlanNum}/sign` |
| Add Procs | Button Add Procs | `/patients/{PatNum}/treatment-plan` |

</details>

<details>
<summary><b>Treatment Plan: context menu</b> (7)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| Snip Attachment for DentalXChange | Panel Attachments > Snip, for DentalXChange | (panel of Claim) |
| Select Attachment for DentalXChange | Panel Attachments > Select, for DentalXChange | (panel of Claim) |
| Paste Attachment(s) for DentalXChange | Panel Attachments > Paste, for DentalXChange | (panel of Claim) |
| View Sent Attachments for DentalXChange | Panel Attachments > Sent, for DentalXChange | (panel of Claim) |
| Withdraw Predetermination... | Right-click or ... menu of a predetermination | (panel) |
| Go To Appointment | Panel of a plan: right-click a procedure, or the link in its column Apt | `/patients/{PatNum}/treatment-plan` |
| Go To Planned Appointment | Panel of a plan: right-click a procedure, or the link in its column Apt | `/patients/{PatNum}/treatment-plan` |

</details>

<details>
<summary><b>Treatment Plan: button</b> (7)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| Plan Appt | Button Plan Appt for the marked procedures | `/patients/{PatNum}/treatment-plan` |
| Refresh | Gone: the page keeps itself current; the browser reloads | `/patients/{PatNum}/treatment-plan` |
| Save TP | Button Save TP | `/patients/{PatNum}/treatment-plan` |
| Delete | Button Delete for the marked procedures | `/patients/{PatNum}/treatment-plan` |
| New TP | Button New TP | `/patients/{PatNum}/treatment-plan` |
| Ins Rem | Insurance remaining at Benefits, for everybody; in the Windows app only in Canada | `/patients/{PatNum}/treatment-plan` |
| Plan + Release | Button Plan + Release; opens the new planned appointment at Scheduling | `/patients/{PatNum}/treatment-plan` |

</details>

<details>
<summary><b>Treatment Plan: list</b> (1)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| Set Priority | Set Priority beside the procedures; also in their right-click or ... menu | `/patients/{PatNum}/treatment-plan` |

</details>

<details>
<summary><b>Treatment Plan: tab</b> (3)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| Show | Show beside the procedures, with the same boxes | `/patients/{PatNum}/treatment-plan` |
| Sort by | Sort by, below Show | `/patients/{PatNum}/treatment-plan` |
| Printing | Left out: plans from before version 17.1 print with the practice's layout | `/patients/{PatNum}/treatment-plan` |

</details>

<details>
<summary><b>Treatment Plan: field</b> (1)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| Estimates as of | Estimates as of, above the procedures; in the address too | `/patients/{PatNum}/treatment-plan` |

</details>

<details>
<summary><b>Chart: toolbar</b> (13)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| Print | Button Print, or Ctrl+P | (part of Chart) |
| New Rx | Button New Rx | `/patients/{PatNum}/prescriptions` |
| eRx | Button eRx | (frame or window) |
| LabCase | Button Lab Case | `/lab-cases/{LabCaseNum}` |
| Perio Chart | Button Perio Chart, or tab Perio of the patient | `/patients/{PatNum}/perio` |
| Consent | Button Consent with its list of forms | `/forms/{SheetNum}` |
| Tooth Chart | Button Tooth Chart | `/patients/{PatNum}/chart/teeth` |
| Exam Sheet | Button Exam Sheet | `/patients/{PatNum}/exam-sheets` |
| Commlog | Button Commlog, on every page of a patient | (panel) |
| CCD | Tab EHR of the patient > CCD | `/patients/{PatNum}/ehr` |
| EHR | Tab EHR of the patient | `/patients/{PatNum}/ehr` |
| Layout | Left out: the Chart has one arrangement; Layout in its ... menu says so | `/patients/{PatNum}/chart` |
| Communication | Tab Communication of the patient | `/patients/{PatNum}/communication` |

</details>

<details>
<summary><b>Chart: context menu</b> (36)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| Delete | Right-click or ... menu of a row; key Delete | (part of Chart) |
| Set Complete | Right-click or ... menu of a row > Set Complete | (part of Chart) |
| Set Existing Current | Right-click or ... menu of a row > Set Existing Current | (part of Chart) |
| Set Existing Other | Right-click or ... menu of a row > Set Existing Other | (part of Chart) |
| Edit All | Mark rows, then Edit All in the bar above | (part of Chart) |
| Group Note | Mark rows, then Group Note in the bar above | (part of Chart) |
| Print Progress Notes ... | Button Print > Progress Notes | (part of Chart) |
| Print Day for Hospital | Button Print > Day for Hospital | (part of Chart) |
| Detach Lab Fee | Right-click or ... menu of a row > Detach Lab Fee | (part of Chart) |
| Attach Lab Fee | Mark rows, then Attach Lab Fee in the ... menu | (part of Chart) |
| Print Routing Slip | Button Print > Routing Slip | (print) |
| Group for Multiple Visits | Mark rows, then Group for Multiple Visits | (part of Chart) |
| View Multivisit Group(s) | Right-click or ... menu of a row > View Multivisit Groups | (part of Chart) |
| Show Big | Button Large in the corner of the tooth chart | `/patients/{PatNum}/chart/teeth` |
| Save to Images | Right-click or ... menu of the tooth chart > Save to Images | `/patients/{PatNum}/chart/teeth` |
| Refresh | Gone: the page keeps itself current; the browser reloads | `/patients/{PatNum}/chart` |
| Pending Prescriptions | Arrow at eRx > Pending Prescriptions | (frame or window) |
| Refill Requests | Arrow at eRx > Refill Requests | (frame or window) |
| Transaction Errors | Arrow at eRx > Transaction Errors | (frame or window) |
| Rx Manage | Tab Prescriptions of the patient | `/patients/{PatNum}/prescriptions` |
| New Chart Letter... | Chart letters > New Chart Letter | (panel) |
| Edit Document | Right-click or ... menu of a chart letter > Edit | (panel) |
| Properties | Right-click or ... menu of a chart letter > Properties | (panel) |
| Delete Chart Letter | Right-click or ... menu of a chart letter > Delete | (panel) |
| Edit Procedure... | Click the row; also in its right-click or ... menu | `/procedures/{ProcNum}` |
| Auto Note... | Right-click or ... menu of a note > Auto Note | (part of Chart) |
| Edit Auto Note | Right-click or ... menu of a note > Edit Auto Note | (part of Chart) |
| Append... | Right-click or ... menu of a locked note > Append | (part of Chart) |
| Add Procedure... | Right-click or ... menu > Add Procedure | (part of Chart) |
| Sign Note... | Right-click or ... menu of a note > Sign Note | (part of Chart) |
| Insert Auto Note... | Auto Note button of the note field | (part of Chart) |
| Open Group Note... | Group Note button of the note field | (part of Chart) |
| Scheduling... | Right-click or ... menu of a planned appointment > Scheduling | `/appointments/{AptNum}` |
| Visit Summary... | Chart > ... > Visit Summary... | (panel) |
| Record Visit... | Button Record Visit beside Dictate | (panel) |
| Add/Edit Layouts | Left out: the Chart has one arrangement; Layout in its ... menu says so | `/patients/{PatNum}/chart` |

</details>

<details>
<summary><b>Chart: button</b> (44)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| D | Surface button D in procedure entry | `/patients/{PatNum}/chart` |
| B/F | Surface button B/F in procedure entry | `/patients/{PatNum}/chart` |
| L | Surface button L in procedure entry | `/patients/{PatNum}/chart` |
| L5 | Surface button L5 in procedure entry | `/patients/{PatNum}/chart` |
| M | Surface button M in procedure entry | `/patients/{PatNum}/chart` |
| OK | Enter in the code field of procedure entry | `/patients/{PatNum}/chart` |
| Procedure List | Button Procedure List; or type the code's name | `/patients/{PatNum}/chart` |
| B5 | Surface button B5 in procedure entry | `/patients/{PatNum}/chart` |
| O/I | Surface button O/I in procedure entry | `/patients/{PatNum}/chart` |
| Set Mixed Dentition | Missing/Primary > Set Mixed Dentition | `/patients/{PatNum}/chart/teeth` |
| Set All Permanent | Missing/Primary > Set All Permanent | `/patients/{PatNum}/chart/teeth` |
| Set All Primary | Missing/Primary > Set All Primary | `/patients/{PatNum}/chart/teeth` |
| Permanent | Missing/Primary, or right-click the tooth > Permanent | `/patients/{PatNum}/chart/teeth` |
| Primary | Missing/Primary, or right-click the tooth > Primary | `/patients/{PatNum}/chart/teeth` |
| Unhide | Missing/Primary > list of hidden teeth > Unhide | `/patients/{PatNum}/chart/teeth` |
| Not Missing | Missing/Primary, or right-click the tooth > Not Missing | `/patients/{PatNum}/chart/teeth` |
| Missing | Missing/Primary, or right-click the tooth > Missing | `/patients/{PatNum}/chart/teeth` |
| Hidden | Missing/Primary, or right-click the tooth > Hidden | `/patients/{PatNum}/chart/teeth` |
| Edentulous | Missing/Primary > Edentulous | `/patients/{PatNum}/chart/teeth` |
| Selected Teeth | Movements > Clear > Selected Teeth | `/patients/{PatNum}/chart/teeth` |
| All Teeth | Movements > Clear > All Teeth | `/patients/{PatNum}/chart/teeth` |
| + | Movements > + beside each shift, rotation and tip | `/patients/{PatNum}/chart/teeth` |
| - | Movements > - beside each shift, rotation and tip | `/patients/{PatNum}/chart/teeth` |
| Apply | Movements > Apply | `/patients/{PatNum}/chart/teeth` |
| Pinboard | Planned appointments > Pinboard, or drag to the pinboard | `/patients/{PatNum}/chart` |
| Delete | Delete in Planned appointments, Draw or Ortho, for the marked | `/patients/{PatNum}/chart` |
| Add | Add in Planned appointments, or for a text in Draw | `/patients/{PatNum}/chart` |
| ... | Date range above the progress notes | (part of Chart) |
| Down | Planned appointments > drag the row, or Down | `/patients/{PatNum}/chart` |
| Up | Planned appointments > drag the row, or Up | `/patients/{PatNum}/chart` |
| All | Show > All | (part of Chart) |
| None | Show > None | (part of Chart) |
| Move Text | Draw > Move Text | `/patients/{PatNum}/chart/teeth` |
| Change Color | Draw > Change Color | `/patients/{PatNum}/chart/teeth` |
| Eraser | Draw > Eraser | `/patients/{PatNum}/chart/teeth` |
| Pen | Draw > Pen | `/patients/{PatNum}/chart/teeth` |
| Pointer | Draw > Pointer | `/patients/{PatNum}/chart/teeth` |
| Other | Draw > color > Other | `/patients/{PatNum}/chart/teeth` |
| Hide | Ortho > Hide for the chosen teeth | `/patients/{PatNum}/chart/teeth` |
| Prescriptions | Ortho hardware > Prescriptions | `/patients/{PatNum}/ortho` |
| Add Single | Ortho hardware > Add Single | `/patients/{PatNum}/ortho` |
| Copy | Ortho hardware > Copy from an earlier visit | `/patients/{PatNum}/ortho` |
| New TP | Treatment plans in the Chart > New TP | `/patients/{PatNum}/treatment-plan` |
| invisible | Gone: a hidden button | (none) |

</details>

<details>
<summary><b>Imaging: toolbar</b> (37)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| Fit 1 | Button Fit 1 in the viewer | `/images/{DocNum}` |
| Crop | Button Crop in the viewer | `/images/{DocNum}` |
| Pan | Button Pan, or drag with the space bar held | `/images/{DocNum}` |
| Adj | Button Adjust, for an image in its mount | (part of the viewer) |
| Size/Rotation | Size/Rotation in the ... menu of the viewer | `/images/{DocNum}` |
| FlipH | Button Flip in the viewer | `/images/{DocNum}` |
| -90 | Button Rotate Left in the viewer | `/images/{DocNum}` |
| +90 | Button Rotate Right in the viewer | `/images/{DocNum}` |
| 180 | Rotate > 180 in the viewer | `/images/{DocNum}` |
| Draw | Button Draw in the viewer | `/images/{DocNum}` |
| Unmount | Right-click an image in the mount > Unmount, or drag | (part of the viewer) |
| Color | Draw > Color | `/images/{DocNum}` |
| Text | Draw > Text | `/images/{DocNum}` |
| Pen | Draw > Pen | `/images/{DocNum}` |
| Line | Draw > Line | `/images/{DocNum}` |
| Polygon | Draw > Polygon | `/images/{DocNum}` |
| Edit Points | Draw > Edit Points | `/images/{DocNum}` |
| Measure | Draw > Measure | `/images/{DocNum}` |
| Set Scale | Draw > Set Scale | `/images/{DocNum}` |
| Eraser | Draw > Eraser | `/images/{DocNum}` |
| Change Color | Draw > Change Color | `/images/{DocNum}` |
| Filter | Draw > Filter | `/images/{DocNum}` |
| Close | Draw > Close, or key Esc | `/images/{DocNum}` |
| Print | Button Print | `/patients/{PatNum}/images` |
| Delete | Button Delete; key Delete | `/patients/{PatNum}/images` |
| Info | Button Info | (panel) |
| Enhance | Button Enhance in the viewer | `/images/{DocNum}` |
| Teeth | Button Teeth, also in the item's info | (panel) |
| Sign | Button Sign, also in the item's info | (panel) |
| Scan: | Label | (part of Imaging) |
| Mount / Acquire | Button Mount / Acquire (local helper) | `/patients/{PatNum}/capture` |
| Camera | Button Camera | `/patients/{PatNum}/camera` |
| Import | Button Import, or drop files on the page | (part of Imaging) |
| Export | Button Export | `/patients/{PatNum}/images` |
| Copy | Button Copy; also Ctrl+C | `/patients/{PatNum}/images` |
| Paste | Button Paste; also Ctrl+V | (part of Imaging) |
| Forms | Button Forms with its list of blank forms | `/patients/{PatNum}/images` |

</details>

<details>
<summary><b>Imaging: context menu</b> (13)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| Print | Right-click or ... menu of an item > Print | `/patients/{PatNum}/images` |
| Delete | Right-click or ... menu of an item; key Delete | `/patients/{PatNum}/images` |
| Info | Click Info; beside the image | (panel) |
| Find Tasks | Right-click or ... menu of an item > Find Tasks | `/tasks` |
| Print All in Category | Right-click or ... menu of a category > Print All | `/patients/{PatNum}/images` |
| Import Automatically | Arrow at Import > Import Automatically (Chrome and Edge) | (part of Imaging) |
| Move to Patient... | Right-click or ... menu of an item > Move to Patient | `/patients/{PatNum}/images` |
| Export TIFF | Arrow at Export > Export TIFF | `/patients/{PatNum}/images` |
| Copy | Arrow at Copy > Copy; also Ctrl+C | `/patients/{PatNum}/images` |
| Copy without drawings | Arrow at Copy > Copy without drawings | `/patients/{PatNum}/images` |
| Quick photos | Arrow at Camera > Quick photos | `/patients/{PatNum}/capture` |
| Unsaved photos | Arrow at Camera > Unsaved photos | `/images/unassigned` |
| Video window (single photos)... | Arrow at Camera > Single photos | `/patients/{PatNum}/capture` |

</details>

<details>
<summary><b>Imaging: button</b> (5)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| Go To | Import Automatically: the name of the folder is shown; a browser can't open it in Windows | (part of Imaging) |
| Start | Import Automatically > Start | (part of Imaging) |
| Close | Import Automatically > Close | (part of Imaging) |
| Change | Import Automatically > Change the folder | (part of Imaging) |
| Layers | Button Layers beside the Pearl findings | `/images/{DocNum}` |

</details>

<details>
<summary><b>Manage: button</b> (24)</summary>

| In the Windows app | In the web app | Address |
|---|---|---|
| ERAs | Manage > ERAs | `/insurance/eras` |
| Import Ins Plans | Manage > Import Ins Plans | `/insurance/plan-import` |
| Emails | Manage > Emails | `/email` |
| Supply Inventory | Manage > Supply Inventory | `/supplies` |
| Batch Ins | Manage > Batch Ins | `/insurance/payments` |
| Billing | Manage > Billing | `/billing/statements` |
| Accounting | Manage > Accounting | `/accounting` |
| Backup | Tools > Backup, also on Manage | `/tools/backup` |
| Deposits | Manage > Deposits | `/deposits` |
| Send Claims | Manage > Send Claims | `/insurance/claims` |
| Tasks | Tasks in the header, also on Manage | `/tasks` |
| Collections | Manage > Collections | `/collections` |
| Maintenance | Manage > Maintenance | `/maintenance` |
| Workflow | Manage > Workflow | `/workflow` |
| Send Message | Messages panel, button Send | (panel) |
| Ack | Messages panel, button Ack on a message | (panel) |
| View Schedule | Manage > Time Clock > View Schedule | `/appointments/schedules` |
| Manage | Manage > Time Clock > Manage time cards | `/time-cards` |
| View Breaks | Manage > Time Clock > employee > Time Card, view Breaks | `/time-cards/{EmployeeNum}` |
| Clock Out For: | Manage > Time Clock, button Clock Out, with a choice | (part of Manage) |
| View Time Card | Manage > Time Clock > employee > Time Card | `/time-cards/{EmployeeNum}` |
| Clock In | Manage > Time Clock, button Clock In | (part of Manage) |
| Daycare | Ends, as in the Windows app | (none) |
| Daycare Check-In | Ends, as in the Windows app | (none) |

</details>

<!-- /generated -->

## Operations that are missing

The web app first looks for a way with the operations there are: a plain table operation, a part or filter of an existing one, one read for a
screen, one action for a whole save. A new operation comes last. What is left:

| | Needed for | What there is | Proposed | Kind | Phase |
|---|---|---|---|---|---|
| G1 | Widths, sort orders, saved lists, density of a person | `setUserOdPrefs` keeps settings of a person by kind; no kind fits | One more kind for settings of a screen, by the screen's name | A value | 1 |
| G2 | One search field for name, phone, birth date, number | `searchPatients` takes each in a field of its own, and all must fit | One more member, `Text`, that may fit any of them. Until then the page decides by what is typed | A member | 1 |
| G3 | The patient's bar on pages of a record (claim, payment) | `searchPatients` with `PatNums` gives the names, and with the next version of the server the picture (`Parts` `Picture`, for 1 to 20 `PatNums`) | Nothing. Until then the header shows the patient's letters | | 2 |
| G4 | Forms still missing, in the panel of an appointment | `getAppointmentEdit` has parts; forms are in `getPatientForms` and `listFormsDue` | One more part of `getAppointmentEdit`. Until then a second request | A part | 2 |
| G6 | Small pictures of X-rays when the web server stands far from the files | `getDocumentFile` gives the whole file; the web server makes it smaller | Nothing at first. If measuring shows a need: the longest side as a parameter | A parameter | 4 |
| G7 | The web server asks for the names of the sign-in page and finds a badge | `getSignInScreen` and `findAuthDirectoryUsers` are for the practice's own program on its workstations | The web server is registered the same way, and the description says so | Text | 0 |
| G10 | The scanners and printers in the network: name, address, the mark of its certificate, which computers use it | `setPrinter` keeps a printer's name for a computer and a kind of paper; the computers' settings know only what is attached to them | One more preference with the list, saved with `savePreferences`, in [this form](#the-list-of-scanners-and-printers-g10) | A value | 2 |
| G11 | Canadian claims: sending, asking, reading the answer | `listCanadianNetworks`, `importCanadianCarriers`; the messages themselves are made by the Windows app | The messages are made and read in the API, as for the other claims: an action to send one and a read of its answer, designed when its turn comes | Rules of its own | 7, step 9 |
| G12 | Central Manager: several offices at once, and a patient sent from one to another, the same in both programs | Each office's API knows only its own office | The office's own API asks the others. Five operations, a parameter, a member, a preference and a permission: [what it needs](pages/central.md#what-it-needs) | Rules of its own | 7, step 10 |
| G13 | The texts in a mount, such as the patient's name and the day | `getMountView` gives them as they are stored, with the names of their fields; the Windows app fills and masks them | One more member of each of its `Items`, `TextFilled`: filled in and masked by the API. Written for a later version. Until then the page shows the text as it is stored | A member | 4 |
| C1 | A click on a procedure button, a typed or picked code, and Add Procs | `createProcedures` takes finished entries. The rules that make entries (area, teeth, auto codes, visits, groups of visits, six pictures) stand in the Windows app only | **Decided, to be built for a later version of the API:** `createProcedures` also takes `ProcButtonNum`, `ProcButtonQuickNum` or a code, each with teeth and surfaces, in place of finished `Entries`. A button and a typed or picked code are told apart in the request, as a button alone takes the quadrants in turn. When something lacks, nothing is written, and the answer names everything that lacks at once. The page holds none of the rules. With the server after 1.0.0: it names `ProcedurePicks` in `getCapabilities`, and the page is built for it | A member | 3 |
| G14 | X-rays of more than 8 bits | `getMountView` has no name under which the images of a mount belong together as one study | One more member of a mount, `StudyKey`: 16 random bytes, made once and kept for good, as the name of a study is never made from numbers. A mount that has images already keeps the study of its files, as both programs must name the same one; the API then answers that one. Until then the web app takes X-rays with 8 bits, and says why | A member | 5 |
| G15 | Who has a claim open, in a browser | `takeClaimEditLock`, `keepClaimEditLock` and `giveBackClaimEditLock` hold a claim for a person at a computer, by the computer's name, which a browser doesn't know | The name of the window or of its sign-in in place of the computer's. Until then the hold goes by the computer's address, with "Web" before it | Text | 2 |
| G16 | Place of Service, and Crown, Bridge, or Denture, in `claim` | `saveClaimEdit` keeps both on the claim only. The Windows app also changes the claim's procedures, in a request of its own (`updateProcedures` with `Source` `EditClaim`), before or after that of the claim, and puts the first back when the second fails | `saveClaimEdit` changes the claim's procedures with them, all or nothing. Until then the page does it in two requests, as the Windows app | Part of the save | 2 |
| G17 | The paper of a payment plan, in `payment-plan`, for Print and for Sign and Print | `fillSheet` refuses this kind (422 `not_filled_here`) and says such paper comes from an operation of its own. There is none. `getPayPlanEdit` has the terms and the charges, but not the layout's other fields | `fillSheet` takes a `PaymentPlan` layout with `PayPlanNum`, as is decided for the paper of a treatment plan (T1). Until then the page signs and prints none | A kind of an existing one | 5 |
| C2 | Priorities added for a button's visits | `createDefinition`, which belongs to the setup (`DefEdit`) | **Decided** with C1: the API adds them | Part of C1 | 3 |
| C3 | The reminder of preauthorizations | `PreAuthNeed` of each row in `getTreatPlanModule` (needs `TPModule`); decisions in `listWorkflowPredeterminations` (`TPModule` or `AppointmentsModule`) | `PreAuthNeed`, as it is after the decision, for each procedure in the answer of `createProcedures`. Until then the reminder comes only for who has those permissions | A member | 3 |
| C4 | Sending marked procedures by HL7 | `listHL7Msgs`, `listHL7ProcAttaches`: reading only | An action of its own, designed with HL7 | New | 7 |
| C6 | `procbuttonquick.*` as an event of the Chart | The events exist, `x-changed-by` of `getChartModule` doesn't name them | Name them | Text | 3 |
| C7 | Erasing or recoloring a drawing, moving, changing or deleting a text | `updateToothInitial` and `deleteToothInitial` want `If-Match`, but `ETags` of `getChartModule` has only the patient, the notes and the custom fields. So `getToothInitial` has to be asked before each | `toothinitials` among the `ETags` of `getChartModule`. Until then the extra request | A value | 3 |
| C8 | Another code in Edit Procedure, `procedure`, whose fee is less than what was paid, credited and estimated for it | `saveProcedure` saves it. The Windows app adds the amounts up and asks whether to go on | **With the server after 1.0.0:** one more question of `saveProcedure` with the two amounts in its words, answered in `Answers` | A question | 3 |
| C9 | The patient's site for a procedure that Edit Procedure sets complete | `saveProcedure` takes `SiteNum`, and `getProcedureEditData` doesn't say the patient's | **With the server after 1.0.0:** `PatientSiteNum` in `getProcedureEditData`, which the page sends as `SiteNum` with Set Complete | A member | 3 |
| T1 | The paper of a treatment plan, here and in `treatment-sign` | `fillSheet` refuses this kind (422 `not_filled_here`) and says such paper comes from an operation of its own. There is none. `getTreatPlanModule` has the rows, the tooth chart and the signatures, but not the layout's other fields, nor the grids in words with their sums | **Decided, to be built for a later version of the API:** `fillSheet` takes a `TreatmentPlan` layout with `TreatPlanNum` and the Show boxes, and fills its fields and the grids, Subtotal and Total among them | A kind of an existing one | 3 |
| T2 | Save TP, when what is shown isn't as of today with maximum and deductible | `saveTreatPlan` with `ProcNums` saves only that. Anything else went with `Rows`, made by the client | **Decided, to be built for a later version of the API:** Two more members of `saveTreatPlan`: without the maximum, and `AsOf`. The page doesn't use `Rows` | Members | 3 |
| T3 | The mark `[PreAuth]` at a procedure whose saved plans the patient has all declined | `listWorkflowPredeterminations` lists a procedure only when the provider has decided something on it, or when it is in a preauthorization. Only then it can say `DeclinedOption` | **Decided, to be built for a later version of the API:** It lists an undecided procedure too when its state is `DeclinedOption`. Until then the mark stays ([known differences](#known-differences)) | A value | 1 |
| T4 | Create Preauth Now in `predetermination`, and that what the provider decided goes by itself | `decideWorkflowPredeterminations` only records the decision. Which preauthorization is made of it, sending it, and the report of what stopped it are steps of the Windows app, over `createClaimsFromProcedures`, `sendClaims` and `reportWorkflowPredeterminationNotSent`. A lapsed one that is decided Yes again waits for a new preauthorization, as one that was never sent does | **Decided, for the server after 1.0.0:** one action for a patient that makes and sends what is decided, lapsed ones that were decided again too, and says what was stopped and why; and a job of the server that does it after the quiet time. Until then the page decides, and the Windows app sends it with its next catch-up | New | 5 |
| T5 | Signing exactly what was shown | `signTreatPlan` takes `ExpectedKeyText`, by which the plan and its rows are known to be as they were read. No read answers it | **Decided, for the server after 1.0.0:** `KeyText` in `getTreatPlan`. Until then the page sends `If-Match` and the patient's sum | A value | 3 |
| T6 | The paper of a signed plan whose copy isn't kept, for Print TP and Email TP | The API fills it (`fillSheet`, with its signatures in `TreatPlanSignatures`), and the web server refuses it (409 `treat_plan_signed`): made now it has today's address and benefits. The Windows app prints it so. Without the preference `TreatPlanSaveSignedToPdf` no signed plan has a copy | **Open:** whether the web server draws it with its signatures and a line that says when it was signed and when it was made | No operation | 3 |
| O1 | The Overview of a patient in one request | Nine reads, each with its own permission: `getPatientAppointments`, `getAccountModule` and others | One read for the page with a part for each card, which says for each part that was left out which permission it needs, and which enters the opening. It also has what the page [leaves out](pages/overview.md#one-read-for-the-page) until then: plans that wait for a signature, the last check with the payer, preauthorizations, tasks about a visit, the guarantor's number and the sum that is pending for the patient | One read for a screen | 1 |
| O2 | Whether the signature of a row of the ortho chart still fits what stands in it, in `ortho-chart` | `getOrthoChartWindow` and `saveOrthoChart` give `Signature` as it is stored; the Windows app checks it and shows "Signed" or "Invalid" | **With the server after 1.0.0:** `IsSignatureValid` in each row. Until then the page says "Signed", and that it can't tell more | A member | 7 |
| P1 | Voice Charting in the perio chart | `transcribeSpeechPhrase` answers the words of a phrase. What they mean (which tooth, side and row, numbers, marks, skipped teeth, undo) is read by rules that stand in the Windows app only | **With the server after 1.0.0:** the phrase together with the place where the cursor is, answered with the readings, marks and moves, so that both programs hear the same | An operation | 3 |
| M1 | Why the current medications were not documented today, in `medical` | `saveMedicalHistory` takes No only once the reason is on file, and `createEhrNotPerformed` wants the code of what was not done. 1.0.0 doesn't say which code that is, nor which reasons fit | **With the server after 1.0.0:** `getMedicalHistory` has `NotDocumented`, the code with the reasons to choose from, and the page is built for it. With an older one Yes stays, and the page says so | A member | 3 |
| L1 | When each case is due, in `lab-cases` | `listLabCasesShown` has the three steps of a case, but in 1.0.0 not `DateTimeDue`. There the page reads `listLabCases` beside it, with the cases that aren't checked yet, 1,000 at most | **With the server after 1.0.0:** `DateTimeDue` in each row of `listLabCasesShown`, and the page is built for it | A member | 3 |
| L2 | Import of a lab order's message in `labs` | `saveEhrLab` takes an order that is taken out of its HL7 message already, and `importMedLabMessage` reads only the messages of the laboratories' interface. Taking an order out of a message, and whose it is, stands in the Windows app only | **With the server after 1.0.0:** the message itself, answered with its orders, the patient whom it names and the stored orders that it would replace; then saved for the patient whom a person confirms | An operation | 7 |
| L3 | Create PDF of a laboratory's report in `labs` | `fillSheet` fills the layout `MedLabResults` but for the grid with the results. The Windows app draws that itself and files the PDF | **With the server after 1.0.0:** an operation that draws the report and files it as a document, as `createStatementDocument` does for a statement | An operation | 7 |
| V1 | Recordings of dictations from a browser, in `dictation` | `createSpeechJob` names a file that the workstation has put into the practice's dictation folder, and a browser can't put one there | **With the server after 1.0.0:** the API takes the recording in pieces while one speaks, and `createSpeechJob` names it by its number. Until then the button Dictate is closed and says so | New | 7 |
| V2 | The practice's own terms for the transcription, in `dictation` | The Windows app sends the abbreviations that the practice uses most with each recording, so that they are written out rightly | **Waits:** `getSpeechTranscriber` gives them (`PracticeTerms`). The page sends them along (`Prompt`) once recordings from a browser are there | No operation | 7 |
| K1 | Whether a commlog's signature still fits what it was given for | `getCommlog` gives `Signature` as it is stored; the Windows app checks it against the note and the person and shows it, or says "Invalid Signature" | One more member of `getCommlog`, `IsSignatureValid`. Until then the panel says "Signed" | A member | 2 |
| K2 | The whole family's calls, texts, voicemails, faxes, e-mails and letters in one list | `listCommlogs` takes `PatNums`; the others take one patient, so a family of four would be some thirty requests | `PatNums` in `listCommCalls`, `listCommVoicemails`, `listCommTexts`, `listCommFaxes`, `listEmailMessages`, `listChartLetters`. Until then the page has no **Family** | Parameters | 2 |
| F1 | That a colleague has changed a patient's discount plan meanwhile, in `patient-insurance` | `saveDiscountPlanSub` takes no `If-Match`, and the patient's part is always sent whole. The page reads it once more just before it saves, which leaves a moment in which two saves don't see each other | `If-Match` with the `ETag` of `getDiscountPlanSub`; 412 as elsewhere | A header | 2 |
| F2 | Storing an eForm whose required questions nobody has answered yet, in `form-fill` | `saveEForm` asks for them with every save. So a new form can't be stored for a patient to fill it in on a tablet. `saveSheet` has `RequiredSkipped` for that | **With the server after 1.0.0:** `RequiredSkipped` in `saveEForm`, for the staff's save before the hand-over | One member | 3 |
| F3 | What goes from an eForm into the chart by itself, in `form-fill` | `importPatientForm` takes the values from the client, so each program would have the rules for itself | **With the server after 1.0.0:** the mark `FromForm` in `importPatientForm`. The API reads the stored form, fills what is empty, adds allergies and problems, and says what waits and why. Until then the page leads to the import, where a person decides | A member | 3 |
| F4 | That a patient has an insurance already, when two add it at the same moment, in `patient-insurance` | `addPatientInsurance` adds a coverage for the same subscription a second time; `createPatPlan` refuses it (409). The page looks just before it adds, which leaves a moment | The same 409 in `addPatientInsurance` | A refusal | 2 |
| F5 | What a box of "Same for entire family" that somebody ticks would replace, in `patient-edit` | The version of `getPatientEdit` tells when members who had the same get something else. Where they differed already it tells nothing of a further change, so the page reads the family just before the save, which leaves a moment. | **With the server after 1.0.0:** only what was changed is copied, and `savePatientEdit` names who keeps something else | A member | 2 |
| F6 | How many patients have begun a form in their own app, before one of its questions is deleted, in `eform-editor` | Such a form has only its answers, and is laid out by the layout as it is now: a question that is deleted goes with its answer. `listForms` has the forms of one patient | The number of begun forms in `getEFormDefWhole`. Until then the page says it without a number | A member | 3 |
| F7 | Choosing where an answer belongs (Db Link), the questions that come with a new insurance, the words that a label can fill in, and the eForms that come with the program, in `eform-editor` and `forms-setup` | `getEFormDefWhole` and `saveEFormDef` have the layouts of the practice. Which links a kind of field can have, with their usual choices, and the program's own eForms stand in the Windows app only | **With the server after 1.0.0:** one read with the kinds of fields, their links, the words and the program's eForms (E1 and E2 in [eform-editor.md](pages/eform-editor.md#what-the-api-lacks)). The page is built for the links, and says what waits | An operation | 3 |
| F8 | The paper of a stored eForm, for Print and Save to Images, in `form-fill` | `getEFormWhole` has its answers. The Windows app lays it out on pages itself | **Waits for the web server:** it makes the paper, as it does that of a sheet. Until then the page says so at both | The web server | 3 |
| F9 | A name that the practice's list of allergies or problems lacks, after an import by itself, in `form-fill` | `importPatientForm` with `FromForm` says that it waits (`not_in_list`), and adds nothing | **With the server after 1.0.0:** it goes into the chart as “Other” with the patient's words, and waits all the same. Then the page says beside the reason that it is there as “Other” | Words | 3 |
| E1 | A mount as an attachment of an e-mail | `EmailAttachSource` takes a document (`DocNum`) or a file. Of a mount the Windows app draws one picture itself and attaches it | `MountNum` beside `DocNum`: the server draws the mount, as it makes the picture of a document. Until then the panel E-mail offers no mounts | A member | 2 |
| E2 | The formatted part of a Direct message that was opened | `getEmailMessage` gives `BodyText` from the plain part alone, and `RawEmailIn` as it came, which is encrypted. Of a message with a formatted part alone nothing can be read | The opened message in `getEmailMessage` with `WithRaw`, or its formatted part as a member. Until then the panel shows the text, or says that there is none | A member | 2 |
| X1 | How many patients have a problem or an allergy, before two of them are merged, in `merge` | `listRecordUses` counts for medications, carriers, employers and referral sources. The Windows app reads all entries of a problem to count its patients | Two more kinds of `listRecordUses`, `Problem` and `Allergy`. Until then the page says the numbers of a problem after the merge, and none for an allergy | A value | 6 |
| S1 | The built-in layouts of sheets, in `forms-setup` and `sheet-editor`: to look at one and to copy it | `saveSheetDef` makes a copy from the fields that are sent. Nothing gives those of a built-in layout: `fillSheet` with `BuiltIn` answers a filled sheet, without the words in brackets | One read for the screen, by the kind of sheet: the built-in layouts of that kind, each in the form of `getSheetDefWhole`, and S2. No table has them, so no operation of a table can be widened | A read for a screen | 6 |
| S2 | What can be put on a sheet of each kind, in `sheet-editor`: fields, check boxes with their values, tables with their columns, words in brackets | They stand in the program only. A list in the page would be old with the next version | In the answer of S1 | In S1 | 7 |
| S4 | What uses a layout, before it is deleted, in `forms-setup` | The refusal of `deleteSheetDef` names it (`UsedBy`). The page reads most of it from the lists, but not the forms that patients fill on a shared device, nor payment plans | One more member of `getSheetDefWhole`, `UsedBy`, with the number of each | A member | 6 |
| Y2 | One's own user name and password for Oryx, in `me` | The password for Oryx is set in the Windows app | An operation that takes it as it is typed | A value | 6 |
| H1 | The summary of care as a document, in `ehr`, and for each marked patient in EHR Patient Export (`report`; `listPatientsForExport` finds them) | The job `HieExport` makes one for each patient, into a folder. A page can't ask for that of one patient | **With the server after 1.0.0:** the same document for one patient, as a file and as a page to read, with the kinds that the Windows app makes: of a visit, for a colleague, for the patient. And the webmail to the patient with it when a referral is a transition of care (`AutomaticSummaryOfCareWebmail`) | An operation | 7 |
| H2 | Reading a summary of care that came from elsewhere, in `ehr` | Such a file is stored with the patient. Taking its problems, medications and allergies out of it stands in the Windows app only | **With the server after 1.0.0:** the file answered with its entries beside those of the patient, for Reconcile | An operation | 7 |
| H3 | The measures of one patient, in `ehr`. **Only if wanted** | `listEhrMeasureEvents` has what was recorded. Which measures there are and whether each is met is worked out in the Windows app | The measures of a patient with what each lacks. Until then the page only says where each is entered | An operation | 7 |
| H4 | The codes for an intervention and for what was not performed, in `ehr` | `createIntervention` and `createEhrNotPerformed` want a code. Which ones fit which kind stands in the Windows app only | **With the server after 1.0.0:** the codes and reasons of a kind, as M1 asks for one of them. Until then the page shows and deletes | An operation | 7 |
| H5 | The vaccines' message for a registry, in `ehr`, and that of an appointment's observations (`appointment-observations`) | `listVaccinePats` and `listEhrAptObses` have all that is in them. The Windows app writes the messages and sends the first | **With the server after 1.0.0:** the message of the chosen vaccines, and that of an appointment (ADT A01 and A03), as files | An operation | 7 |

The rows with C and T come from the plans of [the Chart](pages/chart.md#what-is-missing) and of [the Treatment Plan](pages/treatment-plan.md#what-is-missing), and have the
numbers they have there; O1 comes from [the Overview](pages/overview.md#one-read-for-the-page), O2 from [the Ortho Chart](pages/ortho-chart.md#what-is-missing), K1 from [Commlog](pages/commlog.md#left-out), K2 from [Communication](pages/communication.md#left-out), E1 from [E-mail](pages/email-compose.md#left-out), F1 and F4 from [Patient's insurance](pages/patient-insurance.md#discount-plan), F5 from [Edit patient](pages/patient-edit.md), H1 to H5 from [EHR](pages/ehr.md#what-waits), X1 from [Merge](pages/merge.md#what-is-missing), X2 from [Database maintenance](pages/database-maintenance.md#what-is-missing), V1 and V2 from [Dictation](pages/dictation.md#what-waits), Y2 from [My settings](pages/me.md#what-is-missing).

### The list of scanners and printers (G10)

One preference, `NetworkScannersAndPrinters`. Its value is this JSON, or empty: none. An example with one of each, all invented:

```json
{
  "Scanners": [
    {
      "Id": "front",
      "Name": "Front desk",
      "Address": "https://scanner.example.com",
      "CertificateMark": "00:01:02:03:04:05:06:07:08:09:0A:0B:0C:0D:0E:0F:10:11:12:13:14:15:16:17:18:19:1A:1B:1C:1D:1E:1F",
      "FirstFor": ["FRONT-1"]
    }
  ],
  "Printers": [
    {
      "Id": "labels",
      "Name": "Labels, front desk",
      "Queue": "Labels"
    }
  ]
}
```

| Member | | What it may be |
|---|---|---|
| `Scanners`, `Printers` | needed | 0 to 50 entries each, in the order in which a person sees them |
| `Id` | needed | 1 to 40 of `a` to `z`, `0` to `9` and `-`; each once in its list. Setup makes it for a new entry, and it stays when the name changes: addresses and open pages have it |
| `Name` | needed | 1 to 100 letters, not only spaces; each once in its list, as `setPrinter` keeps a printer by its name |
| `Address` | needed for a scanner | `http://` or `https://`, in large or small letters; a host: a name of letters, digits, `-`, `_` and `.`, an IPv4 address, or an IPv6 address in brackets; a port from 1 to 65535 and a path where the scanner has its own, of `A` to `Z`, `a` to `z`, `0` to `9` and `/-._~%:!$&'()*+,;=`, without a part that is `.` or `..`; 255 letters at most. No `@`, no `?`, no `#`, so no name and password either |
| `CertificateMark` | needed for a scanner | With `https`: SHA-256 of the scanner's certificate, 32 pairs of `0` to `9` and `A` to `F` with `:` between them, as `POST /app/scanners/test` gives it. With `http`: `null` |
| `FirstFor` | may be left out | The names of the computers that offer this scanner first, as in `CompName` of `setPrinter`; 200 at most. Used once browsers have names |
| `Queue` | needed for a printer | Its name in the print system of the web server's computer: 1 to 127 of `a` to `z`, `A` to `Z`, `0` to `9`, `-`, `_` and `.`, not with `.` first. A tray that is used for one kind of paper is a printer of its own there |

- **Who:** Setup's page reads the list with `listPreferences` and `PrefName`, and saves it, both in the person's name; the whole list is given only with `Setup`. The web server reads it as itself, with
  its certificate alone and no person's token. Everybody else who is signed in gets names: `Id`, `Name`, `FirstFor`, and `IsEncrypted` for a scanner with an `https` address. Addresses, marks and
  queues are nobody else's business. The lists of `getReferenceData` don't have it. It holds no secret: a scanner that wants a name and password isn't supported.
- **What the API checks** when it is saved: the table above, and nothing beyond it. Anything else is 400, and `errors` names the entry and the member, such as `Scanners[1].Address`. It asks no scanner and no printer.
- **Saved as every preference:** `savePreferences` with the value that was shown, in `ValueOld`. When another computer has changed the list meanwhile it is 409 `changed_elsewhere`. The value is JSON on one
  line, 65,535 bytes at most, so that the audit trail shows the old and the new one. It comes with the version after 1.0.0, which has the feature `NetworkScannersAndPrinters` on `/preferences` in `getCapabilities`; an older server answers 422 `unknown_setting`, and has no such
  preference to read.
- **Which printer for what, at which computer,** isn't here: that is `setPrinter`, with `Name` as its `PrinterName`.
- **Members that somebody doesn't know** are left as they are when the list is saved, so that a later version can add one.
- **The web server** reads it in its own name, by its certificate, each time it is needed, and checks it once more. An entry that it can't use is left out, and the others count.

**Taken off the list on 2026-12-31** (their numbers aren't given again): that a list was exported is told with `logAuditLines`, which gets a kind for it (G5). Daycare (G8) is
left out of both programs (the owner, 2027-01-01; [decisions.md](decisions.md#23-the-rarely-used-areas)). Accounts at a dental laboratory (G9) are not built in the API: they come only with the sending of cases, in phase 7.

**In numbers:** 20 additions to what exists (G1 to G4, G6, G10, G13, G14, G16, G17, C1 with C2, C3, C7, T1 to T3, T5, K1, K2 and E1; G6 only if needed), 3 changes of a description (G7, G15 and C6), the messages of the Canadian
claims networks (G11), sending by HL7 (C4), sending predeterminations (T4), reading a spoken phrase (P1), one read for a screen (O1), and the recordings of dictations (V1). **Only G11, C4, T4, P1, O1 and V1 need new operations, all but O1 with rules of their own.** C1 brings rules into an operation that is there.

**Still to be checked, page by page.** Each page's design begins with a list of what it shows and saves beside the operations it uses. For the
windows whose operations couldn't be read from the source, that is the first real check:

<!-- generated:operations -->

|  | Number |
|---|---|
| Windows with a place whose operations could be read from the source | 612 |
| Windows with a place without one | 362 |
| Different operations reached from all windows | 1090 |
<!-- /generated -->

Seen from the other side: of the 464 tables in the source of the Windows app, 352 have operations named after them. The other 112 belong mostly to
services the Windows app no longer offers, to its own upkeep, or are written by operations with another name; the accounts at a laboratory are the ones found
among them that a page needs.

## New features, and which program lacks one

What is new in one program is built in the other too ([decisions.md](decisions.md#18-new-features-while-both-exist)). Two checks show what is
still missing:

- **The Windows app has it, the web app doesn't.** The source of the Windows app is read anew. A window or menu entry without a place stops the
  script until it has one, with its size and phase. So nothing new can be forgotten here.
- **Either has it, the other doesn't.** Each new feature gets a line in `docs/inventory/features.tsv`: what it is, since when, the link to its one
  description, its place, the window in the Windows app, and whether the web app has it. This catches what has no window of its own, and everything
  that is built in the web app first.

<!-- generated:features -->

New features written down: 41. In both programs: 2.

| Lacks it | Feature | Since | Place | Phase |
|---|---|---|---|---|
| Windows app | Undo in the perio chart | 2027-01-01 | Perio chart | 3 |
| Windows app | The day of the last look into the monitoring service | 2027-01-01 | Prescriptions | 3 |
| Windows app | The teeth through time, played | 2027-01-01 | Tooth chart | 3 |
| Windows app | Any entry of the Audit Trail opens with its whole text | 2027-01-01 | Audit trail | 6 |
| Windows app | Copy to Today says how many pieces it enters, of which day | 2027-01-01 | Ortho chart | 7 |
| Windows app | Copying and clearing schedules says first how many entries come and go | 2027-01-01 | Schedules | 6 |
| Windows app | The schedules of several months at once | 2027-01-01 | Schedules | 6 |
| Windows app | History of a verification beside the list | 2027-01-01 | Insurance verification | 5 |
| Windows app | What the server read from the payer stands in the verification list | 2027-01-01 | Insurance verification | 5 |
| Windows app | An import by itself only fills what is empty and adds allergies and problems; the rest waits for the staff | 2027-01-01 | Forms | 2 |
| Web app | An import by itself only fills what is empty and adds allergies and problems; the rest waits for the staff | 2027-01-01 | Forms | 2 |
| Windows app | Who has a discount plan leads to each patient's insurance | 2027-01-01 | Discount plans | 5 |
| Windows app | What each person may choose stands on one page | 2027-01-01 | My settings | 6 |
| Windows app | What a page has asked the server, by name and time, as a text for support | 2027-01-01 | About | 6 |
| Windows app | A rule of decision support can lose one condition without being deleted | 2027-01-01 | Setup of EHR | 7 |
| Windows app | The rules that hold for a patient now can be read at any time | 2027-01-01 | Clinical decision support | 7 |
| Windows app | Screenings of patients begin without the findings of the one before | 2027-01-01 | Public health screening | 7 |
| Windows app | The notes of an evaluation | 2027-01-01 | Dental school | 7 |
| Windows app | A condition of a list of one's own can be changed, and not only deleted and added again | 2027-01-01 | A report | 6 |
| Windows app | A report is found by words of its name or its group | 2027-01-01 | Reports | 6 |
| Windows app | Update Custom Tracking changes the marked claims alone | 2027-01-01 | A report | 6 |
| Windows app | What the chart refuses of a screening is named with its reason | 2027-01-01 | Public health screening | 7 |
| Windows app | Who of a family has something else is named before "Same for entire family" replaces it | 2027-01-01 | Patient information | 2 |
| Windows app | Drop and Delete say what somebody else has changed since one saw it | 2027-01-01 | Insurance plan | 5 |
| Windows app | What a colleague has changed in the same field is named, with theirs | 2027-01-01 | Insurance plan | 5 |
| Windows app | Before and afters that make themselves, shared with the patient by one press | 2027-01-01 | Imaging | 4 |
| Windows app | Who is calling shows on every page, also where no softphone is | 2027-01-01 | Phone | 7 |
| Windows app | A view of the book shows while it is edited how it will look | 2027-01-01 | Setup of appointments | 6 |
| Windows app | Below an auto note stands how it will read | 2027-01-01 | Auto notes and quick paste | 6 |
| Windows app | A mount's layout is drawn while it is edited, and saved as a whole | 2027-01-01 | Setup of imaging | 6 |
| Windows app | Each tool of Database Maintenance that can count says how much there is to do before it begins | 2027-01-01 | Database maintenance | 6 |
| Windows app | Who runs a job over the whole practice may leave the page; it is shown again with Stop | 2027-01-01 | Tools | 6 |
| Windows app | A merge names what does not match also for discount plans, billing types and allergies | 2027-01-01 | Merge | 6 |
| Windows app | Two people who change different fields of one setting both keep their changes | 2027-01-01 | Setup | 6 |
| Windows app | Files that came with an e-mail go to a patient's images in one step | 2027-01-01 | E-mail inbox | 6 |
| Windows app | The earlier versions of a commlog, as the server keeps them | 2027-01-01 | Commlog | 2 |
| Windows app | Photos that take themselves when they lie on the earlier picture | 2027-01-01 | Take pictures | 4 |
| Windows app | One button for scanning, one page or many | 2027-01-01 | Import, paste, scan | 4 |
| Windows app | What the family owes after a payment shows while it is split | 2027-01-01 | Payment | 2 |
| Windows app | The amounts of a claim are held against the EOB while they are entered | 2027-01-01 | Claim | 5 |
<!-- /generated -->

## Known differences

Where both programs show or do something else with the same data, although the web app has the function. Each is known, with what ends it.

| Place | The Windows app | The web app | Until |
|---|---|---|---|
| `images`, `viewer` | The letters of a text on an image that is flipped are mirrored | They stay readable, on the screen, on paper and in a file | It stays so |
| `viewer` | The first color under Draw for an image by itself is black | Light blue, as a black line can't be seen on most X-rays | It stays so |
| `viewer` | A text under Draw is opened with a double click | One click, or Enter: a double click would first be a click, and by the keyboard there is none | It stays so |
| `viewer` | After Filter nothing says that drawings are hidden | A line below the image, and a word with each print, export and copy | It stays so |
| `graphs` | The graph of accounts receivable by year adds up what was owed at the end of each of its months | It shows what was owed at the end of the year | The Windows app does the same |
| `treatment-plan` | `[PreAuth]` doesn't stand at a procedure whose saved plans the patient has all declined, also when the provider has decided nothing on it. The program finds that out itself, from the saved plans | The mark stays. `listWorkflowPredeterminations` says `DeclinedOption` only for a procedure that has a decision or is in a preauthorization, and the page has no rule of its own for it | The API says it: T3 of [the missing operations](#operations-that-are-missing) |
| `schedule`, `appointment` | A double click on a free time asks each time for which patient, with the selected one offered | The selected patient is taken at once. The name, with the year of birth, is the title of the panel and stands in the button that saves, "Book for Rosa Example"; **Another patient** beside it asks as the Windows app does, for the same time | It stays so: one window less, and nobody books without having read for whom |
| `schedule` | After an appointment was broken, a commlog opens with its text, to be changed or left out (`BrokenApptCommLog`) | A tick in the question writes it with the same text; it is changed afterwards in the patient's communication | It stays so: one window less |
| `schedule` | The window for the charge of a broken appointment has a clinic | The appointment's clinic. The other fields are there | The choice of a clinic is in the web app |
| `confirmations`, `worklist` | An open list is filled anew only with Refresh, and says that something changed | What colleagues change shows at once; the marks stay | It stays so |
| `confirmations` | The text of a message is the one of the setup | It can be changed in the panel, for this once | It stays so |
| `shell` | Show on the right side: a module beside the one that is open, in one window | Open in its own window, in the patient's header: the two windows stand beside each other, each with any page, and the second one can stay on its patient | It stays so: a browser has windows for it, also on a second screen |
| `auto-notes` | Quick Paste Notes open with a right click in a field, and have a button Date. In some fields `?nc.` with a full stop stays as it is, in others it is replaced. The day is that of the computer. An e-mail's addresses and subject have them too | They open from **Insert** at the field, as a right click is the browser's own, and have a search. Every field replaces it. The day is the practice's. An e-mail has them in its text only | It stays so |
| `schedule` | A double click on the $ of an appointment opens the Treatment Plan | A click opens the appointment beside the book, and the line of the payer's history there leads to it | It stays so |
| `appointment` | The release of a planned appointment is saved with the window's Save | A panel with a save of its own, as it is a record of its own | It stays so |
| `appointment` | Finish & Send (Revise, once it was sent) and Notes PDF, in a practice that works with eClinicalWorks | They aren't there yet | The server that has HL7 |
| `appointment` | Visit Summary beside the other buttons | In the Windows app. Record Visit is under **...** | It is here too |
| `appointment` | Add opens the list of procedure codes, where several are marked with Ctrl and Shift. For one that needs a tooth or an area its window opens | The field finds one code by its name or number, or takes several with commas: "EX001, EX002". They are planned in one save; the tooth is entered at the procedure in the list | The web app has the list of codes here too |
| `schedule` | A new appointment that is still on the pinboard when the program closes is deleted | It stays on the Unscheduled List without a date, as a browser can close without a word | It stays so |
| `perio` | Count Teeth counts a margin above the enamel among the red ones, although it isn't drawn red. A mark at the first place of an exam where nothing is typed yet goes to the second place | Counts what is red. The mark stays where the cursor is | The Windows app does the same |
| `perio` | An exam opens at the first tooth each time. Who left one halfway and types on replaces the numbers there. Add makes a new exam at each press | It goes on after its last number and says where; **Begin at tooth 1** is beside it. Add asks when an exam of today has numbers, and makes none beside an empty one | It stays so: a page is left more easily than a window, and no number is lost |
| `procedure` | With another code for a quadrant, sextant or arch the area goes back to the first one. Lock and Invalidate are done at once | The area stays. Both ask first, as neither can be taken back | The Windows app does the same |
| `ortho-chart` | Today's row is stored as soon as the chart is opened, and deleted on closing when nothing stands in it. On a tab where it has nothing it doesn't show once it is saved | It is stored with what is typed in it. Today's row shows on each tab, so that one visit stays one row | It stays so: a browser can close without a word |
| `medical` | A smoking status and a tobacco status chosen together are two assessments. Decision support for an allergy, and for whatever is changed, shows after it is saved | One assessment, with the tobacco status. The rules always show before, so that one can go back | The Windows app does the same |
| `prescriptions` | A prescription counts as printed as soon as it went to the printer. The layout and the rules about procedures are those of the clinic that is chosen in the program | It counts as printed when a person says that it came out of the printer. They are those of the prescription's clinic, and in the list those of the patient's | It stays so: a browser tells nobody whether paper came out, and the web app has no chosen clinic |
| `email-compose` | A message that is sent on takes its attachments along only where it has pictures in its text. Reply All names everybody as they stood in the message | The attachments go along, and each can be removed. Everybody stands there once | It stays so |
| `email-compose` | An answer to a formatted message is formatted and has its pictures. Addresses are offered of the patient, the mailbox and the referral sources chosen for it | It is plain text, each line of the received one with a `>`. The family's addresses are offered too | The editor for formatted text is in the web app; the family's addresses stay |
| `email` | Show in, for several messages: each of them gets every box of the list as it stands then, also those that nobody touched | Only the box that one ticks or unticks is saved, and each message keeps its others. Where they differ the box is half ticked and says for how many it shows | It stays so, unless the owner decides otherwise |
| `email` | Delete of a message that is filed under a patient hides it from Email Inbox and Appointment Edit, and shows it in the chart and the account again where it was hidden there | It is hidden from the same two, and what hid it elsewhere stays. The question says how many are deleted and how many only hidden | It stays so, unless the owner decides otherwise |
| `patient-forms` | Import: an answer that the patient left empty is ticked where the chart has a value, and takes it away | It isn't ticked, and the chart's value stays until somebody of the staff empties it | It stays |
| `patient-forms` | Import of insurance that is typed on a sheet or an eForm | In the Windows app; the form stays among those to import. What is picked on an eForm is added here, as an entry that waits | Until it is built |
| `form-fill` | The window closes after Print and Create PDF. Print/Email asks for the number of copies and to whom, in one window. A referral letter with a tooth chart or a table is kept as a PDF. A patient fills a form at a kiosk | The page stays open. Print and Email are two buttons, and the browser asks for the copies. Such letters can't be saved yet. A patient fills a form on a tablet or a computer that the staff hands over (**Hand to patient**) | The first two stay. The letters until they are built. Handing over stands beside the kiosk |
| `form-fill` | An eForm: what is asked by age ("<18") goes by today. Answers whose questions don't show any more are kept | The same, but once a form is signed its own day counts, so that it goes on showing what was signed. Such answers are named to the staff, who can clear them | It stays so. The Windows app is to get the form's own day too |
| `labels`, `letters` | Every built-in sheet that the API fills comes in the newest places, whatever version the API has | Only the three prescriptions do. With an older API labels, slips and letters keep their narrower fields, so more letters are small; nothing is missing | The practice has the next API |
| `labels`, `letters` | The name of a provider or a referral that has no room gives way as a patient's does: first without titles and middle names, then with an initial. A layout's own words are seen to hold a name by their mark (`[nameFL]`) | Only the patient's name does. Any other is refused on a label or a lab slip and asked about elsewhere. The layout's own words are seen to hold a name by the patient's last name or a ZIP in them | It stays so: a filled sheet doesn't say whose name it is |
| `time-clock` | A punch made while the server is away waits on that computer, and is sent later with the computer's time | It isn't taken. The page says so at once, reads what the server has as soon as it can, and never sends anything later by itself | It stays so: nothing is kept in the browser |
| `time-cards` | The end of a payroll file's name, 00 to ZZ, is the first that is free in the folder | It counts from 00 each time that the page is opened, as a browser doesn't say which files are there | It stays so |
| `unassigned-images` | The window has the images of its own computer, and Recent captures: copies of images that were filed, to get one back | The images of all computers whose helper is connected. No copies: the helper keeps an image only until it is filed | It stays so |
| `payment` | Taking a split off the payment asks first. One locks the provider while an unearned type is chosen, and the other way round | It goes at once, as nothing is stored before Save. Choosing the one takes the other off | It stays so |
| `payment` | Who pays a new payment is fixed once its window is open | It can be changed, and another payer takes the clinic along, as the preference `PaymentClinicSetting` has it, unless one was chosen | It stays so |
| `payment` | After a question another charge or refund can be run from a payment that has an approved card. It is saved as a payment of its own | **Charge card...** isn't there on a payment with a card. Another charge begins with a new payment | It stays so: nobody is charged twice by one payment |
| `payment` | **Total** of the outstanding charges is the sum of the selected rows, or of all when none is selected | It is always the sum of all that show. While some are marked, the line **Marked** above it has their sum | It stays so |
| `eras` | Delete in Edit Claim Procedure, opened from a payment that is being entered, takes a row that is on the claim off it at once | It is off there, and says that the row is deleted on the claim. What the payment itself makes can be deleted | It stays so: nothing of a payment is stored before the whole claim is received |
| `labs` | Delete in the window of one result closes it, and the result stays. Decision support for results shows after they are saved | The result is deleted when its order is saved. The rules show before, so that one can go back | The Windows app does the same |
| `ehr` | Edit Events opens with the events of all patients. **Send** in Reminders records a reminder as sent, and sends nothing | It opens with those of the patient, and shows all when asked. The button says **Record as sent** | It stays so |
| `insurance-plan` | Import from Trojan fills the plan from a file that the Trojan program left on this computer. Where the plan has a note already, a window lets one choose or combine the two | Not there | It stays so, as a browser reads no file that nobody gives it. The note of a plan is typed |
| `ehr` | With "Automatically send Summary of Care webmails" on, referring a patient to somebody else as a transition of care sends the document to the patient's portal by itself (`FrmReferralsPatient:246`) | A referral is saved and nothing is sent | The server makes the document (H1) |
| `dental-school` | The next ProvNum is proposed as the user name of a new student, and a first password is made | Nothing is proposed: staff sign in with their Windows account | It stays so |
| `program-links` | A link starts its program on the computer, writes a file for it, or runs a plug-in of it (a dll) | Links that open a web address, or whose calls the server makes, work. The others say "Opens only from the Windows app"; their settings can be changed in both | It stays so: a web page starts no program, and the helper opens none (owner, 2027-01-01) |
| `program-links` | The client secret of the Gmail link is entered in its window | It says that it is entered in the Windows app for now | The page may send it |
| `setup-imaging` | The names of a device's drivers are offered from the computer that one sits at | They are typed | It stays so: a browser doesn't know them |
| `statement` | Limited with rows of one other member of the family makes the statement of the patient who is open | It makes that of the member whose rows they are | It stays |
| `payment-plan` | Create Schedule shows the charges before the plan is saved | They show after Save: only the API works them out, and it does so for a saved plan. The page says so | It stays, unless the API gets a preview |
| `income-transfer` | Transfer moves the money at once | A question shows first from where and to where how much goes | It stays so: what moves money shows it before |
| `income-transfer` | Opening the window puts insurance payments by total onto their procedures | Transfer does, after a question | It stays so: opening a page changes nothing |
| `claim` | The amounts of a payment are typed into the list of the procedures | Enter Payment and Correct Payment open the list for typing, and one Save keeps all of it | It stays so |
| `claim` | Date on Seat and Send on Prep Date save first what was changed in the window | What is typed in Edit Claim is saved there, and these are on the page of the claim | It stays so |
| `claim` | For an ortho payment that goes to the claim with the banding that claim opens over this one, and afterwards the other procedures of this claim can be paid | The page goes to that claim; the other procedures are paid when one comes back | It stays so |
| `claim-attachments` | A file from the computer or the clipboard is filed among the patient's images too. Word and text files can be attached | It goes on the claim only. Pictures and PDFs, which the API can print with the claim | It stays so, unless the first is wanted |
| `claim-attachments` | In the account, the entries of a claim's row send a picture to DentalXChange at once, by itself, and cut it out of the screen | They put it on the claim, with which it goes along. Windows cuts it out (Windows+Shift+S), then it is pasted | It stays so as long as the sign-in to DentalXChange is the program's alone; a page can't cut out of the screen |
| `ortho-case` | A case is closed only with a completed debond, and its plan is made from its window | The same; a plan is made on its own page and then chosen in the case | It stays so |
| `cards` | A card number can be typed, of which the last four digits are saved | Only four digits can be typed | It stays so: no card number in the page |
| `cards` | Next Charge Date counts from the start date, also when that is over | It counts from today then | It stays so |
| `insurance-payments` | Before a payer's card is charged, the amount, the date and the permission for that day are checked. Save checks the type and the deposit, and may refuse another amount or clinic | All that Save needs is checked before the charge. Another amount or clinic of a stored payment is saved first | It stays so |
| `deposits` | Check QBO calls a deposit found there without a time "made before this one was sent: another deposit" | It says that the time isn't known, and it can be chosen | It stays so |
| `repeat-charge` | Manual adds the procedure, and Delete deletes the charge, at once | Both ask first | It stays so |
| `card-entry` | After the approval the payment window is saved | The server writes the payment with the approval | It stays so |
| `kiosk` | The computer itself becomes a kiosk, for one patient after the other | The page shows the kiosks, and loads and clears them. A browser is never one: patients have an app of their own for it | It stays so |
| `kiosk` | Delete stands at a kiosk only where the window was opened from Setup. The row that is marked shows the patient and the forms | Delete is there for everybody, under "…", after a question. The patient and the forms stand in each row | It stays so |
| `images`, `viewer` | The first brightness and contrast of a DICOM X-ray are always the two ends found in its own grays, however close they lie | Where they would be closer than 20 of 255, as with a small image, all grays show | It stays so: with ends that close little more than black and white is left of an X-ray, and one wouldn't see that grays are missing |
| `images`, `viewer` | Of a negative (`MONOCHROME1`) the first `WindowingMin` can be the lighter end, above `WindowingMax` | `WindowingMin` is always the darker end, the lower number | It stays so: both programs read `WindowingMin` as the darker end when they show the image |
| `capture` | Retake, Skip, Next slot and Previous slot are buttons with keys (Retake F9), also keys for a pedal. Retake takes the image saved last when no slot is chosen | One clicks the slot that is to come next. Retake is for the image that shows large. No key orders an exposure | It stays so: a retake is a second exposure |
| `capture` | The image that a retake replaces gets the description "Retake: Slot 3" among the unmounted ones | It goes there as well, with the description that it had | The page can write it once retakes are tried with a real sensor |
| `capture` | Camera, photos, and an image file straight into a slot | In the Windows app. In Imaging, Import, Paste and files dropped on an open mount fill its empty slots | Until they are built |
| `capture` | Recover recent captures | Not there: the helper keeps an image only until it is filed | It stays so |

## How this was made, and how far to trust it

| | How | Trust |
|---|---|---|
| The list of windows | A script reads the source of the Windows app: every class that is a window | Complete, for the version below |
| The list of entries | The same script reads the menus, toolbars and right-click menus from the code | Complete for what stands in the code. Entries that a practice adds itself (program links, its own buttons) can't be in it; their place is the same toolbar |
| Entries found by hand | Read in the source where the script can't see them: tabs, lists, fields, buttons made in code. Where each stands is in the column `FoundByHand` of `judged-entries.tsv` | Only from modules whose page has been designed; more will come |
| Operations of a window | The script follows the calls from a window to the program's API classes, four steps deep | A hint. Some are missing, some belong to a branch that is seldom used |
| What a window does, its new place, its form | Judged by reading: names, labels and summaries for all, the code for about a third | Good enough to plan with. Each is checked when its page is designed |
| Sizes | Judged | Rough. Sums are better than single ones |
| "Not in use" | No other code opens the window | Checked by a search through the source |

Made from [OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) at `08423b383` and
[OpenPMS-Dental-API](https://github.com/Marysville-Dental-Center/OpenPMS-Dental-API) at `4adcfc519`.

**To bring it up to date** when the Windows app has changed:

```bash
python3 tools/inventory.py --program ../OpenPMS-Dental --spec ../OpenPMS-Dental-API
python3 tools/parity.py --spec ../OpenPMS-Dental-API
```

The second script names every window and entry that has no place yet, and every judged entry that the source no longer has. Places are given in `docs/inventory/judged-windows.tsv` and
`judged-entries.tsv`, new places in `judged-pages.tsv`, new features in `features.tsv`.

## Related

[design.md](design.md) · [helper.md](helper.md) · [ui.md](ui.md) · [plan.md](plan.md) · [decisions.md](decisions.md) · [obstacles.md](obstacles.md)
