# Family

Id `family`, address `/patients/{PatNum}/family`, phase 1 to 2, size L. Steps 1 to 3 of [the order of work](../plan.md). Parts and words as in [ui.md](../ui.md).

Read from the Windows app at 87620d5e0d (1.0.4); the line numbers are those of 08423b383. Sources are written as **CF** = `OpenPmsDental/Main Modules/ControlFamily.cs`, **CF.Reads**, **CF.Routed** = its parts of the same name, with the line.
Where the Windows app has an older way (straight to the database) and one through the API, the one through the API is described.

Where the web app does something else, the text says what the web app does; "question n" is the one in part 9. Other places are named by their Id: what happens inside them stands in their own file.

## 1. What it shows

### Opening and states

| Situation | What appears | Source |
| --- | --- | --- |
| No patient chosen | Empty grids, every button off | CF 695, 3104 |
| Loading | "Loading..." | CF.Reads |
| No answer | "The patient cannot be shown now.", the reason, "Open PMS keeps trying. The patient shows here as soon as there is an answer." Tries again by itself | CF.Reads |
| 404, or the patient has the status Deleted | "Selected patient has been deleted by another workstation." The patient leaves the recent list; nobody is selected | CF.Reads `PatientIsGone` |
| 403 `patient_archived` (archived patient, no `ArchivedPatientSelect`) | Nobody is selected; the message names the missing permission (question 11) | CF.Reads |
| Without `FamilyModule` | The module doesn't open; the refusal names the permission. Nothing of the patient is asked for | `FormOpenDental.cs` `IsModuleAuthorized` |
| An HL7 interface whose `ShowDemographics` is `Hide`, or eClinicalWorks in tight mode | A different, reduced module: only the patient's fee schedule (question 2). Here the page shows all it has, and what can't be changed in the Windows app then is off, each with "Patients come from the other program.": Add, Delete, Clones, Set Guarantor, Move to another family, Add, Remove and Disband of a super family, Discount Plan and dropping it, Add insurance, what changes a coverage (Drop, its history, adjustments, the two "now" of Last verified, Review of pending insurance, Remove of one that was not finished), Open of Recall, and adding, editing and deleting payor types. What stands there stays readable, and Plans for Family, Insurance remaining, Changes of this coverage and Open plan still open; a plan that belongs to a patient's insurance is then shown without Save, and what payers have answered without Save and without asking anew. What the Windows app opens from elsewhere stays open from there: a plan from Lists > Insurance Plans, a plan and its benefits from Insurance Verification (`from=verification` in the address), recalls from Appointments and the recall list, payor types from the Chart. Edit patient and referrals stay, as the Windows app opens them from the Chart (`ControlChart.gridPtInfo_CellDoubleClick`), and popups, which it opens from the toolbar. In Edit patient the Fee Schedule can be chosen only where eClinicalWorks has "Patient Fee Schedules Set Manually" (`FeeSchedulesSetManually`), and the box that copies billing and providers is off where it would change another member's | `FormOpenDental.cs:4304` (`Hide`), `:4317` (tight mode), `User Controls/ContrFamilyEcw.cs` `RefreshModuleScreen` |
| Popups of the patient | Come with the same answer (`PopUps`); `popups` shows them | CF 695 |

After the patient is shown, two things are put right (CF.Reads `MendInsurance`), each tried once per patient shown:

| Found | Done | Message |
| --- | --- | --- |
| `InvalidPatPlans` has an item of this patient with `IsSubscriptionGone` false | `repairInsSubPlan` for it | None |
| A discount plan and insurance together | `dropDiscountPlanSub` with `ForInsurance`: every discount plan of the patient goes, and a subscriber note that isn't blank is always kept as a commlog, without a question | "Discount plan removed due to patient having both an insurance plan and a discount plan. If the patient should have a discount plan, please first remove all insurance plans before adding a discount plan." |

### Settings that decide what is there

| Setting | Effect |
| --- | --- |
| Preference `ShowFeatureSuperfamilies` | Super Family: grid (only when the patient is in one) and buttons |
| Preference `ShowFeaturePatientClone` | Patient Clones: grid (only with more than one) and buttons |
| Preference `CloneCreateSuperFamily` | Where a new clone goes: on, a family of its own in the original's super family; off, the original's family (part 3) |
| Preference `SuperFamNewPatAddIns` | The question about the super family guarantor's insurance (part 2) |
| Preference `EasyHideInsurance` | No Insurance grid, no Add Insurance, no Discount Plan |
| Preference `PatientSSNMasked`, permission `PatientSSNView` | SSN masked when the preference is on or the permission is missing |
| Preference `PatientDOBMasked`, permission `PatientDOBView` | The same for the birth date |
| Preference `EasyHideDentalSchools` | On: provider as "Abbr- Last, First"; off: "ProvNum- Last, First" |
| Preference `AtoZfolderUsed` = `InDatabase` | No picture |
| Preference `DisplayRenamedPatFields` | Also shows values of patient fields that have been renamed or hidden, as the setting says. On by default |
| Preference `SuperFamSortStrategy` | Order of the Super Family grid |
| Preferences `RecallTypeSpecialProphy`, `RecallTypeSpecialPerio` | The recall types behind "Recall Due" |
| Clinics on | Column Clinic in Patient Clones; program links hidden for a clinic |
| Display fields `PatientInformation`, `FamilyRecallGrid`, `SuperFamilyGridCols` | Which rows or columns, their order, label and width. Without an own list: the defaults below |
| Definitions `MiscColors`, by place in the list (from 0): 0 `FamilyModuleCoverage`, 8 `FamilyModuleReferral`, 9 `FamilyModuleICE`, 10 `FamilyModPatRestrict` | Background colors named below |
| An HL7 definition switched on with `ShowDemographics` other than `ChangeAndAdd`, or, where no such definition is on, eClinicalWorks in tight or full mode | Add, Delete and all Clones buttons off. A definition that brings results of a laboratory doesn't count. The Windows app asks here for full mode alone, as in tight mode it shows the reduced module above, which has none of these buttons either. Select Patient, New and Add family go by the same rule (`app/otherProgram.ts`) |
| The CRM shown to this user | Button Communication |
| Workflow available | "Workflow history" in the menu of Patient Information |

### Patient picture

100 by 100, top left. Without one: "Patient Picture Unavailable". (CF 2963)

### Family Members

(CF 1309) Title "Family Members".

| Column | Width | Content |
| --- | --- | --- |
| Name | 140 | "Last, 'Preferred' First M" |
| Position | 65 | Name of the value |
| Gender | 55 | Name of the value |
| Status | 65 | Name of the value |
| Age | 45 | As in Patient Information |
| Recall Due | 80 | The earliest due date of the member's recalls of the prophy and the perio type (question 7). Before today: bold, `Firebrick` |

- Order: guarantor first, then by birth date (the order of the answer). The guarantor's row is bold. The shown patient is the selected row.
- Left out: members who were merged into another patient (`IsMerged`), unless it is the shown patient; deleted members.

### Recall

(CF 1599) Title "Recall". Only this patient's recalls. Rows don't wrap.

| Column (`FamilyRecallGrid`) | Width | By default | Content |
| --- | --- | --- | --- |
| Type | 90 | Yes | Recall type |
| Due Date | 80 | Yes | Before today: bold, `Firebrick` |
| Sched Date | 80 | Yes | |
| Notes | 255, takes the rest | Yes | See below |
| Previous Date | 90 | No | |
| Interval | 80 | No | "6m1d" (y, m, w, d) |

