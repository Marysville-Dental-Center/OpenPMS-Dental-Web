# Account

Id `account`, `/patients/{PatNum}/account`. Steps 1 to 3 of [the order of work](../plan.md#who-has-which-folder) for this place: what the Windows app's Account
module shows, checks, asks and saves, the operations, and the page.

Read from the Windows app at `08423b383` and the API's specification at `4adcfc51`. **Sources:** `:123` is a line of `OpenPmsDental/Main Modules/ControlAccount.cs`;
`Reads`, `SalesTax`, `QuickCharge`, `ServiceDateView`, `StatementOptions` and `ClaimDelivery` are its parts (`ControlAccount.Reads.cs` and so on). `Words` is
`OpenPmsDentalBusiness/Api/Account/AccountEntryWords.cs`, `Tables` is `AccountModuleTables.cs` beside it. The path described is the one this build uses,
through the API; the old database branches in the same file are not. English words in quotes are exact. *Not sure* marks what wasn't checked to the end.

1. [What it shows](#1-what-it-shows) · 2. [What it checks and asks](#2-what-it-checks-and-asks) · 3. [What it saves](#3-what-it-saves) ·
4. [What one can do](#4-what-one-can-do) · 5. [Operations](#5-operations) · 6. [The page](#6-the-page) ·
7. [Where each old function went](#7-where-each-old-function-went) · 8. [Cases for the tests](#8-cases-for-the-tests) · 9. [Questions](#9-questions)

## 1. What it shows

### 1.1 The one read

Everything comes from `getAccountModule`. The page adds and subtracts nothing. The only sums that the Windows app makes on the screen are marked **(screen sum)**;
they add numbers of the same answer. The answer has numbers of records, not names: providers, clinics, codes, definitions and carriers are
looked up in `getReferenceData`, patients outside the family in `OtherPatients`. So the **words of a row are put together by the page**, by the rules in 1.4.

| | Rule |
|---|---|
| `Parts` | `CommLog`, `Insurance`, `HiddenSplits`, `Ortho`, `SuperFamily`, `PatFields`, `Breakdown`, `Signatures`, `ServiceDateView`, `PopUps`. Ask `Breakdown` only with **Show Proc Breakdowns**, `Signatures` only with the column Signed, `ServiceDateView` only in that view, `SuperFamily` only for a patient who has one |
| `IsFamily` | True when **Entire Family** is chosen, and always in the super family list (`:132`). It changes the ledger, the payment plans and `PatEstBal`; notes, insurance, patient fields and repeating charges stay those of `PatNum` |
| `DateFrom`, `DateTo` | The two date fields. If one of them isn't a date, neither is used (`:3304`) |
| Long accounts | The newest 1,000 entries, by whole days; the rest with `EntriesBefore`. Meanwhile the title has " (older entries are being loaded)" (Reads `:345`) |
| While loading, after a failure | "Loading..."; "The account cannot be shown now." with the reason and "Open PMS keeps trying. The account shows here as soon as there is an answer." (Reads `:423`) |
| Nobody selected | All empty, toolbar, tabs and both notes disabled (`:3464`) |
| Archived patient, no `ArchivedPatientSelect` | 403 `patient_archived`: nobody is shown |

### 1.2 The strip of balances (`FillAging` `:3511`)

| Heading | Field | How |
|---|---|---|
| Family Aging: "0-30", "31-60", "61-90", "over 90" | `Aging.Bal0To30`, `Bal31To60`, `Bal61To90`, `BalOver90` | |
| "Total" | `Aging.BalTotal` | Black |
| "-InsEst" | `Aging.InsEst` + `Aging.InsWriteOffEst` **(screen sum)** | |
| "=Est Bal" | `Aging.EstBal` | Bold, firebrick red |
| "Pat Est Bal" | `Aging.PatEstBal` | Blank when the whole family is chosen |
| "Unearned" | `Aging.Unearned`, without the hidden types | Above 0 bold and firebrick, else plain black |
| "Ins Rem" | Opens on hover, see below | Replaced by "DPlan Rem" when `DiscountPlanSub` is there (`:3361`) |

In the web app the one that is to be paid now stands first and large, then Total, -InsEst, Pat Est Bal, Unearned, and last the aging; beside "Ins Rem" stands what the first plan still pays of its
annual maximum ("1,050.00 of 1,500.00"), when it has one.

With the preference `BalancesDontSubtractIns` on, the three are "Balance" (`BalTotal`, bold, firebrick, larger), "Ins Pending" and "After Ins" (black) with a line before
the second.

| Hover on | Shows | Source |
|---|---|---|
| Unearned, if not 0 (`:3597`) | Type, Amount: one row for each unearned type, in the order of the definitions | `Unearned`, added by type **(screen sum)** |
| InsEst, if not 0 (`:3630`) | DateService, ProcCode, InsEst, WriteOff, and a row Total. A row with two zeros is left out | `InsEstimates` |
| Ins Rem (`:4447`) | "Family Insurance": Annual Max, Fam Ded; "Individual Insurance": Annual Max, Deductible, Ded Remain, Ins Used, Pending, Remaining. Each for Primary and Secondary. Two decimals; no value (`null`) is blank | `BenefitsLeft`, the first two: `FamilyAnnualMax`, `FamilyDeductible`, `AnnualMax`, `Deductible`, `DeductibleRemaining`, `InsUsed`, `PendingInsEst`, `Remaining` |
| DPlan Rem | "Discount Plan": Annual Max, Adj Used, Adj Remaining | `DiscountPlan`, `DiscountPlanUsed` |

Hover alone is not enough in the web app: the same opens with a click, Enter, and a tap.

### 1.3 Patients, notes, information

**Patients** (`FillGridAcctPat` `:4164`), title "Patients". Columns **Patient**, **Bal** (right).

| | |
|---|---|
| Rows | The members in the order of `Family`, "Last, First" with preferred name and middle initial; `Balances`, with two decimals and no thousands separator. Last row **Entire Family**, their sum **(screen sum)** |
| Bold | The first row (the guarantor) and the last |
| Left out | A merged patient (`MemberFacts.IsMerged`) with balance 0 who isn't the selected one |
| Second line | The specialty, with the preference `TitleBarShowSpecialty` (`MemberFacts.Specialty`) |

**Super family** (`:4209`), title "SuperFamily", one column **Name**. In its place while **Show SuperFamily** is ticked. The box is there only with the preference
`ShowFeatureSuperfamilies` and a patient who has a `SuperFamily`. One row for each family: the guarantor with the whole name, then the members indented, each name cut at 40 characters ("..." at its end);
merged ones left out. Order (`:5039`), of the families and of the members in each: the head of the super family first, inactive ones last, else as the preference `SuperFamSortStrategy` says (by name, "Last, First", or by number, up or down), as in Family. First row bold, orange-red. The row of the
patient's family is selected. Source `SuperFamilyMembers`.

**Notes** (Reads `:468`)

| Label | Field | Look |
|---|---|---|
| "Fam Urgent Fin Note" | `FamFinUrgNote` of the guarantor, in `Family` | Red text |
| "Family Financial Notes" | `PatientNote.FamFinancial` | Plain |

Family Financial Notes opens at its end, the urgent note at its beginning. Both take inserted quick notes of the kind for financial notes. Who may edit: see 2.1.

**Patient Information** (`:4096`): only when display fields of the category `AccountPatientInformation` are set up; there are none by default. Rows with two columns, without heads, in
the order of the display fields: "Billing Type" (definition of the patient's `BillingType`), and the patient fields (`PatFields`, those whose field definitions aren't hidden for the Account:
`FieldDefLinks`).

### 1.4 The ledger

Title "Patient Account" (`FillMain` `:3926`). **Columns** are the display fields of the category `AccountModule`, in their order and width; the heading is the field's
description, or its internal name when that is blank. Clinic columns are left out while clinics are off.

| Internal name | Default width | Shows |
|---|---|---|
| Date | 70 | `Date` |
| Patient | 100 | First name, and 'preferred' if there is one. On a payment plan's row the plan's patient (`PayPlan.PatNum`) though it stands on the guarantor |
| Prov | 40 | Abbreviation of `ProvNum` |
| Code | 46 | By kind, below |
| Tth | 27 | Tooth number in the practice's numbering |
| Description | 264 | By kind, below |
| Charges, Credits, Balance | 60 each, right | `Charge`, `Credit`, `Balance`, with thousands separators and two decimals |
| Signed | 60, centered; not by default | "Signed" when `IsSigned` |
| Abbr | 110; not by default | The code's abbreviated description |
| Clinic, ClinicDesc | 50, 110; only with clinics, not by default | Abbreviation, description of `ClinicNum` |

**Look and order**

- The order is the API's, oldest first, and is kept, as the balance follows it: within a day procedures (tooth range, tooth, code, number), adjustments, payments, claims,
  insurance payments, payment plans, statements; the sales tax last in its day; a lab fee right after its procedure; with the preference `RandomPrimaryKeys` by last change.
  **So the heads of this grid don't sort.** That is the one difference from [the grid's rules](../ui.md#lists-and-tables).
- It opens scrolled to its end. After something was opened from it, it stands where it stood (`:4030`).
- A black line under the last row of each day. The text has the color of its kind: definitions of the category `AccountColors`, by position.
- **Balance forward:** with a start date, a first row with only "Balance Forward" as description and `BalanceForward` as balance. Not when it would be the only row and 0.

**Filters** above the list: All; Charges (procedures, adjustments, payment plans); Payments (also those of insurance); Claims; Statements. Every kind has one place beside All, and the
balance stays that of the whole account.

**The kinds.** `AccountColors` position in brackets. "W" is the practice's word for write-offs: preference `InsWriteoffDescript`, or "Writeoff". Money in a description has the currency sign,
but not the amount after "Insurance Overpayment: " and "Insurance Underpayment: ".

| `Type` | Code | Charges / Credits | Color | Source |
|---|---|---|---|---|
| `Procedure` | The procedure code | Charge, also 0.00 | "Default"; the procedures for broken and for canceled appointments have colors of their own (found by the names of the definitions) | Tables `:177` |
| `Adjustment` | "Adjust" | Credit if it isn't 0, else charge | [1] | Tables `:50` |
| `Payment` | "Pay"; "Txfr" without `PayType` | Credit, also 0.00 | [3] | Tables `:61` |
| `Claim` | "Claim" | None; **Balance blank** | [4]; received [8] | Tables `:73` |
| `InsPayment` | "InsPay" | Credit | [7] | Tables `:82` |
| `PayPlan` (a whole plan) | "PayPln"; Prov blank | Credit | [6] | Tables `:195` |
| `PayPlanCharge` | "PayPln: Charge Due" | Charge | [6] | Tables `:209` |
| `PayPlanCredit` | "PayPln: Production" | Credit | [6] | Tables `:209` |
| `Statement` | "Stmt"; Prov and Clinic blank | None; **Balance blank** | [5] | Tables `:98` |

Which payment plan rows there are is the preference `PayPlansVersion` (1: one credit of the whole; 2: charges and credits due; 3: credits; 4: none), already applied by the API. Hidden
unearned money is in no row.

**The descriptions** (`Words`; each line of this list is a new line in the cell unless it says "then")

| Kind | Lines |
|---|---|
| Procedure (`:47`) | Mark "^ ^ " for a lab fee whose procedure is in the list; then surfaces, quadrant, sextant or arch with "-" by the code's treatment area; then the code's layman's term, else its description; then "(medical)", " #" and the tooth range, "(No Bill Ins)", "(In Process)" **or** "(unsent)" |
| | Breakdown, with commas: "Pat Paid: " if above 0; "Adj: " if not 0; "Ins Paid: " if insurance paid or wrote off; "W: " if above 0; "Ins Est: " if above 0; "Pat Port: " if above 0 and not `IsCapitation` |
| | `BillingNote` |
| Adjustment (`:98`) | Name of the type |
| | "Pat Paid: " with Show Proc Breakdowns, if not 0 and the adjustment belongs to no procedure |
| | `AdjNote` |
| Payment (`:115`) | Name of the type, then " #" and the check number, the amount **of the whole payment**, "(Paid by *first name*)" if the payer isn't the patient of the row, "(split)" or "(split to another family)" if the row has only a part, " - " and the unearned type. A transfer has none of this |
| | `PayNote` |
| | "Payment Number: " with the preference `AccountShowPaymentNums` |
| | Then "(Attached to payment plan)", not when all went to another family |
| Claim (`:146`) | "Pri ", "Sec " or "Cap ", then "Claim", the fee, the carrier |
| | Status: `R` "Received" and the date or "(no date)"; `U` "Unsent"; `H` "Hold Until Prior Received"; `W` "Waiting to Send"; `S` "Sent"; `I` "Hold for In Process". Replaced by the delivery's words, below |
| | "Claim Number: " with `AccountShowPaymentNums` |
| | "Lab Fees" if above 0 |
| | For `W` and `S`, not `Cap`, with `BalancesDontSubtractIns` off: "Remaining Est. Payment Pending:" with `InsPayEst` − `InsPayAmt` **(screen sum)** if something was paid and it isn't below 0, else "Estimated Payment Pending:" with `InsPayEst` |
| | Not `Cap`: "Payment:" if not 0, else for `R` "NO PAYMENT" |
| | "W:"; "Deductible Applied:"; each if not 0 |
| | In the same case as the estimate: "Est. Patient Portion:" with `PatPortion` |
| | `ReasonUnderPaid` |
| Insurance payment (`:223`) | With `Overpaid`: "Insurance Overpayment: " (below 0) or "Insurance Underpayment: " and the amount, two decimals, no currency sign; and no more of the next three |
| | "Insurance Payment for Claim" and the date of service |
| | "(Payments Tracked in Payment Plan)" if on a plan |
| | "Payment: " if on a plan or with a write-off; "W: " |
| | "PAYMENT NEEDS TO BE FINALIZED" if `IsNotFinalized` |
| Payment plan (`:251`) | Whole: "Payment Plan". Charge and credit: the note. Each of an insurance plan: "Expected payments from *carrier*" |
| Statement (`:269`) | "Invoice #*number*" or "Statement", then "-" and Mail, InPerson, Email, Electronic or API, then "(unsent)" |

**The delivery of a claim** (`OpenPmsDentalBusiness/Eclaims/AccountClaimDelivery.cs:61`). `Claim.Delivery` comes with the entry for a caller with `ClaimSend` or `ClaimView`. It takes
the place of the status line, the first rule that fits:

| Claim | Delivery | Line |
|---|---|---|
| `S` | Delivered | "Delivered", with the number: "Delivered (payer's claim number *n*)" |
| `S` | Failed, `IsLookedFor` | "May be with the payer: don't send it again" |
| `S` | Failed, `IsRetried` | "Failed: tried again automatically" |
| `S` | Failed, `MayBeWithPayer` | "Failed: check with the payer before resending" |
| `S` | Failed | "Failed" |
| `W` | Failed, `IsRetried` | Stays "Waiting to Send" |
| `W` | Failed, `IsLookedFor` | "Waiting to Send (may be with the payer: don't send it)" |
| `W` | Failed, `MayBeWithPayer` | "Waiting to Send (check with the payer first)" |
| `W` | Failed | "Waiting to Send (last try failed)" |
| | Anything else | Unchanged |

**Ready-made and not.** From the API: which rows there are, order, charge, credit, balance, estimates, patient portion, breakdown, delivery, signed, in process, unsent. By
the page: names, colors, the words above, "(split)" (the whole payment less the credit, rounded to cents, isn't 0).

### 1.5 Grids beside the ledger

**Repeat Charges** (`:4374`), only when there are some. Title "Repeat Charges", with " - Billing Day *n*" if the preference `BillingUseBillingCycleDay` is on. Order: by start date, those of one
day as in the answer (`AccountModuleReads.cs:192`).

| Column | Shows |
|---|---|
| Description | The code's description |
| Amount (right), Start Date, Stop Date (centered) | A missing date is blank |
| Enabled | X |
| Note | "NPI=", "ErxAccountId=", the provider's name, the note, each if there is one |

**Payment Plans** (`:4244`), only when a row is shown.

| | |
|---|---|
| Columns | Date, Guarantor, Patient, Type, Category, Principal, Total Cost, Paid, PrincPaid, Balance, and **Due Now**, or **Closed** in its place with the preference `PayPlanHideDueNow` |
| Source | `PayPlans`: `Date`, `Guarantor`, `PatNum`, `Type`, `PlanCategory` ("None" without one), `Principal`, `TotalCost`, `Paid`, `PrincipalPaid`, `Balance`, `Due` |
| Align | Type, Category and Closed centered; amounts right |
| Type | `Dynamic` DPP, `Patient` PP, `Insurance` Ins, `Installment` IP (amounts blank but `Due`) |
| Whose | The selected patient is the plan's patient or guarantor; of the whole family when that is chosen |
| Closed plans | Hidden unless **Show Completed Pay Plans** is ticked or the balance isn't 0 (`:4749`). Shown gray, with "Closed" |
| Due Now | Bold and red in every open plan with `PayPlansVersion` 1, 3 or 4; not for Ins. Blank in an open plan under the head Closed |
| Overcharged | `IsOvercharged`: pale yellow row |
| Guarantor | Blank for Ins. An installment plan that isn't on the guarantor: "Invalid Guarantor", bold, red |

**Communications Log** (`FillComm` `:3844`; Tables `:284`). Columns **Date, Time, Name, Type, Mode, Note**. Oldest first, scrolled to the end.

| | |
|---|---|
| Rows | Commlogs, e-mails, sheets, and questionnaires of the patient (`CommLog`) |
| Time | Blank at midnight |
| Name | First name, only for other members or when the whole family is chosen |
| Type | The commlog type; "Questionnaire" for an old one, which has no other words; blank for e-mails and sheets |
| Color | That of the commlog type |
| Note | An unsent e-mail begins with "(Unsent) ". An automated commlog is cut at the end of its first line, at most after 38 characters, with "(...)" |
| Hidden | Other members' rows without **Show Family Comm Entries** and without the whole family, never questionnaires. Automated ones without **Show Automated Commlogs**: a source other than the user, or the type for FHIR. E-mails whose `HideIn` has the account's commlog |

### 1.6 The tabs beside "Patient Account"

Shown only if one of the others is (`:4661`).

| Tab | When | Shows |
|---|---|---|
| **Auto Ortho** (`:3673`) | Preference `OrthoEnabled` | Below |
| **Ortho Cases** (`:3381`, `:4080`) | Ortho cases are switched on | Columns Is Active, Is Transfer (X), Start Date, Completion Date, in the order of `Ortho.OrthoCases`. Start: of a transfer `BandingDate`; else the date of the linked banding procedure if it is completed, or planned on an appointment, else "Banding Not Scheduled". Completion: the date of the linked, completed debond procedure, else "Debond Incomplete". Box "Hide Inactive Ortho Cases". Empty when the whole family is chosen |
| **Hidden Splits** (`:4492`) | `HiddenSplits` isn't empty. The tab is light coral while their sum isn't 0 | Title "Payments Hidden on Account and Reports". Date, Patient, Provider, Clinic (with clinics), Code, Description, Amount, Total (running) **(screen sum)**; opens at its end. Description: the payment type; " (Attached to Payment Plan)" for the unearned type of the preference `DynamicPayPlanPrepaymentUnearnedType` on a plan; ", " and the code's description. Text and lines in the color `AccountColors` [3] |

**Auto Ortho**, two columns without heads:

| Row | Value |
|---|---|
| "Primary Ins", "Secondary Ins", "Tertiary Ins", "Other Ins" | Bold. The background of all rows of plans is the color of the coverage in Family (`MiscColors`). A line below the last plan. Without plans "Patient has no insurance." |
| "ClaimType" | The plan's `OrthoType` |
| "Frequency", "FeeBilled" | Only for InitialPlusPeriodic. The fee is `OrthoAutoFeeBilledOverride`, or the plan's own when that is −1 |
| "LastClaim" | `Ortho.LastClaims`, or "None Sent" |
| "NextClaim" | Only for InitialPlusPeriodic. `OrthoAutoNextClaimDate`, or "Stopped" |
| "Pat Ortho Info" | Bold, light cyan. Without `Ortho.DateFirstProc` only "No ortho procedures charted." follows |
| "Total Tx Time" | From `DateFirstProc` to today: "1 year, 2 months, 3 days"; zero parts left out |
| "Date Start", "Tx Months Total", "Months in Treatment" | `DateFirstProc`, `MonthsTotal`, `MonthsInTreatment` |
| "Months Rem" | `MonthsTotal` − `MonthsInTreatment`, not below 0 **(screen sum)** |

In its menu "Ortho Placement Date" and "Patient Ortho Months Treat", each with **Default**, which acts at once, and **Override...**, which opens **Pat Ortho Info** with both. Only what was changed is sent; the months are a number between 0 and
255. A double click on a row of a plan that is InitialPlusPeriodic opens **Ortho Patient Setup**: the plan's fee (Use Default Fee) or one of the patient's own, and the next claim date, always the first of a month. A date needs a completed procedure
of Ortho Placement Procedures (`OrthoPlacementProcsList`, without it the codes with D8). For other plans the page says why there is no setup.

### 1.7 Service Date View

Each day of service with its procedures, what was paid on them below each, then "Unallocated Trans" with what belongs to no procedure, then "Total for Date"; at the end
"Patient Total:" or "Family Total:". The rows, their order and all amounts are the part `ServiceDateView` of `getAccountModule`; only the heading is the page's. Columns are the display fields
of the category `AccountModuleServiceDateView` (usually Service Date, Trans Date, Patient, Reference, Charge, Production, Prov, InsBal, AcctBal); InsBal and AcctBal stand at the totals, and at
a procedure only with the details. **Days that are settled** (InsBal and AcctBal of the day are 0) show only their total; the arrow beside the day opens and closes any day. The Windows app
shows all rows.

[The window of its own](service-dates.md) is a page beside this one. What belongs here: the switch, remembered for each person; the box "Service Date View details"
(there only in this view); the selection in it counts as the same rows of the ledger for every button (ServiceDateView `:282`); a double click opens the same
records (`:298`).

## 2. What it checks and asks

### 2.1 Permissions

| For | Permission | Where |
|---|---|---|
| Opening the page | `AccountModule` | `getAccountModule`; `FormOpenDental.cs:4171` |
| New Claim, all kinds; opening a claim or an insurance payment; attachments | `ClaimView` | `:625`, `:1009`, `ClaimL.cs:171` |
| Payment, Allocate Unearned, Refund | `PaymentCreate`, as `savePayment` and `refundPayment` ask for it | [Payment](payment.md) |
| Quick Procs | `AccountProcsQuickAdd`. To type a code also `ProcComplCreate` for today; without it only the menu opens | `:3210` |
| Quick Procs > Sales Tax | `AccountProcsQuickAdd`, then `ProcComplCreate` for today | SalesTax `:33` |
| Adjustment on a procedure | `ProcCompleteAddAdj`, by the procedure's date | `:5092` |
| Payment Plan, Edit Charge, Delete Charge | `PayPlanEdit` | `:5183`, `:336` |
| Payment plan while the account is in collections | `Billing` too | `:5190` |
| Statement by e-mail | `EmailSend`, before anything is made | `:2179`, `:4948` |
| Patient Information, a row that is no patient field | `PatientEdit` | `:830` |
| Apply Sales Tax, Installment Plan, statements, overrides in Auto Ortho, Make Active | `AccountModule` | [5.2](#52-saves-of-this-place) |
| Fam Urgent Fin Note, Family Financial Notes | `AccountModule` | `updatePatient`, `setPatientNoteFamilyFinancial` |

A missing permission doesn't hide an action: it stands under "…" with the name of the permission that is needed, and nowhere as a button. The panels ask for their own besides.

### 2.2 Before any button

1. The selected patient was deleted: "Selected patient has been deleted by another workstation." (`:2486`), and nothing happens.
2. A chosen row was deleted meanwhile: "What you chose was deleted meanwhile, and nothing was done. The list is read again: please look at it once more."
3. New Claim and its menu with **no row selected** need the whole account: they wait until older entries are loaded. With a row selected they go on at once (Reads `:264`).

**After each reading that somebody asked for** (opening, Refresh, another filter, a save; Reads `:391`), not after one that came by itself: with `ProblemProcs` the message "The following procedure(s) are incomplete and attached to claim(s). It is recommended that
all procedures attached to claims be completed:" and the list (`:2766`). In the web app a bar above the ledger with links, not a dialog; it stands as long as the
answer shown has such procedures.

### 2.3 Each action, in its order

**Payment** (`:2495`, `:3068`)

1. If the collection agency's link (Transworld) is on for the patient's clinic and the guarantor is in collections, Yes/No: "The guarantor of this family has been sent to TSI for a past due balance.  Is the payment you are applying directly from the debtor or
   guarantor?", "Yes - this payment is directly from the debtor/guarantor", "No - this payment is from TSI".
2. Always: "Please enter an amount: "; empty: "Please enter a value."; Cancel ends it. With more than one member a box " - Prefer this patient". See Q3.
3. The selected rows are paid first: procedures, charges of payment plans above 0, adjustments above 0 that belong to no procedure.
4. Opens `payment` with today, the patient, the clinic by the preference `PaymentClinicSetting` (the patient's; the chosen one, and for "all" the patient's; the chosen one), and the first payment type.

**Allocate Unearned** (`:1270`): as Payment, with amount 0. If Unearned is above 0 and nothing is selected, **Select Account Entries** first (2.4). Opens `payment` as a transfer.

**Adjustment** (`:5092`)

1. In collections, here also while the account is suspended there, Yes/No: "The guarantor of this family has been sent to TSI for a past due balance.  Is this an adjustment applied by the office?", "Yes - this is an adjustment applied by the office",
   "No - this adjustment is the result of a payment received from TSI".
2. A selected row is no procedure: "You can only select procedures."
3. Nothing selected: a new adjustment for the patient, with the primary provider and the clinic. One: "Procedures linked to ortho cases cannot be adjusted."; the permission; then the adjustment with provider, clinic and patient of
   the procedure. Several, or **Add Multiple**: the list of several.

**Apply Sales Tax** (`:2126`)

1. Nothing selected: "Please select at least one procedure." Rows that are no procedures are passed over.
2. In an ortho case: "One or more of the selected procedures cannot be adjusted because it is attached to an ortho case. Please deselect these items and try again."
3. Afterwards, if some had one: "These procedures have a sales tax adjustment already, so none was added:" with date, code, tooth, description.

**New Claim** (`:2541`, `ClaimL.cs:163`) and its menu. **With Entire Family chosen the button is off, and with it the menu** Primary, Secondary, Medical, Other (`:4206`). In the super family list it is on.

1. `ClaimView`; no rows at all: "Please select procedures first."
2. "No default dental clearinghouse defined."; with the preference `ShowFeatureMedicalInsurance` "No default medical clearinghouse defined."
3. No plan: "Patient does not have insurance." Medical, here already: "Patient does not have medical insurance."
4. Procedures of somebody else among the selected, as the super family list allows: "These procedures are not all (name)'s. Choose only theirs, or choose the other patient first." Nothing selected: **New Claim and Medical** select by themselves, see [4.2](#42-what-a-selection-means); still nothing: "Please select procedures first." **Primary, Secondary and Other** don't: the same words at once.
5. Something else selected: "You can only select procedures."
6. Canada, more than 7: "Only the first 7 procedures will be automatically selected." (or "…will be selected."), "You will need to create another claim for the remaining procedures."
7. The same insurance twice on a procedure: "Procedures with multiple claimprocs for the same insurance found:" *count and list* "The above procedures need to have the duplicate claimprocs deleted before creating a claim."
   Then Primary: "The patient does not have any dental insurance plans."; Secondary: "Patient does not have secondary insurance."
8. **Other** asks for plan and relationship first. What comes after that is in [Claim](claim.md).
9. Questions of `createClaimsFromProcedures` (409 `question`): each is asked in the API's words and the request sent again with `Answers`. So for procedures without a fee (preference `ClaimZeroDollarProcBehavior`), a medical claim's EOB, the next
   insurance. Refusals (422 `claim_not_made`) are shown in the API's words.
10. Which claims are made, and when (`ClaimL.cs:728`, `:702`):

| Chosen | Claims | Order |
|---|---|---|
| **New Claim** | The first one, `W` of today: the primary, or the medical one for a patient with medical coverage only. Then the secondary `H` and the tertiary `U`, only for a patient who has those plans, never in Canada | `Step` `Lead`; the claim opens, OK; the question about Unearned ([3](#3-what-it-saves)); only then `Step` `Others` with its questions. Canceled: nothing more is made or asked |
| **Primary**, **Secondary**, **Medical** | That one alone, `W` of today | The claim opens, OK; the question about Unearned |
| **Other** | That one alone, `U` | The same |

**Payment Plan**, **Insurance Payment Plan** (`:5183`)

1. `PayPlanEdit`. In collections without `Billing`: "The guarantor of this family has been sent to TSI for a past due balance.", "Creating a payment plan for this guarantor would cause the account to be suspended in the TSI system but you are not
   authorized for" and the permission.
2. With it, Yes/No: the same first sentence, "Creating this payment plan will suspend the TSI account for a maximum of 50 days if the account is in the Accelerator or Profit Recovery stage.", "Continue creating the payment plan?",
   "Yes - Create the payment plan, send a suspend message to TSI, and change the guarantor's billing type to *type*.", "No - Do not create the payment plan and allow TSI to continue managing the account."
3. Opens `payment-plan`: patient, guarantor, today; monthly. For insurance no guarantor, and as the total the patient's balance **before** insurance estimates
   (`Balance` of the patient in `Balances`), not "Pat Est Bal".
4. After a plan was saved in collections: the agency is told. If that fails, its reason and "The account will have to be suspended manually using the A/R Manager or the TSI web portal."

**Installment Plan** (`:3044`): "Family already has an installment plan."; else the panel (2.4) for the guarantor.

**Quick Procs** (`:2435`, `:1962`, `:4572`)

| When | Words |
|---|---|
| Unknown code typed | "Invalid Procedure Code: *code*" |
| Hidden category | "Cannot add procedure because it is in a hidden category: *code*"; of an entry with several "Cannot add the following procedures because they are in a hidden category: *codes*" |
| No entries set up | The menu has only "No quick charge procedures defined. Go to Setup \| Definitions to add." Chosen all the same: "There are no Quick Charge items in Setup \| Definitions.  There must be at least one in order to use the Quick Charge drop down menu." |

Something the procedure needs is missing: **Edit Procedure** opens; else nothing is asked. In the web app the tooth, surfaces or area that lack are asked in a panel, as in the Chart, and a better code is offered there; all go in one save.

**Quick Procs > Sales Tax** (SalesTax `:33`), in this order: "The Sales Tax procedure code in Preferences is not a valid procedure code."; the hidden category; "Please highlight the completed procedures to add sales tax
for."; "None of the highlighted procedures is a completed procedure that can be taxed."; "The sales tax for the highlighted procedures is zero. No sales tax procedure was added."; OK/Cancel "One or more of the
highlighted procedures already has a sales tax adjustment. Adding a sales tax procedure as well taxes them twice. Continue?"

**Refund** (`:1190`): "Payment is invalid."; "Cannot refund payments that have negative splits." (one of 0 or below); "Cannot refund payments attached to payment plans."
**Refund (work not performed)** besides: "Refund adjustment type has not been set. Please go to Setup | Preferences | Account - General | Adjustments to fix this." (preference `RefundAdjustmentType`), then the
adjustments, filled in.

**Edit Charge** (`:1277`): "Charges with payments attached cannot be edited."; "This payment plan charge no longer exists." **Delete Charge** (`:1317`), afterwards: "Cannot delete charges with payments attached.", or "Cannot delete down payment
charges, or charges with payments attached."

**Statements** (menu, `:1376` to `:2309`)

| Kind | Before it | Made with |
|---|---|---|
| Statement (the button, `:3239`) | | Family, InPerson, sent; the days as below |
| Walkout (`:2277`) | | Today to today, InPerson, sent |
| Email (`:2179`) | `EmailSend` | Family, mode Email, sent; the two date fields |
| Receipt (`:2001`) | | As Walkout, as a receipt |
| Invoice (`:1376`) | Nothing selected: selects today's procedures, adjustments and plan charges of the patient that are on no invoice. Then "Please select procedures, adjustments or payment plan charges first."; "You can only select procedures, payment plan charges or adjustments."; "You can only select payment plan Charges."; "Selected procedure(s) are already attached to an invoice." and the same for "payment plan charges(s)" and "adjustment(s)"; "You can only select procedures, payment plan charges or adjustments for the current patient on an invoice." (a procedure), "…for a single patient on an invoice." (the others); while the preference `FutureTransDatesAllowed` is off "Adjustments cannot be made for future dates" | The items; then `statement` opens with it, and closing that without saving deletes it. **Super billing:** nothing selected, `ShowFeatureSuperfamilies` on, and `HasSuperBilling` of both the guarantor and the head of the super family: nothing is selected by itself; a picker with the items of the super family comes first (`FormInvoiceItemSelect.cs`; Cancel ends it), and the invoice gets `SuperFamily` |
| Limited (`:1697`) | Nothing selected: selects today's procedures of the patient. "Please select procedures, adjustments, payments, or claims first."; "You can only select procedures, adjustments, payments, or claims." (a statement, or a credit of a payment plan, see below); "You can only select claim payments for the selected procedures." A refusal takes the selection away | The procedures, adjustments, payments and insurance payments selected. A selected claim is left out: of insurance only payments count. For the member whose rows were selected if they are all of one, else for the guarantor. `statement` opens as for an invoice |
| Limited (Custom) (`:1782`) | As Limited, but with nothing to select it goes on | Items chosen in `statement`, from the family or super family; what was selected, or today's procedures of the patient, is chosen there already. For the head of the super family if items go beyond the family; for the patient if all are the patient's; else for the guarantor |
| More Options (`:2227`) | | `statement`, InPerson, not sent, the two date fields |
| Service Date View Window | | [`service-dates`](service-dates.md) in a tab of its own |

**What decides the amounts shown** (`Statements.cs:1235`)

| | `PatNum` | `Intermingled` from | `SinglePatient` | `HidePayment` |
|---|---|---|---|---|
| Statement (the button) | Guarantor | `BillingDefaultsIntermingle` | No | No |
| Email | Guarantor | `IntermingleFamilyDefault` | No | No |
| Walkout, Receipt | Patient | `IntermingleFamilyDefault` | The opposite of `Intermingled` | **Yes** |
| More Options | Patient | `IntermingleFamilyDefault` | No | No |
| Invoice | Patient | Off | Yes | **Yes** |
| Limited, Limited (Custom) | Above | `IntermingleFamilyDefault`, with items of more than one member | With items of one member | No |

- **First day of the button:** the start date, if there is one. Else `BillingDefaultsLastDays` days before today; 0 means everything. But with the preference `BillingShowTransSinceBalZero` on, no start date and the family's balance
  (`Aging.BalTotal`) above 0.005: since the balance was last zero, which the API works out (`IsSinceBalZero`, without `DateRangeFrom`).
- **First day of Email and More Options:** the start date, else everything.
- **Last day:** the end date, else today. Each statement gets `ShowTransSinceBalZero` from `BillingShowTransSinceBalZero`.
- **Credits of a payment plan** that Limited refuses, by `PayPlansVersion`: 2 and 3: a `PayPlanCharge` or `PayPlanCredit` whose Charges are blank; 1: any row of a plan whose Charges are blank; 4: none.

While one is made: "Drawing the statement...", with Cancel. Cancel, and an e-mail that is closed without sending, take the statement back. What is left: "The statement could not be deleted again, and stands in the account as sent. Delete it there.";
without an answer "The statement may be in the account all the same, as sent. Look there before you make it again."; "The e-mail could not be made:" and the reason.

**CareCredit link** (`:1364`): "Amount: " (2.4), filled in with Pat Est Bal if above 0.

**Ortho** (`:167` to `:240`): "Invalid date."; "Please enter a number between 0 and 255."; after Make Active, if so, "The activated Ortho Case has a completed debond procedure. This procedure must be detached before others can be added." A double
click on a plan that isn't InitialPlusPeriodic: "To view this setup window, the insurance plan must be set to have an Ortho Claim Type of Initial Plus Periodic."

**Opening a row that is gone:** "The adjustment has been deleted."; "The claim has been deleted."; "The statement has been deleted"; "This pay plan has been deleted by another user."; "This commlog has been deleted by another user."; "Payment does not exist." (Hidden Splits);
"No payment exists.  Please run database maintenance method PaySplitWithInvalidPayNum". **Patient Information:** "Patient is currently entering info at a reception terminal.  Please try again later."

### 2.4 The three windows that belong to this place

**Installment Plan** (`FormInstallmentPlanEdit.cs`), side panel

| Field | Rule |
|---|---|
| Date of Agreement, Date of First Payment | Today for a new one. "Please enter valid dates." |
| Monthly Payment | "Please enter a valid monthly payment." |
| APR, "(for example 0 or 18)" | "Please enter a valid annual percentage rate (APR)." |
| Note | As long as the column takes |
| Delete | "Are you sure you would like to delete this installment plan?" |

**Enter Amount** (`FormAmountEdit.cs`): one labeled field, filled in and selected, OK. It checks nothing. Used here for CareCredit, and by other places.

**Select Procedure** (`FormProcSelect.cs`), a picker; called "Select Account Entries" where adjustments are shown too

| | |
|---|---|
| Columns | Date (centered), Prov, Code, Tooth (not for a medical practice or clinic), Description, then **Amt**, or **Amt Orig** and **Amt End** |
| Rows | The patient's completed procedures, and planned ones ("(TP) " before the description) with the preference `PrePayAllowedForTpProcs` and when the caller wants them; adjustments above 0 that belong to no procedure, when the caller wants them. With credits counted, those with nothing left are out |
| Credit Filter | "Only allocated credits", "Include all credits" (at first when the preference `RigorousAdjustments` is not to enforce), "Exclude all credits". Not in the simple form, which always excludes all |
| Breakdown of the selected | Amt Original, Positive Adjs, Negative Adjs, PayPlan Prod, PaySplits, Ins Ests, Ins Payments, WriteOffs, WriteOff Ests, Current Splits, Amt End |
| Line on top, when the caller wants it | That the patient has unallocated unearned income, and to select procedures |
| Choosing | One or several, as the caller says. Double click or OK. "Please select an item first." |
| Source | `getAccountCharges`. *Not read for this file:* how the splits of a payment that isn't saved yet are put on (`AccountChargeRows.GetEntriesToSelect`); it belongs to `payment` |

## 3. What it saves

After each save the page is read again: the save asks for it with `Openpms-Screen: getAccountModule` and shows what comes back. "Key" is an `Idempotency-Key`. Audit lines are written by the API.

| Action | Record | Audit line | Operation | Also |
|---|---|---|---|---|
| Fam Urgent Fin Note | `patient.FamFinUrgNote` of the guarantor | As a change of a patient | `updatePatient`, `If-Match` | When the field is left, the patient changes or the page closes |
| Family Financial Notes | `patientnote.FamFinancial` | | `setPatientNoteFamilyFinancial`, `If-Match` | Same |
| Show Proc Breakdowns | `userodpref`, kind `AcctProcBreakdown`, Fkey 0; on without a row | None | `setUserOdPrefs`, Key | Read again with the part |
| Service Date View; its details | The same kind, Fkey 2 (off at first) and Fkey 1 (on at first) | None | `setUserOdPrefs` | |
| Show Automated Commlogs | `userodpref`, kind `ShowAutomatedCommlog`; on without a row | None | `setUserOdPrefs` | Shared with the chart and the appointment |
| Show Completed Pay Plans | Each person's own choice; the preference `AccountShowCompletedPaymentPlans` is the start value | None | `setUserOdPrefs`, with the kind of A1 | Question Q2 |
| Quick procedure | Completed procedures of today, 1 unit. Provider: the code's own, else the primary one. Clinic of the patient. The fee is the API's | `AccountProcsQuickAdd`: "The following procedures were added via the Quick Charge button from the Account module: *codes*" | `createProcedures`, `Source` `QuickCharge`, `EditedEntries` | The automation for a completed procedure |
| Sales tax as a procedure | One completed procedure | `AccountProcsQuickAdd` | `createProcedures`, `Source` `SalesTax`, `SalesTaxProcNums` | |
| Apply Sales Tax | An adjustment for each procedure, once | Of the adjustment | `createSalesTaxAdjustments`, Key | `Skipped` |
| New claim | Which and when: 2.3, New Claim, 10 | Of the claim | `createClaimsFromProcedures`; Cancel takes the claim back with `cancelNewClaim`, `If-Match` | Further claims (held for a seat date) open one after the other. Unearned, below, before the secondary and tertiary |
| Installment plan | `installmentplan` | `PayPlanEdit`: amount, dates, rate; of the note only that it changed | `createInstallmentPlan`, `updateInstallmentPlan`, `deleteInstallmentPlan` | 409 when the family has one |
| Statements | Statement, its PDF among the images, then the PDF is shown | Printing: `logPrinting` | `createStatement`, `createStatementInvoice` or `createLimitedStatement`; `createStatementDocument`; `getStatementPdf`; take back `deleteStatements` with `Documents` `Cancelled` | New ones get `IsServiceDateView` while that view is shown |
| Delete Charge | Charges without payments | Of the charge | `deletePayPlanCharges`, Key | What stays is named |
| Ortho overrides | `patientnote.OrthoMonthsTreatOverride`, `DateOrthoPlacementOverride`. **Default** of the months writes today's default number; **Default** of the date takes the override away | | `updatePatientNote`, `If-Match` | |
| Make Active | The ortho case; the others go inactive | Of the case | `activateOrthoCase`, Key | `Warnings` |
| Agency after a payment plan | Suspended, `SS`; billing type of the family | `PatientBillingEdit` | `updateTransworldAccountStatus`, `Source` `AccountModule` | |

**Unearned after a new claim** (`ClaimL.cs:415`): with the preference `ShowAllocateUnearnedPaymentPrompt`, Unearned above 0 and a patient portion of the claim above 0, Select Account Entries opens, then `payment`
as a transfer. Once, for the first claim that was saved, and **before** New Claim makes the secondary and tertiary; they are made also when this is canceled.

**Card numbers in the two notes** are masked before saving (`TypedNotes.cs:44`): what was typed is replaced in the field by what is stored.

**Two people change the same**

| | |
|---|---|
| A note (412) | "Somebody else changed this while it was open here. Stored now:" *text* "You entered:" *text* "Replace it with what you entered?" Yes saves over it. No: nothing is saved, and the typed text stays in the field as unsaved |
| A note that can't be saved and has no field any more | Its text is shown to be copied: "This note was not saved:" |
| An emptied note | Is saved as empty, like any other change |
| No answer to a money save | What makes something new: the page is closed until an answer is there, and **Save again** sends that very save with its key ([design.md](../design.md#7-two-people-one-record)). With a version: `save_in_doubt` is shown and never repeated by the page |
| Somebody else works on the account | An event of `x-changed-by` reads the page again. Selection, scroll position and typed notes stay |

## 4. What one can do

### 4.1 Selecting

| Click on | Also selects (`:486`) |
|---|---|
| A claim or an insurance payment | All rows of the claim, and its procedures (`ProcNums`) |
| A payment | The other rows of the same payment, its procedures (`ProcNums`) and adjustments (`AdjNums`); no other payment (Tables `:67`) |
| An adjustment of a procedure | The procedure |
| A charge or credit of a payment plan | Its procedure or adjustment; and the plan in Payment Plans |
| A lab fee (Canada) | Its procedure and the other lab fees of it; a procedure its lab fees |

Several rows: as in every grid. A click in the ledger takes the selection in Payment Plans away first. *Not sure:* how this goes together with `Ctrl`+click; the Windows grid adds to what is selected.

### 4.2 What a selection means

| Button | Nothing selected | Selected |
|---|---|---|
| Payment | | Paid first (2.3) |
| Adjustment | For the patient | Procedures only: one, or several at once |
| New Claim (off with Entire Family) | Every shown procedure of the patient with a charge that isn't 0, no lab, that primary or secondary insurance still needs | Those procedures, also with no charge |
| Medical (off with Entire Family) | Every shown procedure of the patient with a fee and a medical code that the medical insurance still needs | Those procedures |
| Primary, Secondary, Other (off with Entire Family) | Refused | Those procedures |
| Apply Sales Tax, Sales Tax | Refused | Procedures; the rest passed over |
| Invoice | Today's of the patient; with super billing a picker (2.3) | Those |
| Limited | Today's procedures of the patient | Those, without claims |
| Limited (Custom) | The same, chosen in `statement` already | Those, chosen in `statement` already |
| Refund | Off | Exactly one payment; other rows don't matter |
| Edit Charge | Off | One row, a plan's charge, not "Down Payment" |
| Delete Charge | Off | At least one plan's charge; the rest passed over |
| Attachments of a claim | Off | Exactly one claim. Select, Paste and View open the claim with its attachments: with the pictures of Imaging, with what was copied, or with what is there. Further conditions are said on the claim |
| Program links | | The selected procedures go along |

### 4.3 Opening, by double click or Enter

| Row | Opens | Parameters, afterwards |
|---|---|---|
| Procedure | `procedure` | Number |
| Adjustment | `adjustment` | Number |
| Payment | `payment` | Number |
| Claim, insurance payment | `claim` | `ClaimNum`; needs `ClaimView` |
| Statement | [`statement`](statement.md) | Number |
| Payment plan, any row | [`payment-plan`](payment-plan.md) | Number; may lead to another patient |
| Payment Plans grid | `payment-plan`; an installment plan its panel here | `:873` |
| Repeat Charges | `repeat-charge` | `:917` |
| Hidden Splits | `payment` | `:925` |
| Communications Log | Commlog, e-mail, questionnaire or sheet | `:769` |
| Ortho Cases | `ortho-case` | `:823` |
| Auto Ortho, a plan's row | Ortho Patient Setup, a panel: fee and next claim (`updatePatPlan`) | Only InitialPlusPeriodic (`:744`) |
| Patient Information | A patient field in place; else the patient in `family` | `:830` |

When a panel saved, the page shows the save's answer. When it closed without saving, nothing happens.

### 4.4 Keys

The module has no keys of its own but Enter in the field of Quick Procs. In the web app those of [the grid](../ui.md#lists-and-tables) and of [the app](../ui.md#keyboard).

## 5. Operations

All names were looked up in the specification.

### 5.1 Reads

| Operation | For | Of it |
|---|---|---|
| `getAccountModule` | The page | 1.1. `ETags` has the `If-Match` for `patients`, `patientnotes`, `patfields`. Kept with its `ETag` and asked with `If-None-Match`; `Openpms-Background` when nobody asked. The reading is entered as an opening |
| `getReferenceData` | Names, colors, menus | `Defs` (`AccountColors`, `AdjTypes`, `PaymentTypes`, `PaySplitUnearnedType`, `CommLogTypes`, `BillingTypes`, `AccountQuickCharge`, `MiscColors`, `PayPlanCategories`), `DisplayFields`, `ProcedureCodes`, `Providers`, `Clinics`, `Carriers`, `Prefs`, `UserOdPrefs`, `PatFieldDefs`, `FieldDefLinks`, `Programs`, `ProgramProperties`, `ToolButItems`, `QuickPasteCats`, `QuickPasteNotes`, `Clearinghouses` |
| `getAccountCharges` | Select Procedure | `Planned`, `ExceptPayNum`, `Unattached` |
| `listInstallmentPlans` | Whether the family has one | `PatNum` of the guarantor. `PayPlans` shows it too |
| `getInstallmentPlan` | The panel; its `ETag` | |
| `getNewAdjustmentEdit` | `IsGuarantorInCollections`, before the questions about the agency | The panels' own reads have it as well |
| `getStatementPdf`, `previewStatementEmail` | Showing and mailing a statement | |
| `getPatientForProgramLink` | A program link | |

### 5.2 Saves of this place

| Operation | Permission in the specification | Sent with |
|---|---|---|
| `updatePatient` | `AccountModule` for `FamFinUrgNote` | `If-Match` |
| `updatePatientNote` | `AccountModule` for `FamFinancial` (A4) and the two ortho fields | `If-Match` |
| `updatePatField`, `createPatField`, `deletePatField` | By the field | `If-Match`; `Idempotency-Key` |
| `setUserOdPrefs` | For one's own settings | `Idempotency-Key`, `Openpms-Background` |
| `createProcedures` | `AccountProcsQuickAdd` with these sources, and those of a completed procedure | `Idempotency-Key` |
| `createSalesTaxAdjustments` | `AccountModule` | `Idempotency-Key` |
| `createClaimsFromProcedures` | `ClaimView` | `Idempotency-Key`; `Source` `Account`. New Claim: `ClaimType` `P`, `Step` `Lead`, then, after the claim was saved and the question about Unearned, `Step` `Others` with `LeadClaimNum`, only for a patient with a secondary or tertiary plan, not in Canada. Primary: `P`, `Lead`, `PickMedicalClaim` false. Secondary `S`, Medical `Med`, Other `Other` with `PlanNum`, `InsSubNum`, `PatRelat` |
| `cancelNewClaim` | `ClaimView` | `If-Match`, `Idempotency-Key` |
| `createInstallmentPlan` | `AccountModule` | `Idempotency-Key` |
| `updateInstallmentPlan` | `AccountModule` | `If-Match`, `Idempotency-Key` |
| `deleteInstallmentPlan` | `AccountModule` | `If-Match` |
| `createStatement`, `createStatementDocument`, `deleteStatements` | `AccountModule` or `Billing` | `Idempotency-Key` |
| `createStatementInvoice`, `createLimitedStatement` | `AccountModule` | `Idempotency-Key` |
| `deletePayPlanCharges` | `PayPlanEdit` | `Idempotency-Key` |
| `activateOrthoCase` | `AccountModule` | `Idempotency-Key` |
| `updateTransworldAccountStatus` | `Billing` or `PayPlanEdit` | `Idempotency-Key` |
| `logPrinting` | | After printing |

`updateAccountAging` isn't needed: the screen's figures are worked out for each answer. Of other places, opened from here: `savePayment`, `refundPayment`, `createAdjustment`, `createAdjustments`, `updatePayPlanCharge`, `saveRepeatCharge`, `saveOrthoCase`,
`updatePatPlan`, `openCareCreditPage`.

### 5.3 What is missing

In the order of preference of [CLAUDE.md](../../CLAUDE.md). Nothing here needs a new operation.

| | Missing | There is | Proposed | Kind | Phase |
|---|---|---|---|---|---|
| A1 | Options of this page for a person: Show Family Comm Entries, Hide Inactive Ortho Cases, folded sections, Show Completed Pay Plans (Q2) | `setUserOdPrefs` has no kind that fits | Nothing of its own: the kind that is asked for as G1 in [the list](../parity.md#operations-that-are-missing) | A value, already asked for | 1 |
| A2 | The account in the answer of a save of a plan's ortho fee and next claim date | `updatePatPlan` answers only with `getFamilyModule` as its screen | `getAccountModule` among its screens. Until then a second read | A screen of an existing one | 5 |
| A3 | An `If-Match` for that save | `ETags` of `getAccountModule` has no `patplans`, and `listPatPlans` and `getPatPlan` ask for `FamilyModule`, `ClaimView` or `TPModule` | `patplans` among the resources in `ETags`, with the part `Insurance` | A value | 5 |
| A4 | The permission of the two notes | `updatePatient`, `updatePatientNote` | `AccountModule` for both, with the API's version after 1.0.0 | A rule of an existing one | 2 |

## 6. The page

The address carries the view: `/patients/912/account?family=1&from=2027-01-01&to=2027-01-31&claim=4471`. `claim` selects the claim's rows once the page is there (`:2870`).

```
+ Patient (shared) ---------------------------------------------------------------------------+
| Account                            [New Claim|v]  [Statement|v]  [Take payment|v]  [...]   |
+--------------------------------------------------------------------------------------------+
| =Est Bal $ | Total | -InsEst | Pat Est Bal | Unearned | Ins Rem      | Family Aging, by age |
+--------------------------------------------------------------------------+-----------------+
| (bar: incomplete procedures on claims, above the balances)               | Patients        |
| Patient Account  [All Charges Payments Claims Statements] [days] [...]   |  Entire Family  |
|  the entries, at their end; a claim opens to its procedures              | Notes           |
| Hidden Splits       (only if any)                                        |  Fam Urgent ... |
| Repeat Charges      [+ Add]                                              |  Family Fin...  |
| Payment Plans       [ ] Show Completed Pay Plans  [+ Add]                | Patient Inform. |
| Auto Ortho, Ortho Cases   (for those who have them)                      |                 |
| Communications Log  [ ] Family  [x] Automated   [+ Commlog]              |                 |
+--------------------------------------------------------------------------+-----------------+
```

- **Buttons.** New Claim, Statement and Take payment, each with its menu beside it. All else stands under **...** in the order of the Windows app, the program links too. What one
  may not do is no button and stands there with the name of the permission.
- **Every list is a card.** The page scrolls; only the entries and the Communications Log scroll by themselves. The cards at the right stay in view; on a narrow
  page (a tablet held upright, a panel beside it) they stand below the lists.
- **A claim opens in the list** by its arrow or the right arrow key: Code, Tth, Description, Fee, Billed to Ins, Deduct, Ins Est, Ins Pay, Write-off and Pat Resp of each procedure, as
  `getClaimEdit` has them when it is opened, with the stored totals. Pat Resp is the window's: the fee less what insurance paid and wrote off. It needs `ClaimView`.
- **The days** stand on one button, which opens the two dates and Today, Last 45 Days, Last 90 Days, All Dates.
- **Colors.** The practice's color of a kind of entry (`AccountColors`), of a commlog's type and of insurance in Auto Ortho is a strip at the left of the row; the letters keep the
  color of the page. Of the app's own: red and bold is what is due, or a plan at the wrong patient; amber is what waits (Unearned, hidden splits, a plan that charged more than it may,
  which also says so); gray is closed. A claim has a dot before its state: green received, blue sent, amber waiting, red failed.
- **Patient** is a column of the entries only where there is an entry of somebody else. On a tablet held upright the name stands below the description instead, and
  Prov is left out, so that the balance stays in view; both columns can be shown there too. The same holds for the Service Date View with its InsBal and AcctBal.
  A column that the practice made narrower than a day, a code or an amount needs here gets that much room, and one with longer amounts as much as the longest needs.
- **Auto Ortho and Ortho Cases** show for a patient who has something in them, when the practice uses them. For the others **... > Ortho** shows them.
- **Dialog:** the questions of 2.3. A payment opens on [its own page](payment.md). **Panel beside the page:** adjustment, statement, installment plan, commlog; the page then divides itself by the room that is left.
  **Picker:** Select Procedure.
- **Deleting** goes with the version that the question was asked about. Where the API takes none, for statements, a plan's charges and the release of a claim, the page compares before it sends.
- **A note is saved when its field is left**, or with **Save**, and **Cancel** leaves it as it was. Before that the page reads what is stored: another text than the one that somebody began with is shown, and only **Save mine** puts one's own in its place. What is typed is kept as text until then ([design.md](../design.md#3-sign-in-and-sessions)). It never stands in the browser's storage.

| Phase | What |
|---|---|
| 1, reading | 1.1 to 1.6, the date filter, family and super family, the options, selecting with its linked rows, opening what has a place by then; program links that only open something |
| 2 | Notes, patient fields, Payment, Adjustment, Apply Sales Tax, Refund, New Claim, Quick Procs, Installment Plan, Statement and its menu, Hidden Splits' payments |
| 5 | Payment Plan, Edit and Delete Charge, Repeating Charge, Credit Card Manage, Income Transfer, CareCredit, ortho cases and Auto Ortho's saves, Service Date View, attachments of claims as the plan has them |

Until its phase a button stands in its place and says that it comes later.

**Built:** all of it.

**An old questionnaire** of the Communications Log (`questionnaire/Questionnaire.tsx`, after `FormFormPatEdit`) opens as a panel with its day, its questions and the answers (`getFormPat`). An answer is changed by itself, with a double click or its button: it is read anew (`getQuestion`) and goes with its version (`updateQuestion`). **Delete** asks, and deletes it with its answers (`deleteFormPat`). Other modules open the same panel by `openPanel("questionnaire", { FormPatNum })`.

## 7. Where each old function went

"Same" is the same place with the same name.

| | In the Windows app | In the web app |
|---|---|---|
| 1 | Payment | Same: [the page Payment](payment.md), for what is selected |
| 2 | Payment > Allocate Unearned | Same: Payment menu, `payment` |
| 3 | Payment > Income Transfer (preference `ShowIncomeTransferManager`) | Same: Payment menu, `income-transfer` |
| 4 | Payment > Get CareCredit Self-Service Link (program link on) | Same: Payment menu, `card-entry` |
| 5 | Adjustment | Same: panel `adjustment` |
| 6 | Adjustment > Apply Sales Tax | Same: Adjustment menu |
| 7 | Adjustment > Add Multiple | Same: Adjustment menu |
| 8 | New Claim | Same: opens the page `claim` as new. Off, with its menu, while Entire Family is chosen |
| 9 | New Claim > Primary | Same: the primary alone |
| 10 | New Claim > Secondary | Same: the secondary alone |
| 11 | New Claim > Medical | Same |
| 12 | New Claim > Other | Same; plan and relationship as a picker in `claim` |
| 13 | Payment Plan (the button opens its menu) | Same |
| 14 | Payment Plan > Payment Plan | Same: `payment-plan` |
| 15 | Payment Plan > Insurance Payment Plan | Same: `payment-plan` |
| 16 | Installment Plan (a button) | **...** > Installment Plan, or Add at Payment Plans: a panel here. A row of the list opens it again |
| 17 | Quick Procs, a code typed in | **...** > Quick Procs: a panel with the field (Enter adds) and the practice's entries |
| 18 | Quick Procs menu, the practice's entries | Same |
| 19 | Quick Procs > Sales Tax (preference `SalesTaxProcCode`) | Same |
| 20 | "No quick charge procedures defined..." | Same: a line in the empty menu, with a link to the setup |
| 21 | Repeating Charge (preference `EasyHideRepeatCharges` off) | Same: `repeat-charge` |
| 22 | Repeating Charge menu: Standard Monthly, Email Monthly, Canada Monthly (`:2042` to `:2125`) | Gone; use Repeating Charge |
| 23 | Statement | Same: `statement` |
| 24 | Statement arrow: a window to choose the kind | Statement menu, each kind with its description |
| 25 | > Walkout | Statement menu |
| 26 | > Email | Statement menu |
| 27 | > Receipt | Statement menu |
| 28 | > Invoice | Statement menu; also right click |
| 29 | > Limited | Statement menu; also right click |
| 30 | > Limited (Custom) | Statement menu |
| 31 | > More Options | Statement menu |
| 32 | > Service Date View Window | [`service-dates`](service-dates.md) in a tab of its own |
| 33 | Buttons of program links | **...** One with a web address opens in a tab of its own, for this patient; a program says that it opens only from the Windows app (Q4) |
| 34 | Right click: Add Adjustment | Same: right click or **...** of a procedure |
| 35 | Right click: Refund | Same: of a payment |
| 36 | Refund (work not performed) | In `payment` |
| 37 | Right click: Edit Charge | Same: a panel, as in `payment-plan` |
| 38 | Right click: Delete Charge | Same |
| 39 | Right click: Snip Attachment for DentalXChange | Windows cuts it out with Windows+Shift+S, then Paste Attachment(s). The entry says so |
| 40 | Right click: Select Attachment for DentalXChange | **Select Attachment**: the claim's attachments open with the patient's images. It goes along when the claim is sent, to whichever clearinghouse ([claim](claim.md)) |
| 41 | Right click: Paste Attachment(s) for DentalXChange | **Paste Attachment(s)**: they open with what was copied |
| 42 | Right click: View Sent Attachments for DentalXChange | **View Attachments**: they open with what goes along or went. What DentalXChange says of them is in the Windows app |
| 43 | Right click: Service Date View | Same, and the button Service Date View above the entries; there Transaction View leads back |
| 44 | Right click: Service Date View Window | As 32 |
| 45 | Right click: Copy Cell Text, Copy Rows, links in the text | The grid: `Ctrl+C`, its menu, links |
| 46 | Click on a row, with its linked rows | Same (4.1) |
| 47 | Double click in the ledger | Same, also Enter (4.3) |
| 48 | Click on a member | Selects that patient: another address |
| 49 | Click on Entire Family | `family=1` |
| 50 | Show SuperFamily; click on a family | A box in Patients |
| 51 | Credit Card Manage | **Cards** in the right column: `cards` |
| 52 | Service Date View / Transaction View (the button) | As 43 |
| 53 | Start Date, End Date | Date filter |
| 54 | Refresh | The page updates by itself; the filter applies at once. `Ctrl+R` always reloads |
| 55 | Today | Date filter |
| 56 | Last 45 Days | Date filter |
| 57 | Last 90 Days | Date filter |
| 58 | All Dates | Date filter |
| 59 | Show Proc Breakdowns | **...** of the ledger |
| 60 | Show Family Comm Entries | Above the Communications Log. Starts from the preference `ShowAccountFamilyCommEntries` |
| 61 | Show Automated Commlogs | Same place |
| 62 | Show Completed Pay Plans | Above Payment Plans: Q2 |
| 63 | Service Date View details | In that view |
| 64 | Fam Urgent Fin Note | Right column, in place |
| 65 | Family Financial Notes | Right column, in place |
| 66 | Quick notes in both notes | Same, in the shared note field: **Insert**, Ctrl+Q, or `?` with an abbreviation |
| 67 | Hover on Unearned | Hover, click or Enter |
| 68 | Hover on InsEst | Same |
| 69 | Hover on Ins Rem | Same |
| 70 | Hover on DPlan Rem | Same |
| 71 | Click on Ins Rem (Canada): Insurance Remaining | `patient-insurance`: in Canada the amount is a link to it |
| 72 | Double click in Payment Plans | Same |
| 73 | Double click in Repeat Charges | Same |
| 74 | Double click in Communications Log | Same: a commlog and an e-mail beside the page, a sheet on its page |
| 75 | Double click in Patient Information | Patient field in place; else `family` |
| 76 | Tab Hidden Splits, double click | A list below the ledger, while there are some |
| 77 | Tab Ortho Cases, double click | A list below the ledger; opens `ortho-case` |
| 78 | Hide Inactive Ortho Cases | Above that list |
| 79 | Make Active | Above that list; comes with `ortho-case` |
| 80 | Add Ortho Case (off while one is active) | Above that list |
| 81 | Tab Auto Ortho, double click on a plan | A list below the ledger; opens the panel **Auto Ortho** |
| 82 | Ortho Placement Date: Default, Override | **...** of that list |
| 83 | Patient Ortho Months Treat: Default, Override | **...** of that list |
| 84 | Message about incomplete procedures on claims | A bar above the balances, as long as there are some |
| 85 | Popups of the patient | The patient bar |
| 86 | Jump to a claim from elsewhere (`:2870`) | `claim=` in the address |
| 87 | Go to the patient of a task (`:2392`) | The task's link to the patient |
| 88 | Enter Amount | Small dialog, shared |
| 89 | Select Procedure | Picker, shared |
| 90 | Panel "TOTAL Owed w/ Plan:" | Gone |
| 91 | Plug-ins that hook into the module | Gone, by [decision](../decisions.md) |

## 8. Cases for the tests

Made-up people: Anna Sample (1, guarantor), Ben Sample (2), Cara Sample (3, merged, balance 0). Carrier "Example Dental". Codes `EX001`, `EX002`.

| | Given | Must appear |
|---|---|---|
| 1 | On one day a procedure 100.00 (tooth 3), an adjustment −10.00 attached to it, a payment 40.00 by check 77, a claim, a statement | In this order; balances 100.00, 90.00, 50.00, blank, blank; one line under the last row |
| 2 | The same with breakdowns | Under the procedure "Pat Paid: $40.00, Adj: -$10.00, …"; nothing "Pat Paid" on the adjustment |
| 3 | An adjustment of no procedure, 20.00, 5.00 paid on it | "Pat Paid: $5.00" on it, charge 20.00 |
| 4 | Payment of 100.00 by Anna, 60.00 of it for Ben; Ben is open | "… $100.00 (Paid by Anna) (split)", credit 60.00 |
| 5 | Payment split wholly to another family | "(split to another family)", credit 0.00, not "(Attached to payment plan)" |
| 6 | Transfer with the note "moved" | Code "Txfr", only "moved" |
| 7 | Payment amounts 55.10 and 142.20 in one row of 197.30 | No "(split)" |
| 8 | Claim `S`, estimate 80.00, no delivery | "Pri Claim $100.00 Example Dental", "Sent", "Estimated Payment Pending: $80.00", "Est. Patient Portion:" |
| 9 | The same with `BalancesDontSubtractIns` on | Neither of the last two; the strip has "Balance", "Ins Pending", "After Ins" |
| 10 | Claim `S`, 30.00 paid of 80.00 | "Remaining Est. Payment Pending: $50.00", "Payment: $30.00" |
| 11 | Claim `R`, nothing paid, no date | The strip has color [8]; "Received (no date)", "NO PAYMENT" |
| 12 | Claim `S`, each delivery of 1.4; then `W` | Each line of the table; `W` with `IsRetried` stays "Waiting to Send" |
| 13 | Capitation claim | "Cap Claim", no estimate, no "NO PAYMENT"; no "Pat Port: " in the procedure |
| 14 | Insurance payment not finalized, with a write-off and the practice's word "Discount" | "Payment: …", "Discount: …", "PAYMENT NEEDS TO BE FINALIZED" |
| 15 | Plan of Ben with Anna as guarantor, Anna is open | Row with Patient "Ben", on Anna's balance |
| 16 | Start date after the first entries | "Balance Forward" first. Without entries in the time and 0: no row |
| 17 | "13/45/2027" as start date, a good end date | All dates |
| 18 | 1,500 entries | The newest at once, the title's addition, the older ones added above without the list jumping |
| 19 | The family | Cara isn't listed; she is when she is the selected one. Entire Family is the sum, "Pat Est Bal" blank |
| 20 | Unearned 25.00, 25.00 of a hidden type besides | "Unearned 25.00" in amber; Hidden Splits says "Payments Hidden on Account and Reports" |
| 21 | Closed plan with balance 0; another with 5.00 | Only the second, gray, "Closed". Ticked: both |
| 22 | Installment plan on Ben | "Invalid Guarantor" |
| 23 | Automated commlog with three lines | The first and "(...)"; gone without the box |
| 24 | Nothing selected, New Claim; procedures: one with 0.00, one billed already, one unsent | Only the third goes along. The one with 0.00 goes along when it is selected. The same with Primary: "Please select procedures first." |
| 25 | A payment selected, New Claim | "You can only select procedures." Nothing is sent |
| 26 | Question `zero_fee_procedures` | Asked; No makes no claim; Yes sends the same request with the answer |
| 27 | New claim canceled | No claim left, the ledger as before |
| 28 | Click on a claim | Its insurance payment and its procedures are selected |
| 29 | Invoice, nothing selected, two procedures of today, one on an invoice | One goes along |
| 30 | Statement canceled while it is drawn | No statement left; if it can't be deleted, the words of 2.3 |
| 31 | Note changed by somebody else meanwhile | The question with both texts; No keeps the typed text in the field |
| 32 | Note typed, connection gone, patient changed | The text isn't lost |
| 33 | Somebody without `ClaimView` | New Claim names the permission; a double click on a claim too; no delivery line |
| 34 | Second installment plan | "Family already has an installment plan."; a 409 shows the same |
| 35 | Quick entry with two codes, one in a hidden category | The message names it; nothing is added |
| 36 | Sales tax for two procedures, one taxed already | One adjustment; the message names the other |
| 37 | The whole page by keyboard; axe | Hover contents open with Enter; nothing found |
| 38 | Entire Family chosen; then Ben | New Claim and its menu are off; on again |
| 39 | New Claim, patient with a primary and a secondary plan, Unearned 50.00, patient portion 20.00 | The primary `W` opens; OK; Select Account Entries; only after it the secondary `H`. The first claim canceled: no secondary, no question |
| 40 | The same patient, one procedure selected, menu Secondary | One claim, the secondary, `W` of today; no other |
| 41 | New Claim while older entries are loading | Nothing selected: it waits. A procedure selected: it goes on at once |
| 42 | Statement (the button), no start date, `BillingDefaultsLastDays` 45; then 0; then with a start date | From 45 days ago; everything; from the start date |
| 43 | The same with `BillingShowTransSinceBalZero` on, family's balance 80.00; then 0.00 | `IsSinceBalZero`, no `DateRangeFrom`; then as case 42 |
| 44 | `BillingDefaultsIntermingle` on, `IntermingleFamilyDefault` off | The button: `Intermingled`. Walkout, Receipt, Email, More Options: not; Walkout and Receipt with `SinglePatient` |
| 45 | Ben is open: Statement, Email; Walkout, Receipt, More Options | Anna's; Ben's |
| 46 | Entire Family, Anna is open, two rows of Ben selected, Limited | Ben's statement. With a row of Anna too: the guarantor's |
| 47 | A procedure and a claim selected, Limited | Made without the claim. With a statement selected: "You can only select procedures, adjustments, payments, or claims.", and nothing is selected any more |
| 48 | Adjustment dated tomorrow selected, Invoice | "Adjustments cannot be made for future dates"; with `FutureTransDatesAllowed` on it goes along |
| 49 | Insurance Payment Plan, balance 300.00, insurance estimate 200.00 | Total 300.00 |
| 50 | Click on one of two payments for the same procedure | Its rows and the procedure, not the other payment |
| 51 | Super family: head Zoe Sample, guarantors Carl, Bea, and Abe (inactive) | Zoe, Bea, Carl, Abe |
| 52 | Repeat charges `EX001` from 3/1/2027 and `EX002` from 2/1/2027 | `EX002` first |
| 53 | Insurance payment with `Overpaid` −12.5; a balance of 1234.5 in Patients | "Insurance Overpayment: -12.50"; "1234.50" |

## 9. Questions

Decided on 2026-12-31, except Q2, which is the owner's. There is no Q5 or Q6.

| | Question | Answer |
|---|---|---|
| Q1 | The permission of the two notes | `AccountModule` for both, with the API's version after 1.0.0 (A4) |
| Q2 | **Show Completed Pay Plans:** whose choice is it? | **Open.** Recommended: each person's own; the preference is the start value |
| Q3 | **Amount asked before the payment:** the Windows app always asks "Please enter an amount: " before the window. The page has the amount as its first field. Leave the question out? | Yes; "Prefer this patient" is a choice on the page |
| Q4 | **Program links:** some start a program on the computer or write a file for it. Which run in a browser, and what do the others show? No document says it yet | Those with a web address run; the others say "Opens only from the Windows app" |
| Q7 | **Columns:** the practice's display fields say which columns there are, [ui.md](../ui.md#lists-and-tables) lets each person change them. Which goes first? | The practice's columns are the start; a person's widths and hidden columns on top; the order can't be sorted |
| Q8 | **The new claim is there before it is saved**, and Cancel takes it back. In a browser a tab can be closed without Cancel. Does it stay then? | It stays, marked "Waiting to Send" as any other, and the page asks before it closes |
| Q9 | The box **Show SuperFamily** always counts as the whole family. Shall a click on a family open its guarantor, as there? | As there |
