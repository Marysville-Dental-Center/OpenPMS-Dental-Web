# A report (`report`)

**Address** `/reports/{Report}?from=…&to=…` · **size** L · **phase** 5 · [parity.md](../parity.md#reports)

![The report Production and Income of a year, by month](../images/page-report.png)

One page for the report windows of the Windows app: each has a window with questions, and a window with the result (`FormReportComplex`, or a list of its own). Read at
[OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/reports`): choices, tables, sums, print, files, for the reports of `runReport` below, and the work in
[Outstanding Insurance Claims](#outstanding-insurance-claims), [Procedures Not Billed to Insurance](#procedures-not-billed-to-insurance), Claims Not Sent and [Unfinalized Insurance Payments](#unfinalized-insurance-payments), the [reports of the accounts](#reports-of-the-accounts), [Routing Slips](#routing-slips), the [lists of one's own](#lists-of-ones-own) and the [reports that become files](#reports-that-become-files). Not built: the work that some other windows do in their list ([below](#not-here-yet)).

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
- **The day stands first** where the old window began with it, as in Adjustments and Write-offs.
- **Include address information** is a choice of New Patients and Referral Analysis, as in their windows. Without it the addresses are only in files.
- **Paper** lies across where the columns are too wide for a sheet that stands upright. The print window can turn it.
- **Print** prints a sheet made for paper by the browser, and not the page. Before it, `logPrinting` enters that the report was opened for printing, since only the browser knows whether paper came
  out; when that can't be entered, nothing is printed. When the web server draws lists on paper, it takes this over ([design.md](../design.md#10-printing-and-pdf)).
- **Export** gives the rows as they are shown, all of them. What a spreadsheet would take for a formula gets an apostrophe before it, as in the Windows app.

- **What is missing is said first**, with the way to Choices, and nothing is asked for until it is there: the words for Patient Notes, the carrier for Capitation Utilization, the fee schedule for
  Procedure Codes, the adjustment types where broken appointments are counted by them, columns or conditions of a list of one's own. So are choices that don't go together, and days that a report doesn't
  take (`missing.ts`).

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

## Reports of the accounts

Balance Sheet, General Ledger, and Profit and Loss (`FormRpAccountingBalanceSheet`, `FormRpAccountingGenLedg`, `FormRpAccountingProfitLoss`). They stand in the list of all reports for who has the permission
Accounting.

- Each begins with the last full year of the accounts, or with this one from July on, as the server has it, and not with the period of the other reports.
- Each part of the Balance Sheet and of Profit and Loss has its sum; both sides together, and the net income, stand below. The net income of the year is a row of the equity.
- In the General Ledger each account's name stands above its entries. The second of two accounts with one name is "Checking (2)". Since each line has the balance after it, the heads don't sort.

## Routing Slips

`/reports/routing-slips` (`FormRpRouting`, here `RoutingSlips.tsx`): the appointments of a day, for some providers or clinics. The page shows whose slips they are; **Print** puts a slip for each on paper.

- The layout is the practice's first own one for routing slips, or else the one that every practice has.
- `fillSheets` fills them, 200 at a time; `app/sheets` draws them, as it does prescriptions. One whose appointment is gone in the meantime is left out, and the page says so.
- A layout with something that the app can't draw yet isn't printed, and the page says what it is.

## Lists of one's own

Patients - Raw, Referrals - Raw (`FormRpPatients`, `FormRpReferrals`) and the Patient List of the EHR (`FormPatListEHR2014`, `FormPatListElementEditEHR2014`, `FormPatListResultsEHR2014`). In **Choices** one sets columns
and conditions; the rules of the conditions are in `conditions.ts`, their fields in `ConditionsEditor.tsx`.

| | Rule |
|---|---|
| Nothing by itself | Without a column, or in the Patient List without a condition, nothing is asked for |
| Conditions | 20 at most, and all must hold. Text contains, is or isn't; numbers and days also more and less; of a list one ticks several, and any of them will do. What is wrong is said at the condition, and nothing runs until all are right |
| Birthdate, SSN | No column and no condition for who may not see them |
| Columns | In the order of the old lists. The guarantor and the patient who referred somebody stand by name and not by number |
| Patient List | Each condition has its own columns: the date of a problem, a medication or an allergic reaction, or a lab result's value and date. Gender with all ticked is only a column |
| Lab result | The LOINC code, the kind of value, and what the value must be. Of structured numbers and texts every value counts |
| The measures | Each Patient List that was made is counted for the EHR measures (`createEhrMeasureEvent`) |

What is chosen as columns stands in the address; a condition doesn't, since it can be a patient's name.

Other than in the Windows app: a condition can be changed, and not only deleted and added again; problems, medications and allergies are typed and not picked from their lists.

## Rows of another page's list

**Report** of the recall list and of Confirmations (`FormRpRecall`, `FormRpConfirm`; here `RawReport.tsx`), in a panel beside that page: first the columns, with those of the window chosen already, then the rows, to print or to export. It needs the permission User Query. Birthdate and SSN are offered only to somebody who may see them. It is made of just those recalls or appointments (`RecallsRaw`, `ConfirmationsRaw`); more than 1,000 are asked for in several runs.

## Reports that become files

**FQHC UDS+ Dental Services** (`FormRpUdsPlus`, `FormRpUdsPlusSetup`, `UdsPlusLineMap`, `RpUdsPlus.ToCsv`; here `UdsPlus.tsx`, `UdsSetup.tsx`, the rules in `uds.ts`), at `/reports/uds-plus`.

| | Rule |
|---|---|
| The list | Visits and patients of each line, and below them any line, where each visit and patient counts once. So that is no sum |
| Save File | `UdsPlusDental_20260101_20261231.csv`: a row for each patient, visit and line, of the days, clinics and providers that stand there. It needs the permission for birth dates, and a line that is set up |
| Setup | Needs Setup. Line, service and procedure codes: commas between them, two with a hyphen as a range, `*` at the end for all that begin so. **Add Table 6A Lines** adds the numbers and names that aren't there yet, without codes. An empty row is dropped; a line without its number or listed twice, and codes that make no sense, are said at their place |
| The setting | `UdsPlusDentalLineCodes`, as JSON in the form of the Windows app. What nobody can read is said, and saving replaces it |

**Eligibility File** and **Encounter File** (`FormRpArizonaPrimaryCareEligibility`, `FormRpArizonaPrimaryCareEncounter`, `PrimaryCareFileRows`; here `ArizonaFiles.tsx`, the lines in `arizona.ts`), at
`/reports/eligibility-file` and `/reports/encounter-file`.

| | Rule |
|---|---|
| Period | The last month up to today for the patient's last completed appointment; today for the visits |
| Save File | `ApcEligibility.txt`, `ApcEncounter.txt`. Nothing runs before. It needs the permission for birth dates |
| Left out | A line with a fault isn't in the file: the patient field `SPID#` shorter than 9 characters, a clinic whose description doesn't end with `_` and 5 digits, an income that is no amount or too large, more than 200 % of poverty, an eligibility status other than A to D, and in the encounter file a state other than AZ |
| Changed | What is too long is cut; amounts are whole dollars (a half to the even one); signs in numbers go; a copay over 100 is 100 |
| Below | What was left out or changed, by patient. A double click opens the family, where most of it is corrected |
| The payment type | Exactly one with the name NOAH must be there; else nothing is made, and the page says so |

Operations: `runReport` as for all others, `getRecordNames`, `savePreferences`. Other than in the Windows app: a file without any line isn't saved, and the browser says where a file goes.

## Reports with a read of their own

These aren't run by `runReport`. They look as the others do (`ListReport.tsx`), and enter in the audit trail that they were opened before they read.

| Report | |
|---|---|
| Supply Usage (`FormSupplyUsageReport`, here `SupplyReport.tsx`) | The month before to begin with; by item, or by procedure code with how many procedures it was used for. Used less what was put back, with the cost of each movement, and the cost of all. `getSupplyUsageReport` |
| ERAs Automatically Processed (`FormRpEraAutoProcessed`, here `ErasReport.tsx`) | The last 7 days to begin with; by carrier, check number, result, and with or without acknowledged ones, preauthorizations and payments of $0; by clinic where `EraShowStatusAndClinic` shows the clinics. **Acknowledge** takes the marked ones off the list. A double click opens the ERA. Below the list stand [the claims of the one that is marked](#the-claims-of-an-era). `getEraAutoProcessedReport`, `acknowledgeEras`, `getEraEdit`, `applyNextInsuranceClaims` |
| Referred Procedure Tracking (`FormReferralProcTrack`, here `ReferredReport.tsx`) | The last month to begin with; completed ones on request. A double click opens the patient's Family, where the referral is edited. `listProceduresReferred` |

### The claims of an ERA

As in the two lower lists of `FormRpEraAutoProcessed`; here `EraClaims.tsx`.

- **Each claim:** whether it was received, its type, day and clinic, what was estimated, paid and written off, whether it is a supplemental payment, whether the payer gave reasons, and whether other claims for the same work still wait. CARC Hold says why the server left it for a person.
- **The reasons** of the chosen claim stand below, by procedure.
- **Process Unsent Claims of the Next Insurance** asks what becomes of them: wait to be sent, send, print, or nothing. It is off until the claim is received, and says why. Claims to print are printed in Send Claims.
- A double click opens the claim; the menu also has the account.
- An old message with several payments has **Select EOB**.

## Smaller work in a list

| Report | What can be done |
|---|---|
| Payment Plans Overcharged (`FormRpDPPOvercharged`, here `OverchargedList.tsx`) | **Fix** takes back what the marked items were charged too much, after a question: `offsetOverchargedPayPlans`, 100 at a time. It says what got no offset. Without a marked item nothing is done; the old window then took all. In **Choices** one can have only the selected patient's plans; the old window began with them |
| Procedures Overpaid (`FormRpProcOverpaid`) | In **Choices** one can have only the selected patient's procedures; the old window began with them |
| Hidden Payment Splits (`FormRpHiddenPaySplits`) | Only the types of unearned income that the account doesn't show can be chosen, also hidden ones |
| Incomplete Procedure Notes (`FormRpProcNote`) | A double click opens the chart |
| Treatment Finder (`FormRpTreatmentFinder`, here `FinderList.tsx`) | A double click opens the chart; the menu also has the family and the account. The amounts of the patient (I) and the family (F) stand in one cell; the address is only in files. **Labels** prints a sheet of 30 for the marked patients, each once; **Single Labels** one after the other for a label printer, with the layout of the patient's mailing label. Hidden billing types can be chosen too. **Letters** fills one letter for each of them, prints them and asks whether to keep them (`app/letters`); one layout at a time, where the window took several |
| Birthdays (`FormRpBirthday`, here `Birthdays.tsx`) | **Postcards**: the message with `?FName` (the preferred name, if there is one), `?AgeOrdinal` and `?Age`, how the first card reads, **Save Message** for everybody (`BirthdayPostcardMsg`), and then the cards, as many on a sheet as for recalls. Who has no address is named and gets none |

## Sums that don't meet, as in the Windows app

Each money report was added up once more from the tables themselves. These differ from each other by the program's own rules, and the page shows them as they come.

| Report | What is odd |
|---|---|
| Aging of today | The balance also counts what is dated later than today; the columns by age don't. So the columns can add up to less than the balance. Of an earlier day both stop at that day |
| Receivables Breakdown | With payment plans of version 1, work that is on a plan stays in the balance. Aging takes it out, so the two differ by those plans |
| Custom Aging | Takes the credits of a plan's own charges, and for a dynamic plan the work that is done. Aging takes the plan's completed amount |
| Payments | Goes by payments. A split whose payment is gone is in Production and Income and not here |
| Provider Payroll and Net Production Detail | By the day when work was completed and money entered, insurance by the day when its payment was received. Production and Income goes by the day of the work and of the payment |
| Encounter File | The amount paid is all that the patient ever paid with the type NOAH, not only for that visit. The copay of the Eligibility File is their last such payment, also one after the period |

## Not here yet

These say so at their address, with the way in the Windows app.

| What | Why |
|---|---|
| EHR Patient Export | It writes a summary of care (CCD) for each patient, and the API gives none for one patient yet ([H1](../parity.md#operations-that-are-missing)) |

Labels and postcards are drawn by `web/src/app/post`, as in Recall. So birthday cards follow the same shift of the paper (`RecallAdjustRight`, `RecallAdjustDown`) and, one to a sheet, the same paper of 7 by 5 inches; the
old window didn't shift them, and took 6 by 4 inches.

Landscape, zoom and Wrap Text of the old print view are in the browser's print window or not needed.