- Dates before 1880 are blank in the date columns; the previous date inside the notes counts from 1801 on. If Notes isn't shown, the last column takes the rest.
- Notes, in this order, joined with ", ":
  1. "Time Pattern Override: " and the pattern.
  2. "Disabled". With a previous date also ". Previous: " and the date; with an interval that isn't zero also ". (Due): " and previous date plus interval.
  3. "Disabled until " and the date; "Disabled until balance " and the amount.
  4. The status (definitions `RecallUnschedStatus`).
  5. The note.

### Patient Information

(CF 779) Title "Patient Information". Two columns without headings, 100 and 150. No row is selected.

The first row is always **Patient Num** with the number, bold. Then one row for each display field of `PatientInformation`, in the order of its list. The label is the field's Description, else its internal name.
"Chart Num" is never shown, even if it is in the list. A field the program doesn't know shows its label alone.

Default list, in order: Last, First, Middle, Preferred, Preferred Pronoun, Title, Salutation, Status, Gender, Position, Birthdate, Age, SS#, Address, Address2, City, State, Zip, Hm Phone, Wk Phone, Wireless Ph, E-mail,
Contact Method, ABC0, Billing Type, Primary Provider, Sec. Provider, Payor Types, Language, Referrals, Addr/Ph Note, PatFields, Pat Restrictions, ICE Name, ICE Phone.

Also available: Chart Num, Ward, AdmitDate, DischargeDate, Clinic, ResponsParty, Guardians, Arrive Early, Super Head.

Labels without an own Description change with the region: SS# is "SIN" in Canada and blank in Great Britain; State is "Province" in Canada and blank in Great Britain; Zip is "Postal Code" and "Postcode".

| Field | Content and look |
| --- | --- |
| Last, First, Middle, Preferred, Title, Salutation, Address2, City, State, Zip, Ward, Language as stored | Plain |
| Address | Bold |
| Preferred Pronoun | From `PatientNote` |
| Status | The whole row's text is red for Deceased |
| Gender | Blank for Unknown |
| Birthdate | Masked: "xx/xx/xxxx", also when the answer leaves it out but has an age. Blank before 1880 |
| Age | Under 18: "7y 3m". From 18: years alone. For a deceased patient the age at death |
| SS# | Masked: all but the last four. In the US xxx-xx-1234 |
| Hm Phone | Bold when the preferred contact method is home phone or none |
| Wk Phone, Wireless Ph, E-mail | Bold when it is the preferred contact method |
| Contact Method | Bold for DoNotCall and SeeNotes |
| ABC0 | Credit type |
| Billing Type | Name; " (hidden)" after it when the definition is hidden |
| Primary Provider, Sec. Provider | "Abbr- Last, First", " (hidden)" when hidden; "None" when there is none |
| Payor Types | "code - description" of the entry that started last; blank without one |
| Language | Display name of a three-letter code, else the stored text |
| Referrals | See below. Background `FamilyModuleReferral` |
| Addr/Ph Note | Red and bold when not empty |
| PatFields | See below |
| Pat Restrictions | "None", or one row for each, for example "Appointment Scheduling", background `FamilyModPatRestrict` |
| ICE Name, ICE Phone | From `PatientNote`. Background `FamilyModuleICE` |
| AdmitDate, DischargeDate | Blank before 1880 |
| Clinic | Abbreviation |
| ResponsParty | "Last, First"; blank when none. Background `FamilyModuleReferral` |
| Guardians | Only those marked as guardian: first name and the relationship's short form, joined with ",". Short forms: (m) mother, (d) father, (g) guardian; the others as `Guardians.GetGuardianRelationshipStr` |
| Arrive Early | Minutes; blank for 0 |
| Super Head | "Last, First (PatNum)"; blank when none |

**Referrals.** First custom ones, then those who referred the patient, then those the patient was referred to. Each referral source appears once for each of these kinds. Without any: one row, "None".

| Part | Content |
| --- | --- |
| Label | "Referred From", "Referred To"; custom: the field's Description, or "Referral" |
| Line 1 | "Last, First Middle, Title" |
| Line 2 | The source's phone |
| Line 3 | "Ref Note: " and the source's note, when it is to be shown |
| Line 4 | "Note: " and the note of this referral. For the source with the last name "Other" and no first name: ": " and the note on line 1 |

**Patient fields** (`OpenPmsDental/Logic/PatFieldL.cs`). One row for each definition that isn't hidden, isn't hidden at this place (`FieldDefLink` with `FieldDefType` Patient and `FieldLocation` Family) and isn't of the type `InCaseOfEmergency`.

| Type | Shown as |
| --- | --- |
| Checkbox | "X" for the value "1" (question 5) |
| Currency | In the currency's form |
| Text, date, pick list | As stored |
| Value of a field that has been renamed or hidden, or whose definition is gone, with `DisplayRenamedPatFields`; not one that is only hidden at this place | Below the others, text `DarkSlateGray` |

### Super Family

(CF 1832) Title "Super Family". One row for each family: its guarantor, and under the name, three spaces in, each other member who wasn't merged. The other members' names are cut at 40 characters, the last three of them "..."; the guarantor's never is.

| Column (`SuperFamilyGridCols`) | Width | By default | Content |
| --- | --- | --- | --- |
| Name | 280 | Yes | The head's name is bold, `OrangeRed` |
| Stmt | 50, centered | Yes | "X" when the family has super billing |
| A patient field | As set, centered | No | Of the guarantor. Heading: the override, else the description, else the internal name. Pick list: the abbreviation, else the value. Checkbox: "X" for the value "1". Currency in its form |

Order: the head's family, then all others, then those whose guarantor has the status Inactive. Only that status goes to the end: a guarantor who is non-patient, deceased or archived stands among the others. Inside each group by `SuperFamSortStrategy` (`NameAsc`, `NameDesc`, `PatNumAsc`, `PatNumDesc`). The shown patient's family is selected.

### Patient Clones

(CF 2805) Title "Patient Clones". The original comes first, its name bold and `OrangeRed`. Deleted ones are left out. The shown patient is selected.

| Column | Width | When |
| --- | --- | --- |
| Name | 150 | Always |
| Clinic | 80 | Clinics on |
| Specialty | Takes the rest | Always (definitions `ClinicSpecialty`) |

### Insurance Plans

(CF 2063) Title "Insurance Plans". The grid stands on its side: a column of labels (150) and one column for each plan (170), in the order of `Ordinal`. Nothing is selected. Without coverage it is empty.

Headings: blank; then "Primary", "Secondary", "Other" for dental plans, "Medical" for medical ones.

| Rows, in order | Content |
| --- | --- |
| Subscriber | "First 'Preferred' M Last" |
| Subscriber ID | |
| Rel'ship to Sub | Name of the value |
| Patient ID | |
| Pending | "X". Black line below |
| Employer, Carrier, Group Name | |
| Group Number | "Plan Number" in Canada |
| Type | "Category Percentage", "PPO Percentage", "PPO Fixed Benefit" (its copay fee schedule is of fixed benefits), "Medicaid or Flat Co-pay", "Capitation" |
| Fee Schedule | Black line below |
| Benefit Period | "Calendar Year", or "Service year begins: " and the month |
| Benefits | One row for each kind of benefit, see below |
| Ins Plan Note | Red, bold |
| Subscriber Note | Red, bold. Black line below |
| Insurance history | One row for each code group with `ShowInHistory`; for the group of four quadrants one each for UL, UR, LL, LR, label "group name quadrant". "Last date, the one before", or "No History" |

