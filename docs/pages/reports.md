# Reports (`reports`)

**Address** `/reports?from=…&to=…&view=favorites` · **size** L · **phase** 5 · [parity.md](../parity.md#reports)

Two windows of the Windows app: Reports > Standard (`FormReportsMore`) and Standard Reports Favorites (`FormReportsFiltered`). Read at
[OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/reports`). What a click opens: [report.md](report.md).

## What the windows show and check

| | Rule | Read in |
|---|---|---|
| Groups | Production and Income, Daily, Monthly, Lists, Public Health, Arizona Primary Care; each in the practice's order, without hidden reports. A group without any isn't shown | `FormReportsMore.FillLists` |
| Arizona Primary Care | Only when the patient fields `SPID#`, `Eligibility Status`, `Household Gross Income` and `Household % of Poverty` are there, each exactly once | `UsingArizonaPrimaryCare` |
| The program's own | Supply Usage and Patients Sharing an E-mail Address stand among the Lists, by the alphabet | `ForkStandardReports.MergeOrder` |
| Web Sched Appointments | Its row stays in the database and is never shown | `DisplayReports.IsRemoved` |
| Permission | `Reports` for this report or for all: otherwise "[Locked]" behind the name | `FillLists`, `OpenReportHelper` |
| A second permission | `UserQuery` for the raw lists and Patient Notes; `PatientDOBView` for the two files for Arizona | `OpenReportHelper` |
| Period | "Every report opens with this period", at first Today. Ten periods, the two days, and arrows that go on by the range's own length. A report without a range of days leaves it aside; Today, Yesterday, This Month, Last Month and This Year keep their own | `ControlReportPeriod`, `ReportPeriods` |
| Favorites | What Setup marks for the whole practice, by name, without what the person may not open | `FormReportsFiltered` |
| Accounting | Balance Sheet, General Ledger, Profit and Loss: in the old window Accounting; here in a group of their own, for who has the permission Accounting | `FormAccounting` |
| Patient List | In the old window EHR; here beside the export, with the permission Chart Module | `FormEHR` |
| EHR Pat Export | Only with `ShowFeatureEhr` | `FormReportsMore_Load` |

Nothing is saved here. The line in the audit trail is written when a report runs.

## Operations

`getReferenceData` with `DisplayReports`, `PatFieldDefs` and `Prefs`; `getAuthMe` for the locks.

## The page

- **All reports at once**, in the four columns of the old window. A click opens one. Where somebody lacks a permission, a lock says so, and a click on it names the permission.
- **Find a report**: each word must stand in the name or the group. Enter opens the first that one may open.
- **The period stays in the address**, so Back from a report comes back to it. Today is no period in the address. A day that isn't one, or an end before the beginning, is said at the field and
  changes nothing.
- A week begins on Sunday, as in the calendar.
- **Favorites** is a view of the same page, with the group beside each name.

## Where each old function went

| Old | Now |
|---|---|
| A click in one of the lists | The same |
| Setup | "…" > Setup |
| Laser Labels | A button at the top right. Graphic Reports stands beside it, from the menu Reports |
| The note at the foot | The card "Printed in other places" |
| Measure Calc, Measure Detail | In the Windows app, in a patient's EHR window; the card "Printed in other places" says so |
| User Query | Ends, as in the Windows app |
| PW Reports, Business Analytics | Not here yet: they open other programs |

## With a later version of the server

- **One's own favorites, and saved choices of a report.** No setting of a person fits them ([G1](../parity.md#operations-that-are-missing)). Until then the favorites are the practice's.
