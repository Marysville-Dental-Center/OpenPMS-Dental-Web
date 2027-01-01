# A report (`report`)

**Address** `/reports/{Report}?from=…&to=…` · **size** L · **phase** 5 · [parity.md](../parity.md#reports)

One page for the report windows of the Windows app: each has a window with questions, and a window with the result (`FormReportComplex`, or a list of its own). Read at
[OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/reports`): choices, tables, sums, print, files, for the reports of `runReport` below. Not built: the work that some windows do in
their list ([below](#not-here-yet)).

## What the windows do

| | Rule | Read in |
|---|---|---|
| Period | The one of the page of all reports; else the report's own. Birthdays keeps next month. Provider Payroll begins with the pay period of today | `ControlReportPeriod`, `FormRpProviderPayroll` |
| Today, Yesterday, This Month, Last Month, This Year | Run at once with their own days and view, and no other choice. On a Monday, Yesterday is Friday | `FormReportsMore.OpenReportHelper` |
| Choices | Each window's own. "All (includes hidden)" counts also what has no provider or clinic | The windows, and the report's definition in the API |
| Running | One question at a time; progress; Cancel ends it at the server. A result that is gone before all rows were read is made anew, three times at most. With too many of one's own under way it waits | `ReportRuns` |
| Result | Groups with their sums, the total at the end | `ReportComplex` |
| Print | The report's title, the practice, the period; the heads on each page | `FormReportComplex` |
| Export | Text with tabs, or a file for a spreadsheet | `FormReportComplex.WriteExport` |

## Operations

`listReportDefinitions` (which choices there are), `runReport`, `getReportRun`, `listReportRunRows`, `cancelReportRun`, `getReferenceData` for the names, `logPrinting`. The line in the audit trail is
written by the API when the report runs.

## The page

- **The report is there at once** and runs again when a choice changes. While it runs, the last one stays, paler, with what is going on and **Cancel**.
- **Choices** opens a panel with the questions of the old window in its words, and what the last run took in the fields. They count after OK. The views of a report (Daily, Monthly, Annual,
  Provider) lie side by side in the title row.
- **The choices stand in the address**, so Back, a bookmark and a second tab have them. A text does not: it can be a patient's name.
- Beside the period stand whose rows these are and what differs from the report's own defaults.
- **No sum is worked out here**: sums of a table, of a group and over several tables come with the answer.
- **The words** are those of the old windows (`words.ts`); a number becomes the name of the provider, clinic, definition or user. Numbers of records don't show where a name says it.
- A double click on a row with a patient, or its menu, goes to the patient's account.
- **Print** prints a sheet made for paper by the browser, and not the page. Before it, `logPrinting` enters that the report was opened for printing, since only the browser knows whether paper came
  out; when that can't be entered, nothing is printed. When the web server draws lists on paper, it takes this over ([design.md](../design.md#10-printing-and-pdf)).
- **Export** gives the rows as they are shown, all of them. What a spreadsheet would take for a formula gets an apostrophe before it, as in the Windows app.

## Not here yet

These say so at their address, with the way in the Windows app.

| What | Why |
|---|---|
| Patients - Raw, Referrals - Raw, the patient list of the EHR | Their fields and conditions are chosen by the user; that needs an editor of its own |
| Routing Slips, the two files for Arizona, EHR Patient Export | They make papers or files, not a list |
| Referred Proc Tracking, ERAs Automatically Processed, Supply Usage | Operations of their own, not `runReport` |
| Balance Sheet, General Ledger, Profit and Loss | With Accounting |

In the Windows app only, for now:

| Report | What one does in its list |
|---|---|
| Outstanding Insurance Claims | Assign User, Update Custom Tracking, Zero Claims; days old instead of dates |
| Procedures Not Billed to Insurance | Create Claims |
| Claims Not Sent, Insurance Pending Supplementals, Unfinalized Insurance Payments | Open the claim or the payment; create and delete payments |
| Payment Plans Overcharged, Treatment Finder, Birthdays | Correct plans; letters, labels and postcards |
| UDS+ | The file, and its setup |

Landscape, zoom and Wrap Text of the old print view are in the browser's print window or not needed.