The first five rows have the background `FamilyModuleCoverage`.

**Benefits** (`Benefits.GetDisplayMatrix`, `Benefit.CompareTo`). Benefits of the same kind in several plans share a row.

- Order: coverage level, benefit type, order of the coverage category, order of the code group, procedure code, time period (service year counts as calendar year), quantity kind, an override for the patient before the plan's own.
- Before a label: "(pat) " for an override for this patient, "Fam " for a family benefit.
- "Scope" is the code ("code-abbreviation"), the code group or the category.

| Label | When | Value |
| --- | --- | --- |
| "Scope %" | Coinsurance | "80%" |
| "Deductible Scope" | Deductible | "$50" |
| "Annual Max" | **Every** limitation without a quantity, service or calendar year: the yearly maximum itself, and also the limit of a single code, category or group | "$1,500"; with a scope the amount and the scope: "$500 Diagnostic" |
| "Ortho Max" | A limitation without a quantity for the orthodontic category, lifetime | The amount and the category: "$2,000 Ortho" |
| "Group age limit" | Age limit | "18 years old" |
| "Group frequency" | Frequency | The scope, then "2 times per CalendarYear", "2 times in the last 12 months", "Every 6 months" or "Every 2 years" |
| The type's name: "Limitations", "Exclusions", "WaitingPeriod", "CoPayment", "ActiveCoverage", "CoInsurance" | All others | By the rule below; "counts toward the yearly maximum", "separate from the yearly maximum"; for a waiting period "Category Wait 6 Months" |

In every exclusion, and every limitation that is no age limit, the value names its scope: the code, else the category, else the group; none when the benefit has none. **The scope must never be left out:** without it the limit of one category reads as the yearly maximum.
One value can have several parts, in this order: percent, amount, scope, quantity, yearly maximum (CF 2383 to 2397 the labels, 2420 to 2500 the values).
For a waiting period only its own words are shown. Amounts here have no cents.

**Pending insurance** (CF 2567). One more column for each, left of the plans and right of the labels, gray text, heading "Pending Ins", with " (ordinal)" when it has one. Filled rows: Subscriber, Subscriber ID, Rel'ship to Sub, Employer,
Carrier (with two spaces and its phone), Group Name, Group Number. They also appear for a patient without coverage.

### Discount Plan

(CF 2063) In place of the insurance. Title "Discount Plan"; a column of labels (170, blank heading) and "Discount Plan" (170). If the plan itself is gone: "Discount plan not found".

| Rows, in order | Look |
| --- | --- |
| Description | Background `FamilyModuleCoverage` |
| Adjustment Type, Fee Schedule | |
| Annual Max | A bare number, without currency sign or separator: "1500". Blank for -1 |
| Exam Frequency, Prophy Frequency, Fluoride Frequency, Perio Frequency, Limited Frequency, X-Ray Frequency, PA Frequency | Each only when 0 or more |
| Date Effective | |
| Date Term | In the past: bold, background `LightSalmon` |
| Plan Note, Subscriber Note | Red, bold, cut at 1,000 characters |

## 2. What it checks and asks

A missing permission is said by the Windows app as "Not authorized.", "A user with the SecurityAdmin permission must grant you access for:" and the permission's description. In the web app the action then stands under `...` with the name of the permission that is needed, also when it is a button otherwise (`card-actions.ts`).
"Then" below is the order in which they come. OK/Cancel and Yes/No are the buttons of the question.

The specification names the permissions of each operation (`x-permission`), and those count. The page asks these by name:

| Permission | For |
| --- | --- |
| `FamilyModule` | The page |
| `PatientEdit` | Add, Delete, Set Guarantor, Move; Super Family: Add, Remove, Disband; Clones: Add, Sync, Break; Edit Patient |
| `SuperFamilyDisband` | Super Family: Disband. It is checked before `PatientEdit` |
| `PatientSSNView`, `PatientDOBView` | Show SSN, show birth date |
| `InsPlanEdit` | Changing the Plan Note of a discount plan; turning pending insurance into a plan |
| `FamilyModule` or `ChartModule` | Payor types |

| Action | Checks, questions and messages, in order | Source |
| --- | --- | --- |
| Add a family member | None here | CF 1385 |
| Delete a family member | 1. Guarantor of others: "You cannot delete the guarantor if there are other family members. You would have to make a different family member the guarantor first." 2. "Delete Patient?" OK/Cancel. 3. 409 `in_use`: "You cannot delete this patient without first deleting the following data:" and a line for each of `Kinds` (eForms and images with ": count") | CF 1420, 1475 |
| Set Guarantor | 1. "Patient is already the guarantor.  Please select a different family member." 2. "Make the selected patient the guarantor?" OK/Cancel | CF 1479 |
| Move, not the guarantor | 1. "Preparing to move family member. Financial notes will not be transferred. Popups will be copied. Proceed to next step?" Yes/No. 2. "Create new family instead of moving to an existing family?" Yes/No/Cancel. 3. After No: "Select the family to move this patient to from the list that will come up next." OK/Cancel, then `patient-select`. 4. The same family chosen: nothing changes, and the page says that the family is the same (question 4) | CF 1495 |
| Move, the guarantor | 1. Head of a super family with others: "You cannot move the head of a super family. If you wish to move the super family head, you must first remove all other super family members." 2. Other members who weren't merged: "You cannot move the guarantor.  If you wish to move the guarantor, you must make another family member the guarantor first." 3. "Moving the guarantor will cause two families to be combined.  The financial notes for both families will be combined and may need to be edited.  Do you wish to continue?" Yes/No. 4. "Select the family to move this patient to from the list that will come up next." OK/Cancel, then `patient-select` | CF 1495, 3015 |
| Either move, the family is with a collection agency | 409 `sent_to_collections`: "The guarantor of this family has been sent to TSI for a past due balance. Moving a family member could change the balance and result in a charge by TSI. We recommend canceling TSI professional collection before moving a family member." and "Continue with the move?" OK/Cancel; on OK again with `ConfirmedCollections` | CF 2999, 3008 |
| Super Family: Add, in none yet | No question (question 4) | CF 1968 |
| Super Family: Add, already in one | 1. `patient-select`. 2. "That patient is already part of this superfamily." 3. The chosen family's guarantor is the head of another one with several families: "You are about to move the head of another super family.  Would you like to move all members of that super family to this super family?" with Yes, No, Cancel (words below) | CF 1968 |
| After joining a super family (also by a move to a new family), preference `SuperFamNewPatAddIns`, when the head is the subscriber of an own primary plan. Not after starting a new super family; after `MoveAll` once for each family that joined | "Would you like to add the super family guarantor's primary insurance plan to the patients in this family?" Yes/No. Then, for each member added who has no `MedicaidID` to use as the subscriber ID (`PatNumsNeedingID`), and for no one else: "Enter the SubscriberID for NAME." and then `insurance-plan` | CF 1741, CF.Routed |
| Super Family: Remove | In no super family: the button is off, with the reason. "You cannot delete the head of a super family."; else no question (question 4) | CF 2046 |
| Super Family: Disband | In no super family: the button is off, with the reason. "Would you like to disband and remove all members in the super family of NAME?" OK/Cancel. The head is gone: "The head of this super family no longer exists. Would you like to disband it and remove all its members?" | CF 2031 |
| Clones: Add | 1. No patient: "Select a patient to perform clone actions." 2. A clone is shown, its original is used; if that isn't found: "The original patient cannot be found in order to create additional clones.  Please call support." 3. `family-changes` (new clone). 4. An answer with `PatNumClone`: "The clone was made, but its insurance could not be copied. Click Synchronize to copy it." | CF 2861, 2873 |
| Clones: Sync | 1. "Demographic and Insurance Plan information from the selected patient will get synchronized to all clones of this patient." and "Continue?" Yes/No. 2. What was changed, as text that can be copied, or "No changes were made, data already in sync." 3. 409 `email_taken`: the answer's words | CF 2930 |
| Clones: Break | A clone: "Break the currently selected clone from the current clone group?" The original: "The original patient clone is currently selected.  Breaking the original patient clone will cause all clone links in the current clone group to be broken." and "Continue anyway?" | CF 2907 |
| Add Insurance | 1. "Cannot add insurance if patient has a discount plan." 2. "Is this patient the subscriber?" Yes/No/Cancel. 3. After No: choose the subscriber. 4. The subscriber has plans: choose one or a new one. 3 and 4 are of `patient-insurance` | CF 2677 |
| Discount Plan | "Cannot add discount plan when patient has insurance." Its panel, of `patient-insurance`, also has the Plan Note. That note is the **plan's own**, so a change is seen for every patient on the plan; without `InsPlanEdit` the field is off | CF 2640 |
| Drop Discount Plan | The subscriber note isn't blank: "Save Subscriber Note to Commlog?" Yes/No: whether the note is kept as a commlog. The plan is dropped after either answer | CF 445, CF.Routed 17 |
| Open Edit Patient | The window of a patient who fills in forms at a terminal had a message of its own; through the API that state no longer exists (`TerminalActives.PatIsInUse`), so it isn't needed | CF 101 |
| Show SSN, show birth date | None. The audit entry comes first; without it the value stays masked | CF 244, 258 |
| Pending insurance, double click | Gone meanwhile: "This pending insurance was already converted or deleted by another user." After it became a plan: "Open the new insurance plan to review it?" Yes/No | CF 417 |
| Insurance, double click | Gone meanwhile: "Insurance plan for this patient no longer exists.  Refresh the module." | CF 316 |
| Discount plan, double click | "Discount plan removed by another user.", "Discount plan deleted by another user.", "Discount plan changed by another user." | CF 316 |

