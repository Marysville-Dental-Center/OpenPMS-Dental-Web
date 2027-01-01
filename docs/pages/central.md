# Central Manager (`central`)

**Address** `/central` · **size** L · **phase** 7, step 10 · [parity.md](../parity.md#operations-that-are-missing), G12 · the program `CentralManager` of the Windows app, read at
[OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `87620d5e0d`, version 1.0.4.

**Status.** 2027-01-01. A proposal: nothing is built, and the [questions](#questions) are open.

For who works in several practices, each with a database and an API of its own: see them all, find a patient in any of them, and have their figures side by side. In the Windows app it is a program with a
database of its own, which opens each practice's database itself.

## What one does with each window

| Window | What one does | Here |
|---|---|---|
| The main window (`FormCentralManager`) | The practices with number, status, name and note; by group, by a text, by a provider or a clinic. **Refresh Statuses**. A double click opens the practice, or the patient found there | The page |
| Patients, in the main window, and `FormCentralPatientSearch` | Searches the chosen practices, or all, by the fields of Select Patient. One list, by last name | The page |
| `FormCentralProdInc` | Production and Income of the chosen practices: daily, monthly, annual, by provider; write-offs by the day of payment or of the procedure; with unearned income; clinics apart where the practice's entry says so | A view of the page |
| `FormCentralConnections`, `FormCentralConnectionEdit` | The list of practices: add, edit, delete, order. Server, database, user and password of each | **Out of date:** a practice is the address of its API. Order, name and note stay |
| `FormCentralConnectionGroups`, `FormCentralConnectionGroupEdit` | Groups of practices, and the one that is shown first | With the list of practices |
| `FormCentralSecurity`, `FormCentralUserEdit`, `FormCentralUserGroupEdit`, `FormCentralGroupPermEdit` | Users, groups, permissions and the lock date for all, and **Sync**, which writes them into the chosen practices | [Question 4](#4-users-and-groups-for-all-practices) |
| `FormCentralReportSetup` | Which groups may run which reports | The same question; each practice has it in [Security](security.md) |
| `FormCentralPatientTransfer` | Sends chosen patients to other practices as a form | Not as it is: [what stays out](#what-stays-out-of-the-first-version) |
| `FormCentralLogOn`, `FormCentralUserSettings` | Name and password of the Central Manager, and being signed in by itself | **Out of date:** the same sign-in as everywhere |

Setup > Display Fields chooses the columns of the patients. A practice with another version isn't opened there; here it doesn't matter, as each has its own web app.

## What the API of one practice serves

Each API knows only its own practice, and checks the permissions that the person has **there**.

| For | There is | Missing |
|---|---|---|
| Status | `getHealth`, `getProgramStatus` (version, an update under way or failed), `getCapabilities` | Nothing |
| By provider or clinic | `listProviders`, `listClinics` | Nothing |
| Find a patient | `searchPatients`, with what a person may see and open there; `getDisplayFieldsOfCategory` for the columns | Nothing |
| Production and Income | `runReport` with `ProductionIncome` and its four `View`s, `WriteOffsBy`, `IncludeUnearned`, `ByClinic`; `getReportRun`, `listReportRunRows`, `cancelReportRun` | The sum over several practices, which no API can know |
| Signing in | `getAuthDirectory`, `findAuthDirectoryUsers`, `createAuthSession`, `getAuthMe`, `signOutAuthSession`. The web server is registered in each practice with `createAuthClient` | Nothing |
| The lock date | `savePreferences` in each practice, unless a Central Manager keeps it | Nothing |
| Users, groups, permissions | In each practice its own: `saveUserod`, `createUserGroup`, `setUserGroupPermissions`, `setItemPermissions`. What a Central Manager put there can't be changed through the API | One operation that takes them for the whole practice at once. It is [planned](https://github.com/Marysville-Dental-Center/OpenPMS-Dental/blob/main/docs/specs/api-security-operations.md#the-central-manager), not in the specification |
| The list of practices and its groups | Nothing | [Question 1](#1-where-the-list-of-practices-is-kept) |
| A patient to another practice | Nothing | A design of its own, from one API to the other |

**So the first version needs no new operation.** The new work is the web server's: it knows one API today and would know several.

## The page

```
┌ Central Manager            Group [All ▾]  Find a practice [        ]  Refresh Statuses ┐
│ ☑ North Office    Ready          Main street                                  Open ↗   │
│ ☑ South Office    Ready          Two clinics                                  Open ↗   │
│ ☑ East Office     No answer since 10:42 AM                                 Try again   │
│ ☐ West Office     You have no user there                                      Open ↗   │
├ Patients │ Production and Income ──────────────────────────────────────────────────────┤
│ Last Name [Sample ]  First Name [      ]  Phone [      ]  Birthdate [      ]  More ▸   │
│ Practice        PatNum   Last Name   First Name   Age   Phone                          │
│ North Office       912   Sample      Anna          41   555-0134                       │
│ South Office        77   Sample      Ben           12   555-0151                       │
│ Not searched: East Office, which doesn't answer. Try again                             │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Practices.** The page looks at each when it opens and with Refresh Statuses. **Open** leads to that practice's own web app, in a tab of its own.
- **Patients.** Begins with Search or Enter, in the practices that are ticked, or in all that can be asked when none is. Each list arrives by itself. 40 rows of each practice, and the page says where there are
  more. A double click opens the patient there. Names go in the body of a request, never in an address.
- **Production and Income.** The choices of [the report](report.md), the same for all. A table with a row for each practice; a click opens the practice's own rows. Whose figures they are stands beside them:
  without `ReportProdIncAllProviders` a person gets only their own in that practice.
- **It only reads.** For other practices the web server passes on a short list of its own, the reads in the table above, and no save.

**When a practice doesn't answer**

| | |
|---|---|
| One is away or slow | The others don't wait for it. It has its line with the time and **Try again** |
| A search or a report without it | Says at the result who is missing, on paper and in files too. A sum is never called "all" |
| An update is under way or failed; the person has no user there or is locked out; an older version lacks an operation | The line says which, and nothing is asked there that can't be answered |
| The session there ended | One click opens it again, as long as the own one runs |

### What stays out of the first version

| What | Why |
|---|---|
| Every save in another practice, also users, groups and the lock date | [Question 4](#4-users-and-groups-for-all-practices). One does it in that practice, one click away |
| Sending a patient to another practice | The owner wants it new (2026-12-22): from one practice's API to the other's. It needs operations of its own |
| Editing the list of practices on the page | [Question 1](#1-where-the-list-of-practices-is-kept) |
| Live changes, columns of one's own | Refresh and the usual columns are enough to begin with |

## Questions

### 1. Where the list of practices is kept

| | For | Against |
|---|---|---|
| **In the settings of the web server** | It needs address, certificate and key of each API to start anyway; nobody can point it elsewhere from a page; no practice stands above the others | Whoever looks after the server adds a practice |
| In one practice's database, as a preference | Changed on a page | That practice becomes the head; half of it would still be in the settings |
| In a database of its own | As the Windows app | Against the rule that the web app has none |

**Recommended: the settings of the web server**, with name, note, order, groups and the address of the practice's web app. It is the same program, at one of the practices, with more than one API in its list; each
practice keeps its own web server. With a single API there is no Central Manager in the menu. *For the server's builder:* may one web server hold a client certificate for several APIs, each registered by that
practice's administrator, who can also take it back (`revokeAuthClient`)?

### 2. How a person signs in to several

**Recommended: once, with the Windows account.** When the page opens, and not before, the web server finds the person's user in each practice and opens a session there, so each practice's security log has its line.
Signing out ends them all.

It does so only where the practice uses **the same directory** (`DomainObjectGuid` of `getAuthDirectory`), since an account's name alone says nothing in another domain. A practice with a directory of its own
is only a link: there the person signs in themselves. No password is kept to sign in with later. *For the server's builder:* does anything speak against one web server with sessions in several practices?

### 3. Who may see several at once

**Recommended: no permission of its own.** A person sees in each practice what their user may see there, and nothing in one where they have none. Who shouldn't see a practice gets no user in it. The Windows
app asks the permissions of the Central Manager's own database instead. *For the owner:* is that enough, or should searching over several practices need a permission? And should the line of a practice show
where the person has no user, as proposed, or be left out?

**The sum over several practices.** The web app works out no sums. *For the owner and the server's builder:* may the web server add the finished totals of the practices, in cents and by no rule of its own? Recommended:
yes, in one line that says which practices are in it. Otherwise the table has no last line.

### 4. Users and groups for all practices

**Should they really be copied from one place to all?** Recommended: **not in the first version, and only when a group of practices asks for it.** Each practice has its users, groups and permissions in its own
[Security](security.md). With the Windows account there is no password to keep the same any more, which was much of the use. What is left is one set of permissions for all, and the lock date.

If it is wanted:

| | Recommended |
|---|---|
| What is copied | Groups with their permissions, and who is in them by Windows account. Not clinics, providers, badges or alerts: those are the practice's |
| How | The planned operation, one for each practice, refused as a whole before the first write: a name that is taken, no administrator left. It was planned with passwords; it would need the Windows account in their place |
| Where the original is | One practice that is named for it, as there is no database in the middle |
| A stop between two practices | Those before have it, those after don't. Nothing is taken back. The page shows each practice as done or not done; the same again for the rest does no harm |
| A stop within one practice | Rights are added first and taken away last, so nobody has too few; the same again finishes it |

*For the owner:* does any practice use the Central Manager's users today? They can be changed neither in the practice nor through the API, so whoever gives up the old program needs a way to hand them over to
the practice. That would be a small addition to the API, and is worth having before the rest.

## Related

[security.md](security.md) · [report.md](report.md) · [../design.md](../design.md#3-sign-in-and-sessions) · [../web-server.md](../web-server.md#starting-it) · [../plan.md](../plan.md)
