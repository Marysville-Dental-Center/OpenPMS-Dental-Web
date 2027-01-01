# A report (`report`)

**Address** `/reports/{Report}?from=…&to=…` · **size** L · **phase** 5 · [parity.md](../parity.md#reports)

One page for the report windows of the Windows app: each has a window with questions, and a window with the result (`FormReportComplex`, or a list of its own). Read at
[OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/reports`): choices, tables, sums, print, files, for the reports of `runReport` below, and the work in
[Outstanding Insurance Claims](#outstanding-insurance-claims), [Procedures Not Billed to Insurance](#procedures-not-billed-to-insurance), Claims Not Sent and [Unfinalized Insurance Payments](#unfinalized-insurance-payments). Not built: the work that some other windows do in their list ([below](#not-here-yet)).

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

## Outstanding Insurance Claims

`/reports/outstanding-insurance-claims` (`FormRpOutstandingIns`, `FormClaimCustomTrackingUpdate`, `RpOutstandingIns`). The list, its print and its files are those of every report; what one does in it is
in `ClaimsList.tsx` and `TrackingPanel.tsx`, the rules in `claims.ts`.

| | Rule |
|---|---|
| Columns | Those of the setup of display fields for this report, with the practice's words; without a setup the usual fourteen. The patient's number stands before the name where the practice has set it. On the screen a day of this year has no year; paper and files have it |
| Days Old | At least 30 and no greatest number to begin with; 0 or empty is no limit, both empty shows all. The address keeps the number of days and not the dates. Where the practice has set it, the row has a range of dates instead |
| Mine | The claims assigned to oneself, in all clinics |
| Choices | Which date counts, last custom tracking status, last error definition, Ignore Custom Tracking (also those that their status keeps out of the list for now), clinics. What is chosen there stands as a mark in the row |
| One claim | A click shows Carrier/Plan Info and Patient/Subscriber Info beside the list. A double click opens the claim; the row's menu has Go to Account |
| Assign User | Only users with the permission to change sent claims can be chosen, or nobody |
| Update Custom Tracking | A status is required. None is offered only where the practice allows it, and asks first. Error code and note are optional |
| Zero Claims | Asks first. Never for a preauthorization |
| Delivery | Held, To mail or Failed for a claim that isn't on its way, from the newest delivery. Why it failed shows on the word. Only for somebody who may see deliveries |
| After a save | Only the claims of its patients are read again, and each keeps its place; with more than 50 patients the whole report is run again |

Operations: `assignClaimTrackings`, `updateClaimsCustomTracking`, `zeroOutClaims`, `listClearinghouseDeliveries`, `listClearinghouseMailings`. Each takes 1,000 claims at most.

Other than in the Windows app: Update Custom Tracking changes the marked claims, and no longer all of the list; Zero Claims without a marked claim doesn't take the whole list. Who wants all of them
presses Ctrl+A.

## Procedures Not Billed to Insurance

`/reports/procedures-not-billed-to-insurance` (`FormRpProcNotBilledIns`, `ProcsNotBilledGroups`). Marked procedures become claims with **New Claims**; the list is `ProcsList.tsx`, the panel
`NewClaimsPanel.tsx`, the rules in `not-billed.ts`.

| | Rule |
|---|---|
| Together on a claim | The procedures of one patient; with Automatically Group Procedures only those with the same claims made already, and of one clinic, or else of one place of service where the practice tells these apart |
| Room on a claim | 4 different diagnoses, 12 on a medical claim; 7 procedures in Canada. The others go on the patient's next claim |
| Not made | For a patient who no longer exists, and for what is dated before the permission reaches: that is said before anything is made |
| Before | The panel says how many claims come of it at most |
| While | One request for each group, with what is done so far; Stop ends it after the one under way. What the server asks, as about a procedure without a fee, is asked with the patient's name |
| After | How many were made, and by patient's name what was not and why. Then the report runs again |

Operation: `createClaimsFromProcedures`. The tick for the grouping begins as the practice has it, and holds for this visit: here it isn't saved for everybody, as closing the old window did.

**Claims Not Sent** has the words of its window for type and status. A double click opens the claim there, and in Insurance Pending Supplementals.

## Unfinalized Insurance Payments

`/reports/unfinalized-insurance-payments` (`FormRpUnfinalizedInsPay`, here `PaymentsList.tsx`). The menu of a row, and a double click opens it:

| Row | What can be done |
|---|---|
| A partial payment | Open Payment; Delete Payment, after a question, and as the payment is at that moment |
| A claim that was received and is on no payment | Open Claim; Create Check, which attaches every amount that waits for a payment, and opens the new one. Where the practice finalizes only in batches, it says so |

Operations: `createClaimPaymentBatch`, `getClaimPaymentEdit`, `deleteClaimPayment`.

## Reports with a read of their own

These two aren't run by `runReport`. They look as the others do (`ListReport.tsx`), and enter in the audit trail that they were opened before they read.

| Report | |
|---|---|
| ERAs Automatically Processed (`FormRpEraAutoProcessed`, here `ErasReport.tsx`) | The last 7 days to begin with; by carrier, check number, result, and with or without acknowledged ones, preauthorizations and payments of $0. **Acknowledge** takes the marked ones off the list. A double click opens the ERA with its claims, which stood in the same window. `getEraAutoProcessedReport`, `acknowledgeEras` |
| Referred Procedure Tracking (`FormReferralProcTrack`, here `ReferredReport.tsx`) | The last month to begin with; completed ones on request. A double click opens the patient's Family, where the referral is edited. `listProceduresReferred` |

## Smaller work in a list

| Report | What can be done |
|---|---|
| Payment Plans Overcharged (`FormRpDPPOvercharged`, here `OverchargedList.tsx`) | **Fix** takes back what the marked items were charged too much, after a question: `offsetOverchargedPayPlans`, 100 at a time. It says what got no offset. Without a marked item nothing is done; the old window then took all |
| Incomplete Procedure Notes (`FormRpProcNote`) | A double click opens the chart |
| Treatment Finder (`FormRpTreatmentFinder`) | A double click opens the chart; the menu also has the family and the account. The amounts of the patient (I) and the family (F) stand in one cell; the address is only in files |

## Not here yet

These say so at their address, with the way in the Windows app.

| What | Why |
|---|---|
| Patients - Raw, Referrals - Raw, the patient list of the EHR | Their fields and conditions are chosen by the user; that needs an editor of its own |
| Routing Slips, the two files for Arizona, EHR Patient Export | They make papers or files, not a list |
| Supply Usage | An operation of its own, not `runReport` |
| Balance Sheet, General Ledger, Profit and Loss | With Accounting |

In the Windows app only, for now:

| Report | What one does in its list |
|---|---|
| Treatment Finder, Birthdays | Letters, labels and postcards |
| Payment Plans Overcharged | Only one patient |
| UDS+ | The file, and its setup |

Landscape, zoom and Wrap Text of the old print view are in the browser's print window or not needed.