The three answers about the head of another super family:

| Button | Words | `WhenHeadOfAnother` |
| --- | --- | --- |
| Yes | "Yes - All members of the selected super family will be moved to this super family." | `MoveAll` |
| No | "No - The selected patient's current super family will be disbanded and only the selected patient's family will be added to this super family." | `Disband` |
| Cancel | "Cancel - Do nothing." | Nothing is sent |

### The small windows of this place

| Window | Fields | Checks and messages |
| --- | --- | --- |
| Edit Patient Field (text) | Name of the field, text | Blank: the value is deleted; blank and new: nothing. "Auto Note" belongs to the orthodontic chart only |
| Edit Patient Field Date | Date | "Invalid date". Blank as above |
| Edit Patient Field Currency | Amount | "Invalid currency". Blank as above |
| Edit Patient Field Checkbox | One box | On: "1". Off: the value is deleted |
| Edit Patient Field Pick List | List in `ItemOrder`, without hidden items, but with the patient's own; "Clear" | Leaving a hidden value, by choosing another one **or by Clear**: "You will not be able to revert this change because the previous value is hidden.  Continue?" OK/Cancel |
| Payor Types | "This shows the history of the patient's payor types and the date ranges that each were used." Columns Date Start 70, Date End 70 (the next one's start; the last: "Current"), SOP Code 70, Description 250, Note 100. Here the code and the description are one column, "code - description", and the code alone where it is its own description. Button Add; double click edits | |
| Edit Payor Type | Payor Type ("code - description"), Start Date, Note; Save, Delete | "Please fix data entry errors first.", "Please enter a date.", "Please select an Sop Code.", "There is already a payor type with the selected start date.  Either change the date of this payor type or edit the existing payor type with this date.", "Delete entry?". What a colleague changed meanwhile is taken over, what one types stays, and one saves again |
| Select Family Member | The family's names; "Other" goes to `patient-select`; OK | "Please select a patient first." Opened from `patient-edit`, `insurance-plan` and the guardians in `family-changes`, never from Family itself |

## 3. What it saves

The API writes the audit lines; the web app writes none. "Refreshed" is the module by the answer's `Screen`, unless more is said.

| Action | Records | Audit line | Then |
| --- | --- | --- | --- |
| Open the module | – | Type `FamilyModule`, no text, by the read. Not again for a refresh | |
| Show SSN or birth date | – | By the operation, before the value is given | The value isn't kept after a refresh |
| Add a family member | New patient with the status Deleted, already in the family; `patient-edit` saves or cancels it | `PatientCreate`: "Created from Family Module Add button." | Saved: the new patient is selected. Cancelled: the old one stays |
| Delete | The patient gets the status Deleted, becomes their own guarantor, in no super family; chart number, clinic and fee schedule are emptied; pending insurance is deleted; recalls are disabled. Popups of the family stay with the family. The record is kept | "Patient deleted" | Out of the recent patients. A guarantor: nobody is selected; else the guarantor is |
| Set Guarantor | Every member's guarantor. The family's financial note and its urgent financial note move to the new guarantor and are emptied at the old one; the stored aging moves too. A super family that the old guarantor headed gets the new one as its head | "Patient made the guarantor of the family. The previous guarantor was …." | Refreshed |
| Move | To a new family: the patient is their own guarantor and **stays in the super family**. To an existing one: the patient takes that family's guarantor and also **its super family, or none** when it has none. Popups are copied, so both families keep them. A guarantor: members merged into other charts go along, and the financial notes of both families are joined on the new guarantor. The stored aging of both families is worked out again. Insurance and ledger stay with the patient | "Patient moved from family of 'n' to new family." or "… to existing family of 'm'" | Refreshed |
| Super Family: Add | The super family of every member of the family that starts or joins, and **super billing turned on** for each of them (`HasSuperBilling`), which changes whose statement they are on. With `MoveAll` every family of the other super family joins, and super billing stays as it was for them | "Patient added to superfamily. Previous superfamily guarantor: …, and current superfamily guarantor: …." | The insurance question of part 2; refreshed |
| Super family's insurance | For each member **not yet covered by that plan**: a subscription of their own, with the member as subscriber and the `MedicaidID` as `SubscriberID`, and coverage as `Self` after their other coverage | `PatPlanCreate`, one for the family | `insurance-plan` for each who needs an ID; if it is cancelled, that coverage goes again |
| Super Family: Remove | Super family taken off each member; popups copied. Super billing **stays as it is** | For each: "Patient removed from superfamily. Previous superfamily guarantor: …." | Refreshed |
| Super Family: Disband | The same for all members of all families; here too super billing stays as it is | "The super family for … was disbanded." and a line for each member | Refreshed |
| Clones: Add | New patient, link, coverage. With `CloneCreateSuperFamily` the clone is a family of its own, in the original's super family, with super billing on; if there is none, one is made of the original's **whole family**, headed by its guarantor, with super billing on for all of them. Without it the clone is a member of the original's family, and of its super family if it has one | "Patient added as a clone of …." | The clone is selected |
| Clones: Sync | The clones' fields and coverage | By the operation | Refreshed, then the result |
| Clones: Break | Links | "Patient is no longer a clone of …." or "Patient no longer has clones. They were …." | Refreshed |
| Add Insurance | Coverage; for a new plan also plan, subscription and benefits | With the save of `insurance-plan` | `insurance-plan` as new; cancelled: taken back |
| Discount Plan | Subscription; discounts of planned procedures; the treatment plans become discount plan ones. If changed: the Plan Note, on the plan itself, for everybody who has it | `DiscountPlanAddDrop`; for the note `DiscountPlanEdit` | Refreshed |
| Drop Discount Plan | Subscription deleted; discounts of planned procedures become 0; the treatment plans become insurance ones. After Yes, a commlog with the subscriber note. When the plan goes by itself because there is insurance (`ForInsurance`), a note that isn't blank is always kept | `DiscountPlanAddDrop`: "The discount plan … was dropped." | Refreshed |
| A patient field | The value | `PatientFieldEdit`: "Edited patient field NAME", "Old value: "…"  New value: "…""; or "Deleted patient field NAME.  Value before deletion: "…""  | Refreshed |
| A payor type | The row | By the operation | Refreshed |

### Two people at the same time

| Case | What happens |
| --- | --- |
| A patient field, a payor type, Delete: changed since it was read | 412: both versions side by side, as [ui.md](../ui.md) says. For Delete: read anew and ask again |
| A patient field or payor type added twice | 409 `duplicate`: read anew and open the one that is there |
| The family actions | They have no `If-Match`. The server checks the state and refuses with a `code`: `already_guarantor`, `guarantor_has_family`, `super_family_head`, `already_in_super_family`, `no_super_family`, `heads_super_family`. The sentence of part 2 is shown and the module read anew |
| 404 of a plan, a field or a patient | The sentence of part 2, and the module read anew |
| `record_busy`, `save_in_doubt` | As [ui.md](../ui.md) says: the first is tried again with the same key, the second never |
| Somebody changes what is shown | The event stream names it (`x-changed-by` of `getFamilyModule`); read anew with `Openpms-Background: reread`. What is being typed stays |

## 4. Everything one can do

Every function has a number; part 7 gives each its place.

| No. | Where | Function | Source |
| --- | --- | --- | --- |
| 1 | Toolbar "Family Members:" | Add ("Add Family Member") | CF 626, 1385 |
| 2 | | Delete ("Delete Family Member") | CF 1420 |
| 3 | | Set Guarantor ("Set as Guarantor") | CF 1479 |
| 4 | | Move ("Move to Another Family") | CF 1495 |
| 5 | Toolbar "Clones:" | Add ("Creates a clone of the currently selected patient.") | CF 2873 |
| 6 | | Sync ("Sync information to the clone patient or create a clone of the currently selected patient if one does not exist"); only with more than one | CF 2930 |
| 7 | | Break ("Remove selected patient from the clone group."); only with more than one | CF 2907 |
| 8 | Toolbar "Super Family:" | Add ("Add selected patient to a super family") | CF 1968 |
| 9 | | Remove ("Remove selected patient, and their family, from super family"); off, with the reason, for a patient in no super family | CF 2046 |
| 10 | | Disband ("Disband the current super family by removing all members of the super family."); off, with the reason, for a patient in no super family | CF 2031 |
| 11 | Toolbar | Add Insurance | CF 2677 |
| 12 | Add Insurance, arrow | Plans for Family | CF 476 |
| 13 | Toolbar | Discount Plan | CF 2640 |
| 14 | Discount Plan, arrow | Drop Discount Plan | CF 445 |
| 15 | Toolbar | Communication ("The patient's calls, texts and notes in the CRM") | CF 626 |
| 16 | Toolbar | Program links set for this toolbar, with their own pictures; hidden for a clinic by the property `ClinicHideButton` | CF 626 |
| 17 | Program link Oryx, arrow | User Settings | CF 626 |
| 18 | Patient Information, double click | An ordinary row, SS#, Birthdate: Edit Patient | CF 101 |
| 19 | | Referral row: Referrals for Patient | CF 101 |
| 20 | | Payor Types: the window Payor Types | CF 101 |
| 21 | | Patient field: its window by type | CF 101 |
| 22 | | Value of a renamed or hidden field, or one whose definition is gone: as text | CF 101 |
| 23 | Patient Information, right click | View SS# ("View SIN"); there only with `PatientSSNMasked`, on only with the permission and a value | CF 159, 258 |
| 24 | | View DOB; the same with `PatientDOBMasked` | CF 202, 244 |
| 25 | | Workflow history | CF 744 |
| 26 | | Call a number: "Call Home …", "Call Work …", "Call Wireless …", "Call Emergency contact …", referral phones. Off when the phone isn't connected: "The phone is not connected to the phone system. See Phone in the main menu." | CF 90, `CallNumber.cs` |
| 27 | Patient Information, phone rows | Call button | CF 90 |
| 28 | Patient Information, phone rows, with the program link DentalTek and no softphone | Blue underlined number, a click dials | CF 90 |
| 29 | Family Members, click | Select that patient in the whole program | CF 274 |
| 30 | Family Members, double click | Edit Patient (`PatientEdit`) | CF 278 |
| 31 | Recall, double click, also on the empty part | Recalls of the patient | CF 291 |
| 32 | Super Family, click | Select that guarantor. A double click does nothing more | CF 304 |
| 33 | Patient Clones, click | Select that patient | CF 486 |
| 34 | Insurance, double click on a plan | Edit Insurance Plan, beside the program, one for each coverage | CF 316 |
| 35 | Insurance, double click on a row of the history | Insurance history of that subscription | CF 316 |
| 36 | Insurance, double click on pending insurance | Review of pending insurance | CF 417 |
| 37 | Discount Plan, double click | Edit the patient's discount plan | CF 316 |
| 38 | Every grid, right click | Copy Cell Text | `GridOD.cs` 2296 |
| 39 | | Copy Rows (with a selected row) | `GridOD.cs` 2296 |
| 40 | | Links found in the text: "Web - …", "File Explorer - …", "PatNum - …", "TaskNum - …" | `PopupHelper.cs` 20 |
| 41 | Insurance | Scroll sideways | CF designer |
| 42 | Between Super Family or Clones and the rest | Move the divider | CF designer |
| 43 | Picture, double click | Nothing of its own; only plug-ins use it | CF 553 |
| 44 | Everywhere | Plug-ins can add to the toolbar, the double click and the picture | CF 101, 553, 626, 2963 |
| 45 | Reduced module (eClinicalWorks, HL7 `Hide`) | Choose the fee schedule; on only with the program property `FeeSchedulesSetManually` | `ContrFamilyEcw.cs` |
| 46 | The window Payor Types | Add, edit, delete | `FormPayorTypes.cs` |
| 47 | Select Family Member | Choose one, or "Other" | `FrmFamilyMemberSelect` |
| 48 | Main window | `Ctrl+X`: Referrals for Patient | [ui.md](../ui.md) |

Keys: the module has none of its own. Dragging: none apart from 42.

What is opened, with what, and what happens when it closes. In every case the module is read anew, or comes with the save.

| From | Place | Given |
| --- | --- | --- |
| 1 | `patient-edit` | `JoinPatNum`; the panel starts the patient itself |
| 18, 30, `...` of a member > **Edit patient** | `patient-edit` | `PatNum`. After a save the patient bar changes too, if it is still this patient |
| 19, 48 | `referrals-patient` | `PatNum` |
| 31 | `patient-recall` | `PatNum` |
| 11 | `patient-insurance`, then `insurance-plan` as new | Patient, subscriber, chosen subscription |
| 12 | `patient-insurance` | The family |
| 13, 37 | `patient-insurance`; without a plan first the choice in `discount-plan` | `PatNum`, `DiscountSubNum` |
| 34 | `insurance-plan` | `PatPlanNum` |
| 35 | `patient-insurance` | `PatNum`, `InsSubNum` |
| 36 | `patient-insurance` | `InsPendingNum` |
| 4, 8 | A field for a patient in the panel: the shown patient stays | Nothing |
| 2 to 10 | `family-changes` (2 is of `family`) | `PatNum` |
| 15 | `communication` | `PatNum` |
| 25 | `workflow`, History | `PatNum` |
| 26, 27 | `softphone` | Number and kind |

## 5. Operations

All names were found in the specification. A save marked S sends `Openpms-Screen: getFamilyModule?PatNum=…` with the same `Parts`, and takes the new screen from its answer. K = `Idempotency-Key`, M = `If-Match`.

### Reading

| Operation | For | Used of it |
| --- | --- | --- |
| `getFamilyModule` | The whole page, one request | `Family`, `MemberFacts`, `OtherPatients`, `PatientNote`, `Insurance`, `InvalidPatPlans`, `Benefits`, `InsHistory`, `InsPendings`, `DiscountPlanSub`, `DiscountPlan`, `Recalls`, `PatFields`, `RefAttaches`, `Guardians`, `PatRestrictions`, `PayorType`, `DischargeDate`, `Picture`, `SuperFamilyMembers`, `Clones`, `PopUps`, `ETags` |
| `getReferenceData` | The lists in memory | Definitions, display fields, providers, clinics, fee schedules, referral sources, patient field definitions, pick items and links, recall types, coverage categories, code groups, procedure codes, SOP codes, preferences, toolbar items, programs and their properties, HL7 definitions |
| `getDocumentFile` | The picture | The bytes |
| `showPatientField` (K) | 23, 24 | `Field` `SSN` or `Birthdate`, `Place` `FamilyModule`. Kept nowhere |
| `listPayorTypes`, `getPayorType` | 20, 46 | The list; the single one for its `ETag` |
| `getPatientInsuranceSummary` | Insurance in short | `Items`: the plan, the subscriber, `AnnualMax` and `RemainingAfterPending` |
| `streamEvents` | News | The types in `x-changed-by` |
| `getAuthMe` | Permissions | Which actions stand under `...` with the name of a permission |
| `getPatientForProgramLink`, `getProgramLinkToken` | 16 | Of the program links' common part |

`Parts` of `getFamilyModule` (`Api/Patients/FamilyModuleReads.cs`, `GetPartsShown`):

| Part | Asked for when |
| --- | --- |
| `PatientNote`, `Recalls`, `PatFields`, `PopUps`, `Insurance`, `Benefits`, `DiscountPlan` | Always |
| `InsHistory`, `InsPendings` | Not with `EasyHideInsurance` |
| `Picture` | Not with `AtoZfolderUsed` = `InDatabase` |
| `SuperFamily`, `Clones` | Their feature is on |
| `Discharge`, `Guardians`, `PatRestrictions`, `PayorType`, `Referrals`, `ResponsParty` | Its display field is in the list |

### Saving

| Function | Operation | Headers | Notes |
| --- | --- | --- | --- |
| 1 | `startPatient` | K | `From` `FamilyModule`, `JoinPatNum`. Then `savePatientEdit` (K, M, S) with `IsNew`, or `cancelNewPatient` (K, S), both in `patient-edit` |
| 2 | `deletePatient` | M, S | 409 `guarantor_has_family`, `in_use` with `Kinds` |
| 3 | `setPatientGuarantor` | K, S | |
| 4 | `movePatient` | K, S | `Guarantor` null for a new family (the super family stays), else any patient of the other one (whose super family, or none, is taken); `ConfirmedCollections` |
| 5 | `createPatientClone` | K, S | By `CloneCreateSuperFamily`, see part 3. 409 `original_not_found`. An answer with `PatNumClone`: made, not to be sent again |
| 6, 7 | `syncPatientClones`, `breakPatientClones` | K, S | The first answers what changed |
| 8 | `addToSuperFamily` | K, S | In none yet: of the shown patient, `SuperFamily` null. Else of the **chosen** patient, with `SuperFamily` of the shown one: the other family joins this one; `WhenHeadOfAnother`. Turns super billing on, see part 3 |
| 8 | `addSuperFamilyInsurance` | K, S | `Guarantor`: that of the family that joins. Only members not yet covered by the plan. Answers `PatNumsNeedingID` |
| 9, 10 | `removeFromSuperFamily`, `disbandSuperFamily` | K, S | Super billing stays. For a patient in none they change nothing; the page doesn't send them |
| 11 | `addPatientInsurance`, `cancelNewInsPlanEdit` | K, S | 409 `has_discount_plan` |
| 13, 37 | `saveDiscountPlanSub` | K, S | 409 `has_insurance`. `PlanNote` only when it was changed: it is written on the plan itself and needs `InsPlanEdit` (403 without it) |
| 14 | `dropDiscountPlanSub` | K, S | `SaveNote` by the answer to the question; or `ForInsurance` for putting right, which always keeps the note |
| 21, 22 | `createPatField` (K, S), `updatePatField`, `deletePatField` (M, S) |  | The `ETag` is in `ETags` of the module |
| 36 | `convertInsPending` | K, S | Of `patient-insurance` |
| 46 | `createPayorType` (K, S), `updatePayorType`, `deletePayorType` (M, S) |  | The `ETag` comes from `getPayorType` |
| Putting right | `repairInsSubPlan` | K, S | Once for each shown patient |

Permissions: as the specification says. A refusal (403) is shown with the permission that its answer names.

### Missing

In the order of preference of [CLAUDE.md](../../CLAUDE.md), "Few new operations". Nothing here stops phase 1.

| For | What there is | Smallest addition | Needed |
| --- | --- | --- | --- |
| 46, editing a payor type at once | `getFamilyModule` and `listPayorTypes` have no `ETag` for it, so one more `getPayorType` | None: one more read is enough. Later perhaps the `ETags` of the module | No |
| 45, the fee schedule alone | `updatePatient` takes the field | None | No |

## 6. How the page is divided

```text
Patient header (shell), then the page's title: Family     [Communication] [Edit patient] ...
+------------------------------------------------------------------------------+
| Family members                                                    [Add]  ... |
|   a card for each member, the guarantor first, each with its own ...          |
+-------------------------+-------------------------+--------------------------+
| Contact          [Edit] | Insurance, in short     | Recall            [Open] |
|   address, phones,      |   [Add insurance] ...   +--------------------------+
|   e-mail, note          |   All of insurance      | Referrals         [Open] |
+-------------------------+-------------------------+--------------------------+
| Patient information             [Edit] ...  | Super family      [Add]  ...    |
|   the other rows, without empty ones        | Patient clones    [Add]  ...    |
|   Show all                                  | Patient fields, in place        |
|                                             | Payor types       [Add]         |
+---------------------------------------------+---------------------------------+
Panel from the right, one at a time: patient-edit, family-changes, patient-recall, referrals-patient
```

- Each part is a card with its heading; the page scrolls as one. With less room, as on a tablet or beside an open panel, there are two columns, and at last
  one, in the same order.
- **Family members** (`member-cards.ts`): a card says the name, "Guarantor", age, gender, position, status and when a cleaning is due. Its `...` always has
  Edit patient, Family relationships, Set Guarantor, Move to another family and Delete; what can't be done for this member says why beside it.
  What they do, and the buttons of the super family and the clones, is in [`family-changes`](family-changes.md).
- **Contact and Patient information** (`information.ts`) are the rows of the practice's display fields. City, state and zip are one row. An empty row is left
  out; Show all says how many there are and shows them. The referrals are only counted there, and only where the practice has that field in its list
  (question 12). A masked number or birth date has View beside it, with the permission for it; what was shown is kept nowhere.
- **Insurance** (`coverage.ts`) shows each coverage in short, with what is left of the yearly maximum from `getPatientInsuranceSummary`. The page doesn't
  work it out: what was paid and what is pending are taken off. Insurance that waits to be taken over and a discount plan stand there too. When it can't be read, the rest of the page is there all the same.
  Everything of part 1, Insurance Plans, is at [`patient-insurance`](patient-insurance.md), behind All of insurance; 11 to 14 open its panels from here too.
- **Recall and Referrals** (`lines.ts`), Open being [`patient-recall`](patient-recall.md) and [`referrals-patient`](referrals-patient.md): a line for each, with Scheduled or Not scheduled, and with the status of a patient who was referred out; notes and
  the phone number below.
- **Patient fields** (`app/fields`, also for the ortho chart and the appointment) are changed in place: click or Enter, type, Enter saves, Esc leaves it as it was; for a finger there are two buttons. A box to tick
  is saved at once. All of the practice's fields are shown, also empty ones. If a colleague was faster, what is stored now stands beside what was typed.
- **Payor types** (`payor-types.ts`) are a card with the newest first, where the practice has that field in its list. One is added, changed and deleted in the
  panel at the right.
- **Links in the texts** (`links.ts`): web addresses, `PatNum:` and `TaskNum:` are links where they stand; a path of a file has Copy path.
- **Program links** (`program-links.ts`) are under the `...` of the page. Of the patient a web address gets the number only (`[PatNum]`); one that wants more is off.
  A link that is hidden for a clinic still shows, until the app knows in which clinic one works.
- **Buttons and menus** (`card-actions.ts`): each card has its buttons and a `...`. An action whose permission is missing stands in the `...` and names it;
  one that can't be done for another reason stays where it is and says why.
- Questions are dialogs. A patient (4, 8) is chosen in a field that searches as Select Patient does. The field finds active ones; **Select Patient** below it has the whole search, for a family that is known by somebody inactive or deceased.
- A color from the practice's definitions is a dot before the value; bold, red and the words ("X", "Disabled") carry the meaning too, never the color alone.

| Phase | What |
| --- | --- |
| 1 | Everything of part 1, by `getFamilyModule` and `getPatientInsuranceSummary`; 16, 20 to 24 and 46; 29, 32, 33 (selecting), 38, 39, 40; news by the event stream; the other buttons are there and say that they come later. Putting right (`repairInsSubPlan`, `dropDiscountPlanSub`) is a save and waits for phase 2 |
| 2 | 1 to 10 (`patient-edit`, `family-changes`), 11 to 14 as far as `patient-insurance` reaches in this phase, 15, 18, 19, 30, 31, 47, 48 |
| 5 | `insurance-plan`, `discount-plan`, the rest of `patient-insurance`: 34 to 37 complete |
| 6 | 16 (the built-in ones that open a page on the web), 17 (`program-links`), 25 (`workflow`) |
| 7 | 26, 27 (`softphone`) |

## 7. Where each old function went

| No. | Function | Place in the web app |
| --- | --- | --- |
| 1 | Add a family member | `patient-edit`: button **Add** above the family members |
| 2 | Delete | `family`: `...` of the family member > **Delete** |
| 3 | Set Guarantor | `family-changes`: `...` menu of the family member |
| 4 | Move | `family-changes`: `...` menu of the family member |
| 5 | Clones: Add | `family-changes`: button in the Clones section. The section shows when the feature is on, also without a clone |
| 6, 7 | Clones: Sync, Break | `family-changes`: `...` menu of the Clones section |
| 8 | Super Family: Add | `family-changes`: button in the Super family section, shown when the feature is on |
| 9, 10 | Super Family: Remove, Disband | `family-changes`: `...` menu of the Super family section; off, with the reason, for a patient in no super family |
| 11 | Add Insurance | `patient-insurance`: button in the Insurance section |
| 12 | Plans for Family | `patient-insurance`: `...` menu of the Insurance section |
| 13 | Discount Plan | `patient-insurance`: `...` menu of the Insurance section |
| 14 | Drop Discount Plan | `patient-insurance`: `...` menu of the Insurance section |
| 15 | Communication | `communication`: button beside the page's title |
| 16 | Program links | The same toolbar: under `...` beside the title. One that is a web address opens in a new tab; any other one is off: "Opens only from the Windows app" (question 9) |
| 17 | Oryx: User Settings | `...` beside that program link; question 9 |
| 18, 30 | Edit Patient | `patient-edit`: button **Edit patient**, and **Edit** on the cards Contact and Patient information |
| 19 | Referral row | `referrals-patient`: **Open** in the Referrals section |
| 20, 46 | Payor Types | `family`: a card of its own; add, edit and delete in a panel. From the Chart (Patient Info > **Payor Types**) the same list is a panel too (`inside/payor-types.tsx`) |
| 21, 22 | Patient fields | `family`: in place |
| 23, 24 | View SS#, View DOB | `family`: **View** beside the value, and the `...` menu. Without the permission only in the menu, with its name |
| 25 | Workflow history | `workflow`: `...` menu of Patient information |
| 26, 27 | Call a number | **Call** at Contact, with a menu where the patient has several numbers; the emergency contact and who referred the patient in the `...` of Patient information. What happens then: [softphone.md](softphone.md#calling-a-number) |
| 28 | DentalTek dialing | Left out: question 8 |
| 29 | Select a family member | `family`: a click on the name; the address changes to that patient's |
| 31 | Recalls | `patient-recall`: **Open** in the Recall section, which also serves an empty list |
| 32 | Select a super family's guarantor | `family`: a click on the name |
| 33 | Select a clone | `family`: a click on the name |
| 34 | Edit Insurance Plan | `insurance-plan`: button in the head of the plan's column, and double click |
| 35 | Insurance history | `patient-insurance`: double click on the row, and the `...` menu of the column |
| 36 | Pending insurance | `patient-insurance`: button in the head of the column, and double click |
| 37 | Edit the discount plan | `patient-insurance`: double click, and the button of 13 |
| 38, 39 | Copy Cell Text, Copy Rows | In lists the grid's own: `Ctrl+C` and the right click. Everywhere else the browser's |
| 40 | Links in the text | In the text itself: web addresses, patients and tasks. Paths of files: question 10 |
| 41 | Scroll sideways | Not needed here; inside the table of `patient-insurance` |
| 42 | Move the divider | Not needed: the page scrolls as one |
| 43, 44 | Double click on the picture, plug-ins | None: plug-ins can't run here ([decisions.md](../decisions.md)) |
| 45 | The fee schedule alone | Left out at first: question 2 |
| 47 | Select Family Member | A list in the panel that needs it (`patient-edit`, `insurance-plan`, `family-changes`) |
| 48 | `Ctrl+X` | The key can't stay; Referrals section and the search (`Ctrl+K`) |

## 8. Cases for the tests

All invented. "Today" is 2027-03-10.

| No. | Situation | Must appear |
| --- | --- | --- |
| 1 | Family of three: guarantor born 1980, children born 2015 and 2012 | Guarantor first and bold, then 2012, then 2015 |
| 2 | A member who was merged | Not in the list. Opened itself: in the list and selected |
| 3 | Recall of the prophy type due 2027-03-09, and one due 2027-03-10 | The first bold `Firebrick` in both grids, the second not |
| 4 | Recall disabled, previous date 2026-09-10, interval 6m1d, with a status and a note | "Disabled. Previous: … . (Due): …, status, note" in this order |
| 5 | `PatientSSNMasked` on, user has `PatientSSNView` | Masked; after the eye the number, and masked again after a refresh |
| 6 | User without `PatientDOBView`, the answer has no birth date but an age | "xx/xx/xxxx" and the age |
| 7 | `showPatientField` fails | The value stays masked; the reason is shown |
| 8 | Child of 7 years and 3 months; adult of 18; deceased patient | "7y 3m"; "18"; the age at death and a red status row |
| 9 | Preferred contact none; then wireless | Home phone bold; then only the wireless one (555-0101) |
| 10 | No own display field list; then an own one with "Chart Num" and an unknown field | The default order; then no Chart Num, and the unknown field's label alone |
| 11 | Two attachments "from" of the same source, and one "to" the same | Two rows: one from, one to |
| 12 | No referral | One row "None" |
| 13 | Checkbox field with a stored "0", and one with "1" | Empty; "X". The same in both grids |
| 14 | Patient field hidden at this place by a `FieldDefLink` | Not shown |
| 15 | Two dental plans and one medical; a benefit only the second has | Headings by ordinal; the benefit's row with a blank in the other columns |
| 16 | A code group of four quadrants, one with two dates | Four rows, one with two dates, three "No History" |
| 17 | Pending insurance and no coverage | Labels and the gray column "Pending Ins" |
| 18 | Discount plan with a term date of 2027-03-09 and Annual Max -1; another with 1500 | Title "Discount Plan", Date Term bold on `LightSalmon`, Annual Max blank; "1500" |
| 19 | Discount plan with a subscriber note, and insurance at once | Dropped once, with the message, and the note kept as a commlog without a question; no second try while this patient is shown |
| 20 | `EasyHideInsurance` on | No Insurance section, no buttons; `InsHistory` and `InsPendings` aren't asked for |
| 21 | Super family of four families, one guarantor inactive, one deceased, `NameAsc` | Head; the others by name, the deceased one among them; the inactive one last. Members' names under the guarantor's |
| 22 | Feature on, patient in no super family | Button Add, no grid; Remove and Disband off with a reason |
| 23 | Delete the guarantor of two others | The sentence of part 2; nothing is sent |
| 24 | Delete a patient with two images | 409 `in_use`; the list with "Images: 2" |
| 25 | Delete a member; delete a guarantor who is alone | The guarantor is selected; nobody is selected |
| 26 | Move a member to a new family; to the same family | New family of one; nothing changes, and the page says that the family is the same (question 4) |
| 27 | Move with 409 `sent_to_collections` | The question; on OK a new request with `ConfirmedCollections`, on Cancel nothing |
| 28 | Super Family Add, the chosen guarantor heads another with two families | The question with three answers; each sends what the table says |
| 29 | Clone made, insurance not copied (`PatNumClone` in the problem) | The sentence; the clone is selected; not sent again |
| 30 | Patient field changed by somebody else | 412, both values side by side, nothing lost that was typed |
| 31 | Patient field emptied and saved; emptied when it was new | `deletePatField`; nothing |
| 32 | Pick list with the patient's own hidden value: another one chosen; Clear and Save | The question both times; Cancel keeps the old one |
| 33 | Payor type with the start date of another | 409 `duplicate` and the sentence |
| 34 | User without `PatientEdit` | No such button; the actions are under `...`, each with the name of the permission; double click says the same |
| 35 | `SuperFamilyDisband` missing, `PatientEdit` there | Only Disband names a permission |
| 36 | HL7 definition on, `ShowDemographics` `Show` | Add, Delete and the clone buttons off, with a reason (question 3) |
| 37 | Patient deleted elsewhere while shown | The message, nobody selected, gone from the recent patients |
| 38 | Archived patient, no `ArchivedPatientSelect` | Nobody selected; the message names the missing permission (question 11) |
| 39 | Server away for a minute | What was shown stays with the bar; it comes back by itself; no second audit entry (`reread`) |
| 40 | An answer for the patient before arrives late | Not shown |
| 41 | Yearly limits without a quantity: $1,500 for the plan, $500 for the category Diagnostic | Two rows "Annual Max": "$1,500" and "$500 Diagnostic" |
| 42 | A member with a prophy recall due 2027-05-01 and a perio recall due 2027-04-01 | Recall Due 2027-04-01 |
| 43 | Value of a patient field that was renamed, hidden, or whose definition is gone; `DisplayRenamedPatFields` on, then off | Last row in `DarkSlateGray`; not shown |
| 44 | A family of two joins a super family; then Remove from one of the two | Both in it, super billing on for both, "X" in Stmt; after Remove both out, super billing still on |
| 45 | Super Family Add with Yes (`MoveAll`), the other super family without super billing | All its families joined; no "X" in Stmt for them |
| 46 | Member of a super family moved: to a new family; to a family in no super family | Stays in the super family; is in none |
| 47 | Clone made with `CloneCreateSuperFamily` on, the original in no super family; with it off | The original's whole family and the clone are a super family, the clone a family of its own; the clone is a member of the original's family |
| 48 | Super family's insurance for three members: one covered by the plan already, one with a `MedicaidID`, one without | Nothing for the first; the second is added without a question; only for the third "Enter the SubscriberID for NAME." |
| 49 | Discount plan: Plan Note changed, with and without `InsPlanEdit` | Saved on the plan, and the panel says before that it is for everybody on it; the field is off |
| 50 | Set Guarantor in a family with both financial notes, whose guarantor heads a super family | Both notes at the new guarantor, none at the old; the new one heads the super family |

## 9. Questions

Decided on 2026-12-31. The numbers start at 2; there is no question 1.

| No. | Question | Answer |
| --- | --- | --- |
| 2 | The reduced module for eClinicalWorks or HL7 `Hide` (45) has no place in the inventory | The whole page stands there, and what the reduced module has no way to change is off; the fee schedule is in `patient-edit` |
| 3 | HL7 or eClinicalWorks turns Add, Delete and Clones off; Windows gives no reason | Say: "Patients come from the other program." |
| 4 | A move to the same family does nothing and says nothing. Super Family Add and Remove ask nothing | Say that the family is the same. Name the new state after saving, no question |
| 5 | When does a checkbox field show "X"? | For the value "1", in Patient Information and in Super Family |
| 6 | Which values does `DisplayRenamedPatFields` add? | Values of fields that have been renamed or hidden, or whose definition is gone |
| 7 | Which date is Recall Due for a member with a prophy and a perio recall? | The earliest |
| 8 | DentalTek dialing (28): does it stay beside the softphone? | No, it is left out |
| 9 | Program links that start a program on the computer (16, 17) | Show them off: "Opens only from the Windows app"; the helper opens no other programs (owner, 2027-01-01). Web addresses, and what goes through the server, stay on |
| 10 | Links to paths of files in the text (40): a browser can't open them | Copy the path |
| 11 | An archived patient without `ArchivedPatientSelect`: Windows selects nobody and says nothing | Name the missing permission |
| 12 | Where do the referrals of the Patient information row stay, when there is a section of their own? | Only the section, unless the practice has the display field in an own list |
| 13 | Changes of address, phone and the like "in place", as the inventory says: in Windows they open Edit Patient, which asks about the family ("same for family") | In place only patient fields; the rest in `patient-edit` |
