# Central Manager (`central`)

**Address** `/central` · **size** L · **phase** 7, step 10 · [parity.md](../parity.md#operations-that-are-missing), G12 · the program `CentralManager` of the Windows app, read at
[OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `87620d5e0d`, version 1.0.4.

**Status.** 2027-01-01. A proposal: nothing is built, and the [questions](#questions) are open. **Decided** by the owner: the old Central Manager leaves the Windows app. A new one is built, with the
transfer of patients between offices, in both programs, and it can do the same in each.

For who works in several offices, each with a database and an API of its own: see them all, find a patient in any of them, have their figures side by side, and send a patient from one to another.

## Where the work is done

Two programs that are to do the same can't each have rules of their own. So neither the web server nor the Windows app knows other offices. **Each asks the API of its own office, as for everything
else, and that API asks the other offices' APIs.**

```
Windows app ──┐                         ┌── API of South Office ── its database
              ├── API of North Office ──┤
web server  ──┘    (one's own office)   └── API of East Office  ── its database
```

| What | Where | How |
|---|---|---|
| The list of offices | In each office that is to see others | One more preference |
| Who may see several | In each office, for its own patients and figures | One more permission, asked in both offices |
| Sums over offices | The API of one's own office | It adds the finished totals of the others |
| The transfer | The APIs of the two offices | One sends, the other keeps it until its staff take it over |

Compared with the other ways:

| | For | Against |
|---|---|---|
| **Each office's own API (recommended)** | Nothing more to run, back up or update. No office stands above the others. A program has one address and one sign-in, as today. Each office decides who may ask it | An office that several are to see is entered in each of them |
| The API of one office that is named for it | One list | That office's server being away stops it for all, and both programs need a second address |
| A server of its own | One list, apart from every office | One more program with a database, sign-in, backups and updates, for a list of a few lines |

## What it needs

**Five operations, and additions to what there is.** None of this is in the specification. The names of the operations are for their design; here they have letters.

| | New operation | At which office | What it does |
|---|---|---|---|
| **A** | The offices, read | One's own | Each office of the list with its state for this person: ready, no answer since when, an update under way, no user there, not allowed there, a version that lacks something |
| **B** | Send a patient, action | One's own | Takes the patient, the office and what is to go. The server keeps it and sends it, again if need be |
| **C** | Take in a patient, action | The other | Only for the server of an office that is registered there. Writes nothing into a chart: the patient waits there for the staff |
| **D** | The transfers, read | One's own | Sent and received ones with their state; with the number of one, all that came with it, and the patients of this office who may be the same person. What became of a sent one, the server asks the other office's |
| **E** | Settle a transfer, action | The one it came to; for taking back, the one that sends | Takes it over, as a new patient or into the chart of one who is there, with what was ticked, in one save; or turns it away with a reason. The sender can take back what hasn't arrived |

| Added to what there is | For |
|---|---|
| A parameter `Office` of `searchPatients`, `listProviders` and `listClinics` | The same read in an office of the list. One request for each office, so a slow one holds up nobody |
| A member `Offices` of `runReport`, for the `ProductionIncome` report only | One run over several offices: the tables of each, and their sum. `getReportRun`, `listReportRunRows` and `cancelReportRun` stay as they are |
| A preference, the list of offices, saved with `savePreferences` | Name, note, order, groups, the address of the API with the mark of its certificate, the address of the web app. No password and no key. `SecurityAdmin` |
| A permission, "Central Manager" | See [who may see what](#who-may-see-what). It is given like every other, with `setUserGroupPermissions` |

**What is there already.** An office lets another one's server in as it does any program: registered with its certificate (`createAuthClient`, with `AuthenticatesUsers`) and ended with
`revokeAuthClient`. Between the servers a person's session is opened with `createAuthSession` and ended with `signOutAuthSession`. The state comes from `getProgramStatus` and `getCapabilities`.

**Why not fewer.** B and C are one act in two offices, and only the server of the other office can say that it has the patient. A program that wrote into the other office with `createPatient` and the
other saves would need none of B to E. But then somebody far away decides who is the same person, a stop in the middle leaves half a chart, and each program would have the steps again.

## Who may see what

- **Each office answers for itself.** It asks its own permissions of the person's user there, just as if they sat there. So a person sees in each office what they may see in it, and nothing where they
  have no user.
- **The permission "Central Manager" is asked twice:** by one's own office before it opens the page, and by the other before it answers another office's server. An office so decides whose questions
  from outside it takes, without hiding the user.
- **Who the person is** goes by the Windows account, and only between offices with the same directory (`DomainObjectGuid` of `getAuthDirectory`), as an account's name alone says nothing in another
  domain. An office with a directory of its own has its line and **Open**, and can be sent patients; it can't be searched.
- **The session there** is opened when the Central Manager is opened, and not before. It ends with one's own. Each office's Audit Trail has the sign-in with the name of the office it came from.

## The transfer of a patient

In the old program it arrives as a web form with the patient's details and insurance, which the other office retrieves and imports. In the new one:

| Step | Where | What happens |
|---|---|---|
| 1. **Send to Another Office** | The office that has the chart; in the patient's menu, and for several ticked ones in the Central Manager | One picks the office, its clinic, a note, and what goes. Each patient is a transfer of their own |
| 2. On its way | Between the two servers | **Waiting to be sent**, with the reason if the other doesn't answer. It goes again by itself, always as the same transfer, so it arrives once. Until it has arrived it can be taken back |
| 3. **Arrived** | The other office, under Received | Staff see who came from where, with the note. No chart has changed |
| 4. Taken over | The same | Beside what came stand the patients with the same name and birth date. One picks one of them or a new patient, and sees line by line what differs, as in the import of a form. One save |
| 5. Seen by the sender | The office that sent | **Taken over** with the day, or **Turned away** with the reason |

**What goes**

| | At first ticked |
|---|---|
| Name, birth date, sex, address, phones, e-mail, language, how to contact and confirm, emergency contact | Always goes |
| Insurance: carrier, employer, plan, group, subscriber and relationship, first and second | Yes |
| Allergies, problems and medications | Yes |
| X-rays, pictures and documents, chosen one by one or by category | No |
| The chart as a PDF: treatment done and planned, and the perio exams | No |
| Social Security number, only for who may see it | No |

Account, claims, payments and appointments stay. The chart stays too: whether the patient becomes inactive there is for that office to say. A family is sent as its members, and the other office joins
them.

**Permissions.** Sending asks for "Central Manager" and for what the person needs to see each part; the sender needs no user in the other office. Taking over asks for what the same entries need by
hand, such as `PatientEdit` and `ImageCreate`. Both offices enter it in their Audit Trail, with the other office's name.

**A stop.** Files go one by one after the details, and the transfer has arrived when the last one is there. What didn't arrive whole is never shown as arrived.

## Both programs

| | Web app | Windows app |
|---|---|---|
| Where | `/central`, in the menu | A window with the same parts, in the Tools menu. Not a program of its own any more |
| When | With the permission, and when the office has a list | The same |
| **Open** an office, or a patient found there | The web app of that office, in a tab of its own | The program once more, for that office, with the Windows account. It has to take an office's address when it is started |
| The list of offices | A part of the page | The same part of the window |
| What came | Received, and a count on the page's entry | The same |

Words, order and states are the same, as they come from the same answers. Each function gets one line in `docs/inventory/features.tsv` when it is built, done when both programs have it.

## The page

```
┌ Central Manager            Group [All ▾]  Find an office [         ]  Refresh Statuses ┐
│ ☑ North Office    This office    Main street                                           │
│ ☑ South Office    Ready          Two clinics                                  Open ↗   │
│ ☑ East Office     No answer since 10:42 AM                                 Try again   │
│ ☐ West Office     You have no user there                                      Open ↗   │
├ Patients │ Production and Income │ Transfers (2) ──────────────────────────────────────┤
│ Last Name [Sample ]  First Name [      ]  Phone [      ]  Birthdate [      ]  More ▸   │
│ Office          PatNum   Last Name   First Name   Age   Phone                          │
│ North Office       912   Sample      Anna          41   555-0134      Send…            │
│ South Office        77   Sample      Ben           12   555-0151                       │
│ Not searched: East Office, which doesn't answer. Try again                             │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Offices.** Asked when the page opens and with Refresh Statuses. Edit, for who may, is beside the list: add, change, delete, order, groups, and **Test** before it is saved.
- **Patients.** Begins with Search or Enter, in the offices that are ticked, or in all that can be asked when none is. Each list arrives by itself. 40 rows of each office, and the page says where
  there are more. Names go in the body of a request, never in an address. **Send** is there for the patients of one's own office; for another's, one opens that office.
- **Production and Income.** The choices of [the report](report.md), the same for all. A row for each office and the sum; a click opens the office's own rows. Whose figures they are stands beside
  them: without `ReportProdIncAllProviders` a person gets only their own in that office.
- **Transfers.** Sent and Received, with those that wait first.

**When an office doesn't answer**

| | |
|---|---|
| One is away or slow | The others don't wait for it. It has its line with the time and **Try again** |
| A search or a report without it | Says at the result who is missing, on paper and in files too. A sum names its offices and is never called "all" |
| An update is under way; no user or no permission there; an older version lacks an operation | The line says which, and nothing is asked there that can't be answered |
| One's own office is away | Nothing works, as everywhere in the program |

## What one does with each window of the old one

| Window | What one does | In the new one |
|---|---|---|
| The main window (`FormCentralManager`) | The offices with number, status, name and note; by group, by a text, by a provider or a clinic. **Refresh Statuses**. A double click opens the office, or the patient found there | The page |
| Patients, in the main window, and `FormCentralPatientSearch` | Searches the chosen offices, or all, by the fields of Select Patient. One list, by last name. Setup > Display Fields chooses the columns | Patients, with the usual columns |
| `FormCentralProdInc` | Production and Income of the chosen offices: daily, monthly, annual, by provider; write-offs by the day of payment or of the procedure; with unearned income; clinics apart where the office's entry says so | Production and Income |
| `FormCentralConnections`, `FormCentralConnectionEdit` | The list of offices: add, edit, delete, order. Server, database, user and password of each | The list. An office is the address of its API |
| `FormCentralConnectionGroups`, `FormCentralConnectionGroupEdit` | Groups of offices, and the one that is shown first | With the list |
| `FormCentralPatientTransfer` | Sends chosen patients to chosen offices | [The transfer](#the-transfer-of-a-patient), from the office that has the chart |
| `FormCentralSecurity`, `FormCentralUserEdit`, `FormCentralUserGroupEdit`, `FormCentralGroupPermEdit` | Users, groups, permissions and the lock date for all, and **Sync**, which writes them into the chosen offices | [Question 2](#2-users-and-groups-for-all-offices) |
| `FormCentralReportSetup` | Which groups may run which reports | The same question; each office has it in [Security](security.md) |
| `FormCentralLogOn`, `FormCentralUserSettings` | Name and password of the Central Manager, and being signed in by itself | **Out of date:** one is signed in already |

## In which order

| | New | What one has then |
|---|---|---|
| 1 | A, `Office`, the preference, the permission | The offices, their state, and finding a patient |
| 2 | `Offices` of `runReport` | Production and Income with the sum |
| 3 | B, C, D, E | The transfer |

## Questions

### 1. Who may send and take over

*For the owner.* Recommended: one permission for all of the Central Manager, as above. Or should sending a patient have a permission of its own, apart from searching and figures?

### 2. Users and groups for all offices

*For the owner.* The old program can keep users, groups, permissions and the lock date for all offices. Recommended: **the new one doesn't.** Each office has its own in [Security](security.md), and
with the Windows account there is no password to keep the same. So the operation that is
[planned](https://github.com/Marysville-Dental-Center/OpenPMS-Dental/blob/main/docs/specs/api-security-operations.md#the-central-manager) for it isn't needed.

**It needs one step when the old program goes.** What it wrote into an office can be changed only in its own tool: its users and groups (`409` `central_user` and `central_group`) and a lock date that
it keeps. The update that leaves the program out makes them the office's own, with their permissions as they are. That is a step of the update and no operation.

### 3. What goes with a patient

*For the owner.* Is the list above right? Left open on purpose: treatment done elsewhere could also arrive as entries of the tooth chart ("existing, other provider") in place of a PDF. Recommended:
first the PDF, as entries need the same procedure codes in both offices.

### 4. How long a transfer is kept

*For the owner.* Recommended: what came is deleted when it is settled, and the line with patient, day, office and person stays. One that nobody settles stays until somebody does.

### 5. From server to server

*For the API's builder.* May the API's server use its own certificate as a client of another office's API? And which address may be entered: recommended only `https`, with the mark of the certificate
that the other office's administrator gives, and nothing is asked before it fits.

## Related

[security.md](security.md) · [report.md](report.md) · [../design.md](../design.md#3-sign-in-and-sessions) · [../plan.md](../plan.md)
