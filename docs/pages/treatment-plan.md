# Treatment Plan

**What this is.** The plan of one place of the web app, `treatment-plan` in [judged-pages.tsv](../inventory/judged-pages.tsv): what the window of the Windows app
shows, checks, asks and saves, which operations it takes, and how the page is made. Steps 1 to 3 of [the order of work](../plan.md#working-in-parallel).

**Status.** 2026-12-31, written from the source, nothing built. Read at [OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383` and
the [API's specification](https://github.com/Marysville-Dental-Center/OpenPMS-Dental-API) `3e7ade59`. What was not read stands [at the end](#not-read-and-not-sure).

**Names of files** are those of the Windows app: *CT* is `OpenPmsDental/Main Modules/ControlTreat.cs`, *CT.Reads* its part `ControlTreat.Reads.cs` and so on; *TPM*
is `OpenPmsDentalBusiness/Db Multi Table/TreatmentPlanModules.cs`. Windows are in `OpenPmsDental/Forms`.

## Contents

1. [What it is for](#what-it-is-for)
2. [What is shown](#what-is-shown)
3. [What it checks and asks](#what-it-checks-and-asks)
4. [What it saves](#what-it-saves)
5. [Money: what is stored, what is worked out](#money-what-is-stored-what-is-worked-out)
6. [What an event refreshes](#what-an-event-refreshes)
7. [Keyboard of the old window](#keyboard-of-the-old-window)
8. [Operations](#operations)
9. [The page](#the-page)
10. [Where each old function went](#where-each-old-function-went)
11. [Decided](#decided)
12. [Open questions](#open-questions)
13. [Not read, and not sure](#not-read-and-not-sure)

## What it is for

It shows the treatment planned for a patient, with what each procedure costs, what insurance or a discount plan is expected to pay, and what is left for the patient.
Staff put the procedures in order, try other plans beside the active one, keep a frozen copy for the patient to sign, and go on from there to an appointment, a
preauthorization, or paper.

| Phase | What |
|---|---|
| **1** | Everything that is shown, read only: plans, procedures with their amounts, the Show boxes, *Estimates as of*, benefits, preauthorizations, the note, and the panels of a plan and of a row without Save. `synchronizeTreatPlans` is not sent, since it saves |
| **3** | Everything that changes something: priorities, note, New TP, the plan panels, Save TP, Delete, Discount, Update Fees, Add Procs, planned appointments, Print TP and Email TP. Complete then |
| **5** | The neighbor [`predetermination`](#neighbors): the button PreAuthorization and the column Predet |

Until its phase a button stands in its place and says "In the Windows app".

### Neighbors

Named here, planned elsewhere. This page only leads to them.

| Place | Reached from here by |
|---|---|
| `treatment-sign` | **Sign TP** |
| `predetermination` | **PreAuthorization**, the column Predet, *Withdraw Predetermination...* |
| `procedure` | A double click on a procedure of an active or inactive plan |
| `claim`, `claim-attachments` | A double click, and the right-click menu, on a preauthorization |
| `appointment` | Plan Appt, Plan + Release, Schedule; *Go To Appointment* in a plan's panel |
| `patient-insurance` | Ins Rem |
| `lab-case`, `form-fill`, `email-compose` | Lab Case, Consent, Email TP |
| `patient-select`, `shared` | The responsible party; the presenter |

## What is shown

The window has one screen for one patient: two lists on top, the list of procedures below with the note under it, and at the right priorities, boxes and benefits
(`ControlTreat.designer.cs`). Opening it needs the permission `TPModule`, and is entered in the audit trail.

### Plans (grid *Treatment Plans*)

One is selected, always. At opening the first one. Order: the active plan, the inactive ones, the saved ones; within these by date, then by number
(`TreatPlans.GetInOrderShown`).

| Column | What | When |
|---|---|---|
| Date | Of a saved plan; empty for the others | Always |
| Status | Active, Inactive, Saved | Always |
| Heading | | Always |
| Signed | `X` when **the patient** signed. The practice's signature alone shows nothing here | Always |
| Declined, Chose | The day the patient declined this saved plan by signing another, and that one's heading, empty when it is gone | One of the patient's plans was declined |
| Resp Party | Name, last name first | One of the plans has a responsible party |

Made in `TreatPlanListGrid.GetColumns` and `GetCells`. With more than the first four columns the list scrolls sideways.

Three kinds of plans:

| Kind | Its procedures | Changes |
|---|---|---|
| Active, one at most | The patient's planned procedures themselves. All that are on an appointment or a planned appointment belong to it | With every change of a procedure |
| Inactive, any number | The same, chosen by staff. One of them, "Unassigned", is kept by the program for procedures on no other plan | The same |
| Saved, any number | Copies of text and amounts | Only by hand, and not once it is signed |

When the plans couldn't be brought in step, the title of the list says why (`TreatPlansL.ShowNotInStep`).

### Procedures (grid *Procedures*)

Several can be selected. Which columns there are, their order, width and names are the practice's (*Display Fields*, category Treatment Plan Module;
`CT.FillMainDisplay`). In the list below, *first* means shown unless the practice chose otherwise (`DisplayFields.cs`).

| Column | First | What | Shown only when |
|---|---|---|---|
| Predet | yes | The provider's decision; neighbor `predetermination` | The API has an address |
| Done | yes | `X`: the procedure is complete. Only ever in saved plans | |
| Priority | yes | On **this** plan, not the procedure's own | |
| Tth, Surf | yes | In the practice's tooth numbers. A surface code as surfaces, with the sign for a lingual Class V; a sextant by its number; quadrant and arch as stored | |
| Code | yes | | |
| Sub | yes | `X`: one of the patient's plans pays another code for this one | |
| Description | yes | See below | |
| Fee | yes | Fee times units | Box Fees |
| Allowed | yes | What the first plan allows; `X` when it isn't billed to insurance | Box Insurance Estimates, plan of type Insurance |
| Pri Ins, Sec Ins | yes | | The same |
| DPlan | yes | What the discount plan takes off | Box Insurance Estimates, plan of type Discount |
| Discount | yes | Write-off and discounts, see [Money](#money-what-is-stored-what-is-worked-out) | Box Discount |
| Pat | yes | The patient's part | One of the boxes Insurance Estimates or Discount, or the column Tax Est is there |
| Prognosis, Dx, Abbr, Prov, DateTP, Clinic | | From the definitions, the code, the procedure | |
| Tax Est | | Estimated sales tax | |
| Appt | | `X` on an appointment, `U` on the unscheduled list, `P` only on a planned one | |
| Cat% UCR | | The fee the patient would have without insurance | |

The **type of the plan** decides between insurance and discount columns. Of an active or inactive plan it follows the patient's coverage whenever that changes, also
over what was chosen in its panel. A saved plan keeps its type, and so its columns.

**The description** of an active or inactive plan is put together (`TPM.MakeCurrentRows`), each part in a line of its own unless it says otherwise:

1. The name for patients (`ProcedureCodes.GetLaymanTerm`), with ` #` and the teeth when it has a range of teeth. A Canadian lab procedure begins with `^ ^`.
2. With the box *Use Ins Max and Deduct*: the notes of the estimates; "Estimated as of" and the day, when its appointment's day counts and is another one than the
   page's.
3. With the same box, for each coverage with a deductible: "Pri Deduct Applied: " or "Sec Deduct Applied: " and the amount.
4. On the same line: " - Frequency Limitation" or " - Over Annual Max" for a discount plan; for insurance " - " and the short reason, when a frequency limit makes it
   0. The whole sentence of each plan shows when the mouse rests on the cell (`TpFrequencyReason`).
5. "Tax Est: " and the amount, when there is tax and no column for it.

Of a saved plan it is the stored text.

**`[PreAuth]`** in red stands before the description, or before the code when there is no description, of a procedure for which a carrier's list or the practice's
wants a preauthorization and there is none (`ControlTreat.PreAuth.cs`). Only in active and inactive plans. When the provider has asked for one that isn't sent yet,
`[PreAuth on its way]` stands there in grey instead; for one the provider declined, or that went out, there is no mark (`predetermination`).

**Order of the rows**

| Plan | Order |
|---|---|
| Active, inactive | By the priority's place among the definitions, none last; then by tooth if *Tooth* is chosen; then by date, then by number. A Canadian lab procedure stands below its own |
| Saved | As it was saved |

**Subtotal** stands below each group of one priority, bold, with a line, in the color of the priority. **Total** stands at the end, bold. Each row has the color of
its priority. Rows that aren't billed to insurance don't count in *Allowed*.

### The Show boxes (tab *Show*)

They choose columns and rows. Only the first changes amounts and texts.

| Box | At opening | Effect |
|---|---|---|
| Use Ins Max and Deduct | on | Insurance and patient's part with the annual maximum and deductible, or without. What a frequency limit makes 0 stays 0 without them too, and an amount that somebody entered over such a limit counts in both. Hidden when the patient has no insurance, or the practice hides insurance (`EasyHideInsurance`) |
| Fees | on | Column Fee. Switching it also switches Insurance Estimates, Discount, Subtotals and Totals along |
| Insurance Estimates | by rule | Columns Allowed, Pri Ins, Sec Ins or DPlan. Hidden when the practice hides insurance |
| Discount | by rule | Column Discount |
| Subtotals, Totals | on | Those rows |
| Graphical Completed Tx | preference `TreatPlanShowCompleted` | Completed work in the tooth chart **on paper**. Nothing on the screen. Not there in a medical clinic |

**By rule** (`CT.CheckBoxesByRule`, `CT.PlanClicked`, `CT.FinishTP`), at each opening of a patient and each click on a plan:

- *Insurance Estimates* goes on with insurance (if Fees is on) or with a discount plan, and off with neither. A click on a plan with an insurance amount or an
  allowed fee switches it on.
- *Discount* goes on, and off again when no row of the plan has a discount.
- Who switches one of the two off is asked whether the rule shall stop for the rest of the session.

### Sort by (tab *Sort by*)

*Tooth* or *Order Entered*, within priority and date as above. It starts from the preference `TreatPlanSortByTooth`, holds for this computer until the program is
closed, and moves rows only: the amounts are worked out in the practice's order, whatever is chosen here. Gone when the practice uses random keys.

### Estimates as of

A date with the button *Refresh*. Both only with the preference `InsChecksFrequency`. Everything is then shown as of that day: amounts, frequency limits, benefits. A
procedure on a scheduled appointment counts as of its own day all the same (`TpEstimateDates`). Another day than today is only looked at: nothing of it is stored.

### Priorities (list *Set Priority*)

"no priority", then the definitions *Tx Priorities* that aren't hidden. A click sets it at once for the selected procedures. Off for a plan that the patient or the
practice signed.

### Benefits

| The patient has | Shown |
|---|---|
| Insurance, or nothing | **Family Insurance**: annual maximum, deductible. **Individual Insurance**: annual maximum, deductible, deductible remaining, used, pending, remaining. Each for the first and the second coverage; a field stays empty where there is no such amount |
| A discount plan | **Discount Plan**: annual maximum, adjustments used, remaining. Empty on a day without the plan |

`DashFamilyInsurance`, `DashIndividualInsurance`, `DashIndividualDiscount`. **Ins Rem** shows only in Canada. It opens *Insurance Remaining* (`FormInsRemain`): the
same figures as of today and a list *Time Units Remaining* (carrier, subscriber, category, quantity, used, remaining).

### Preauthorizations (grid *Pre Authorizations*)

Date sent, carrier ("Unknown" when the plan is gone), status as its letter; by date sent. A click selects its procedures in the active or inactive plan that is
shown. A double click opens the claim.

### The note

Of the selected plan, below the procedures. It can be typed into, except: a saved plan that is signed, a saved plan without the permission `TreatPlanEdit` for its
date, and the plan "Unassigned". It takes dates, quick notes and auto notes like every note field.

### Toolbar and buttons

| Button | Works on | Permission | Off |
|---|---|---|---|
| PreAuthorization | Selected procedures of an active or inactive plan | `ClaimView` | No plan |
| Discount | The same; all when none is selected | `AdjustmentCreate` today, for the type in `TreatPlanDiscountAdjustmentType` | No plan |
| Update Fees | All planned procedures of the patient | `TPModule` | No plan |
| LabCase | Selected procedures | The neighbor's | Never |
| Consent, with the practice's consent forms as its menu | Selected procedures | The neighbor's | Never |
| Print TP | The plan | `TPModule` | No plan |
| Email TP | The plan | `EmailSend` | No plan |
| Sign TP | A saved plan | `TreatPlanSign` for its date, asked there | No plan |
| Add Procs | The active plan | `ChartModule` | No patient. On when there is no plan yet |
| The practice's program links | The patient and the selected procedures | The link's | |
| New TP | | `TPModule` or `ChartModule` | No patient |
| Save TP | Selected procedures of an active or inactive plan; all when none is selected | `TPModule` or `TreatPlanEdit` | No plan |
| Delete | Selected procedures of the active plan | `ProcDelete` for the day each was entered | Never; it says why it can't |
| Plan Appt | Selected procedures of the active plan | `AppointmentCreate` | Not there with a certain outside record system (eCW) |
| Plan + Release | The same, and opens the new planned appointment at its part *Scheduling* | The same | The same, and without an API address |

While another patient is on the way, and while the plans are brought in step, neither the lists nor the toolbar take a command (`CT.Reads`, `IsHoldingCommands`).

### The windows behind it

**A current plan** (`FormTreatPlanCurEdit`; double click on an active or inactive plan, or New TP)

- Heading, note, plan type (Insurance or Discount; a new plan has the patient's kind), and two lists: *Treatment Planned Procedures* and *Available Procedures*, with
  arrows between them.
- Columns of both: status, tooth, surface, code, description, **TPs** (on how many plans, "Unassigned" not counted), **Apt** (a letter for the appointment and one
  for the planned one: `U` unscheduled, `S` scheduled, `C` complete, `B` broken, `P` planned).
- Order of both: inactive-planned before planned, then by the procedure's own priority (none last), teeth, code and number; a Canadian lab procedure below its own
  (`ProcedureLogic.CompareProcedures`).
- Right click on a procedure: *Go To Appointment*, *Go To Planned Appointment*, where there is one.
- *Make Active Treatment Plan*, *Delete*, *Save*. Of the active plan the first two are off. Of "Unassigned" there is only its list and *Make Active*.

**A saved plan** (`FormTreatPlanEdit`; double click on a saved plan)

- Date, heading, note, responsible party (not there when the practice hides public health, `EasyHidePublicHealth`), presenter, who entered it, and the stored
  document with *View* and *Detach* if there is one. "(Missing Document)" or "(Unreachable File)" where it can't be found.
- *Clear Signature* when it is signed, *Delete*, *Save*.

| State | What can be changed |
|---|---|
| Not signed, `TreatPlanEdit` for its date | All; the presenter only with `TreatPlanPresenterEdit` |
| Not signed, only `TreatPlanSign` for its date | The heading; with `TreatPlanPresenterEdit` the presenter too |
| Signed by the patient or the practice | Nothing until *Clear Signature*, which needs `TreatPlanEdit` |

**A row of a saved plan** (`FormProcTPEdit`; double click on the row): priority, tooth, surface, code, description, abbreviation, fee, allowed, primary, secondary,
discount, patient portion, prognosis, diagnosis. Off when the plan is signed, which a red line says, or without `TreatPlanEdit` for its date. The fee also needs
`ProcTPEditFee`; the field says so. An empty *allowed* means "not billed to insurance" (stored as -1, shown as `X`, in no sum); 0 is 0. No tooth and surface in a
medical clinic.

**Add Procs** (`FormTreatPlanAddProcs`): a field for a code, *Search Codes*, the Chart's quick buttons, a priority for all, and the list of what will be added: code,
description, area, tooth, surface or area, and a notice, which says "Ready", how many procedures it makes, or in red what is missing.

**Discount** (`FormTreatmentPlanDiscount`): one field, percent, filled from the preference `TreatPlanDiscountPercent`. It is taken of the fee for all units, to the
cent, half a cent up, and replaces a discount that is there. 0 clears discounts.

### Nobody, somebody gone, and much

| Case | What happens |
|---|---|
| No patient | Empty lists; everything off but Lab Case and Consent, which ask for a patient |
| No plan | Empty lists, empty note. Only New TP and Add Procs work; Add Procs then makes the active plan |
| Archived patient, without `ArchivedPatientSelect` | Nothing is shown and nobody is selected. With the permission it is as for everybody, but a planned appointment is refused, as for a deceased one |
| Deleted patient | "Selected patient has been deleted by another workstation."; nobody is selected, and the name leaves the list of recent patients |
| More than five active and inactive plans, or more than 200 rows on them | The API sends the rows of the first plan only. The others are asked for when they are clicked |
| More than ten saved plans | The rows of the newest ten come; the others when clicked |
| A procedure whose code is gone | What the API answers, the specification doesn't say |

## What it checks and asks

In the order in which the Windows app does it. **API** in the last column: the API refuses or asks the same, so the page only passes it on.

### Procedures and plans

| When | Check or question | Then | Who |
|---|---|---|---|
| Priority, saved plan | Signed | The list is off | API `plan_signed` |
| | No `TreatPlanEdit` for the plan's date | Refused | API |
| Discount | No permission for this type of adjustment; then: a saved plan; then: no procedures | Refused, each in its words | Page before the click, API |
| | The percent is no number | "Percent is invalid..." | Page |
| | One has a discount already | "...This will overwrite current discount values..." Yes, No | API, question `discount_exists` |
| | One belongs to an ortho case | Left out; the number of them is told afterwards | API, `Warnings` |
| Update Fees | *Estimates as of* is another day | It is set to today first | Page |
| | A saved plan is shown | Refused | Page, API `saved_plan` |
| | "Update the fees and insurance estimates of **all** this patient's treatment planned procedures, on every current treatment plan, to the current fees?" OK, Cancel | | Page |
| Delete | Not the active plan: "...A saved plan is a record and does not change."; nothing selected | Refused | Page |
| | "Delete n procedures from the treatment plan?", with code and name when it is one. Yes, No | | Page |
| | An appointment would lose a procedure that its type or the practice requires | Nothing is deleted | API `required_procedure`, `last_on_appointment` |
| | Complete or locked; in an ortho case; no `ProcDelete`; the last on a preauthorization; with payments; refused for another reason | These are skipped, the rest is deleted, and a message says how many for each reason | API, `Skipped` |
| Add Procs | An active plan exists and isn't selected | "Select the Active treatment plan first..." | Page |
| | A code: unknown, a group note, in a hidden category | Not taken into the list | Page, API |
| | Each row: tooth, surfaces, quadrant, arch, sextant as the code needs them, and nothing it can't use | The Windows app says it in the row while one types. Here *Add to Plan* sends all rows; when something lacks, nothing is written, and each row says what it lacks. What was picked stays | API |
| | The plan is gone or not active any more | Refused; what was picked stays | API |
| | Another code fits better (auto code) | Asked for each: use it, or keep this one. With the preference `ProcEditRequireAutoCodes` the other can't be kept: who declines it adds nothing, and what was picked stays | API, question `auto_code` |
| Plan Appt | Not the active plan, or nothing selected; one is on a planned appointment already | Refused | Page, API |
| | The patient is restricted for scheduling; was merged into another (switch?); is archived or deceased | Refused, asked, refused | `appointment` |
| PreAuthorization | Clearinghouse, plan status, selection, "do not bill", clinic, place of service, $0 procedure | | `predetermination` |

In Add Procs one types teeth as one, a list or a range (`3`, `3,5`, `3-5`), and surfaces, a quadrant, an arch or a sextant. What comes of a row is the API's to
decide, as in the [Chart](chart.md#tab-enter-treatment) ([decisions.md](../decisions.md#26-entering-procedures)).

### A current plan's panel

| When | Check or question | Then |
|---|---|---|
| Taking off | Active plan, and the procedure is on an appointment or a planned one | Stays, said once: "Not allowed to move procedures to Available Procedures that are attached to an Appointment.", or "... to a Planned Appointment." |
| Make Active | | Nothing is saved yet. The heading changes to "Active Treatment Plan" if the program had named the plan, and all procedures on appointments join it |
| Save | Heading empty or too long | Refused |
| | The heading, note or type was changed by somebody else meanwhile | Refused |
| | A procedure was completed, or put on an appointment, meanwhile | Left out, or taken in, before the plan is saved |
| | Somebody else has put procedures on the plan, or taken them off, since the panel opened | That stays so, beside one's own changes. The plan is read right before the save, and only what one has added or taken off oneself is changed in it |
| Delete | The active plan; without `TPModule`, `ChartModule` or `TreatPlanEdit` | Refused. Otherwise asked first: nothing brings it back |

### A saved plan and its rows

| When | Check or question | Then |
|---|---|---|
| Save | Heading empty; date wrong; date empty | Refused |
| | Signed, cleared, changed or deleted by somebody else meanwhile | Refused, each in its words. Nothing is saved |
| | Nothing changed | Nothing is sent |
| Delete | No `TreatPlanEdit` for its date; signed: "Clear the signature first."; cleared but not saved: "...Save first, then delete the plan." | Refused. Otherwise asked first |
| Row: Save | An amount is no number; a text too long | Refused |
| Row: Delete | | Asked first |

### The note, and leaving

The note is saved when one leaves its field, and before Print, Email, Sign and Save TP, which don't go on when it couldn't be saved. Also at another patient, another
module and when the program closes (`CT.UpdateTPNoteIfNeeded`).

| Case | Then |
|---|---|
| Somebody else changed the same note | Asked whose stays. Theirs is shown if one keeps it |
| The plan was signed meanwhile, or the right is missing | Not saved; the text is shown in the message with the patient's name and the plan, so that it can be copied |
| The API doesn't answer | The same, and the text stays in its field |
| The plan was deleted | Nothing |

### Save TP

1. An active or inactive plan must be selected; else a message says so.
2. None selected: all rows are selected.
3. With the preference `TreatPlanPromptSave`: "Save Treatment Plan as" with the plan's heading, and ` (1)`, ` (2)` behind it until no saved plan has that name. An
   empty name is refused. Without the preference the heading is taken as it is.
4. After it the new plan is selected.

In the web app the API makes the rows. The page sends the procedures by number, the patient's sum that is shown (`ExpectedPatAmt`), whether it is shown without the
maximum and deductible, and the day (`AsOf`). If the sum isn't what the API works out, nothing is saved (409 `plan_changed`): the page shows the new amounts, says
so, and waits for another click.

**No answer to a save that makes something new** (Save TP, New TP, Add Procs): it may have been done. The page says so, never sends it again by itself, and shows the
plans as they are now before one saves again, so that there are not two ([design.md](../design.md#7-two-people-one-record)).

### Print TP, Email TP

1. A plan must be selected, and the note saved.
2. The plan is read once more, with its signatures and the tooth chart. Gone: "This treatment plan was deleted by someone else."
3. **Saved, signed by the patient, with the preference `TreatPlanSaveSignedToPdf` and its file there:** the stored PDF opens, or goes with the e-mail. Nothing is
   drawn.
4. Else the practice's *Treatment Plan* layout is filled (the clinic's, else the practice's) and printed, or goes with the e-mail.
5. A copy of what was drawn is filed in the patient's images, once in every visible category that is marked for treatment plans (`ItemValue` has `R`); in none when
   none is marked. That is done with **Print** in the viewer and with sending the e-mail, not with looking.

The e-mail goes to the patient's address, from the clinic's, with the subject "Treatment Plan" and the file `TreatmentPlan.pdf`.

**On the paper** (`SheetFiller.FillFieldsForTreatPlan`, `SheetDataTableUtil.GetTable_TreatPlanMain`): heading; practice or clinic with its phone, the patient's
formal name and birth date, the responsible party, and the plan's date or today; the tooth chart; the procedures in the grid's columns without Predet and Appt;
family and individual benefits, only with the box Insurance Estimates; the note; signatures with typed names and dates; the patient's sum. Without the preference
`TreatPlanItemized` amounts stand only in the rows Subtotal and Total. The Show boxes decide as on the screen.

**Classic view.** For plans saved before the practice's update to version 17.1 a third tab *Printing* offers "Print using classic view", a layout that is fixed in
the program (`CT.CreateDocument`). Left out in the web app.

### Sign TP

The note is saved first. Then, before the signing window opens: only a saved plan; not one the patient declined; a signed one whose PDF is there opens that PDF; a
lost file is asked about. All of this is the neighbor's. This page only offers the button and says for an active or inactive plan: "You may only sign a saved TP".

**Which plans are options of one choice:** all saved plans of the patient that are neither signed nor declined. With the patient's signature on one, `signTreatPlan`
declines the others and makes the plan it was saved from the active one. Its answer names them, and says when part of that wasn't done.

## What it saves

Every save names this screen, `Openpms-Screen: getTreatPlanModule?PatNum=...` with the same parameters as the page's read, and its answer brings the page anew. The
API writes the audit trail.

| Save | Operation | Checked by | What else it changes |
|---|---|---|---|
| Bring in step, at opening, when the answer says `IsInStep` false; from phase 3 on | `synchronizeTreatPlans` with `StoreEstimates` | | One active plan, made if needed; "Unassigned" made or removed; completed procedures off the plans; each procedure's status, priority and discount plan amount; the stored **estimates** of the active plan |
| Priority | `setTreatPlanPriorities` | | The plan's own priority, or the rows of a saved plan. With the active plan the procedure's priority. The order, so the amounts near a maximum |
| Note | `updateTreatPlan`, `Note` | `If-Match` from `ETags` | |
| New plan | `createTreatPlan` with `ProcNums`, `MakeActive` | | As the next |
| Current plan | `getTreatPlanEdit` right before, then `saveTreatPlanEdit` with `MakeActive` and `ProcNums`: those that are on the plan **now**, with those one has added and without those one has taken off. On the active plan also all that are on an appointment; nowhere what is no longer planned | `If-Match` from the `TreatPlanETag` just read; before that the heading, note and type one has changed are compared with what the panel opened with | Made active: the other one becomes inactive, and is renamed if the program had named it. Procedures on the active plan become planned, the patient's others inactive-planned. Visits that belong together follow |
| Delete a plan | `deleteTreatPlan` | `If-Match` | Saved: its rows. Inactive: its procedures stay planned, and go to "Unassigned" when on no other plan. The stored PDF stays |
| Save TP | `saveTreatPlan` with `ProcNums`, `ExpectedPatAmt`, the heading, and two members to be built ([T2](#what-is-missing)): without the maximum, and `AsOf`. Never `Rows` | `ExpectedPatAmt` | A new saved plan with its rows, made by the API in the practice's order. It takes the note and type of the plan, the patient's responsible party, and who saves as presenter. Nothing else |
| Saved plan | `updateTreatPlan`, only what changed; `ClearSignatures` | `If-Match` | Clearing empties both signatures, typed names and dates. The stored PDF stays until it is detached (`DocNum` 0) |
| A saved row | `updateProcTP`, only what changed; `deleteProcTP` | `If-Match` from `ETags` | Nothing: no other amount follows, and the patient's part isn't worked out anew |
| Discount | `discountProcedures` | `ETags` of the rows | The procedure's discount; one line in the audit trail for each |
| Update Fees | `updateTreatPlanFees` | | Fee, estimates, tax and discount plan amount of every planned procedure of the patient, on active and inactive plans |
| Add Procs | `createProcedures`, `Source` `TreatmentPlan`, status `TP`, `TreatPlanNums` the active plan or left out; each row as a code or quick button with its teeth and surfaces, all rows in one request (to be built, C1 of [chart.md](chart.md#what-is-missing)) | | Fee, provider, clinic and estimates of each. No note: a code's default note waits until the procedure is completed. The active plan, if there was none. The patient's first visit, if there is no completed work and no date yet |
| Delete procedures | `deleteProcedures`, `Source` `TreatmentPlan` | `ETags` of the rows | Their estimates; places on plans and appointments; recalls |
| Planned appointment | `appointment`'s: a draft in its panel, or `createPlannedAppointment` | | Its place after the others; the mark "planned is done" is taken off |
| A printed or e-mailed plan | `uploadDocumentFile`, then `createDocument`, both with `Origin` `TreatPlan`, once for each category; `logPrinting` | | A document in the patient's images |

**Order.** Only four things are more than one request: the note before Print, Email, Sign and Save TP; filing the copy after the paper is made; the plan read anew
before paper; a current plan read anew before its save. Everything else is one request, also Save with *Make Active*.

**No claim is touched** by any of them, but an estimate stored anew shows in the Account, the Chart and the schedule. The PDF of a signed plan is filed by
`signTreatPlan`, not here.

**With nothing to do nothing is sent:** a panel without a change, a priority without a selected procedure.

## Money: what is stored, what is worked out

| Amount | Active or inactive plan | Saved plan |
|---|---|---|
| Fee | **Stored** with the procedure, for one unit. `FeeAmt` is that times the units | **Stored** in the row |
| Pri Ins, Sec Ins | **Worked out** by the API at each reading, as of the day shown, in the practice's order, each procedure counting what those before it use up. Of the active plan as of today they are also **stored** as estimates, by `synchronizeTreatPlans`, and by nothing else here but Update Fees and Add Procs | **Stored** |
| DPlan | The same way; **stored** with the procedure for the active plan | **Stored** |
| Discount | The write-offs are estimates, worked out as above. The procedure's own discount is **stored** | **Stored**, one sum |
| Pat | **Worked out**, never stored: fee, less insurances or discount plan, less write-offs and own discount, and tax; never below 0 | **Stored**, and only changed by hand |
| Allowed, Cat% UCR, Tax Est | **Worked out**; the tax is also stored with the procedure | **Stored** |
| Subtotal, Total | Sums of the rows | Sums of the rows |
| Benefits | **Worked out** at each reading, as of the day shown | The patient's of now, not those of the saved day |

**What the page takes from the answer.** Of each row of `getTreatPlanModule`, without working anything out:

| Column | *Use Ins Max and Deduct* on | off |
|---|---|---|
| Fee, Cat% UCR, Tax Est | `FeeAmt`, `CatPercUCR`, `TaxAmt` | the same |
| Allowed | `FeeAllowed`; `null` shows `X`. 0.00 for a patient without insurance, and when the first plan's carrier has no allowed fee | the same |
| Pri Ins, Sec Ins | `InsEst` of the first and second of `PatPlans`, found in `Coverages` by plan and subscriber. Without insurance, Pri Ins is `DiscountPlanAmt` | `BaseEst` |
| DPlan | As Pri Ins | the same |
| Pat | `PatAmt` | `PatAmtWithoutMax` |

**What has to be added up.** The column Discount is `WriteOff` and `ProcDiscount`; where the practice shows both Cat% UCR and Fee and the first plan is a category
percentage plan (`PlanType` empty), also what `CatPercUCR` is above `FeeAmt`. That last part is **not** in Pat, so the columns of a row need not add up. Subtotals
and totals are sums of the rows as shown. The specification leaves all of these to the client; [design.md](../design.md#5-how-data-comes-to-the-screen) says that the
page works out nothing that is saved or printed. That holds here: sums and the column Discount are added up for the screen only. What is saved the API works out
(`ProcNums`), and what is printed comes from `fillSheet`.

## What an event refreshes

- **Which events** stands in the specification (`x-changed-by` of `getTreatPlanModule`) and comes with the generated table. By the patient's number: patient, plans
  and their rows, procedures, estimates, claims, coverage, adjustments, appointments, ortho, documents, tooth marks, popups. For all: insurance plans, benefits,
  carriers, fees, codes, definitions, providers, clinics, discount plans. Also the day, the person's rights, and a list of preferences.
- **Everybody whose claims count** toward a family limit is in `Covers`; an event of theirs counts too.
- **What stays** when the same patient is drawn again (`CT.Reads`, `TreatView`): the plan, by its number, else the first; the selected rows; where the list is
  scrolled; the boxes as somebody left them; a note that is being typed.
- **A note being typed on a plan that was signed or deleted meanwhile** is not lost: it is shown with the patient's name and the heading, to be copied.
- **Rows with a version** (`ETags`): when one of them was changed meanwhile, Discount and Delete do nothing at all (412 `changed`), and the page shows the new state.
- **An open panel** is not overwritten. It gets the line "Changed by someone else just now" ([design.md](../design.md#7-two-people-one-record)).
- The Windows app closed a window with the plan gone; the page does it the same way: the panel says "This treatment plan was deleted by someone else" and keeps what
  was typed.

## Keyboard of the old window

| Key | Where | Does |
|---|---|---|
| `Delete` | Procedures | The button Delete |
| `Space` | Procedures | Decides the selected rows' predeterminations (`predetermination`) |
| `Alt+S` | Every window with Save | Save |
| `Alt+A` | Add Procs | Add to Plan |
| `Enter` | Add Procs, field Code | Add |
| `Ctrl+D`, `Ctrl+Q` | Note | Insert the date, a quick note |

No other key of its own. In the question before deleting, Enter means Yes.

## Operations

"Called" names what the Windows app calls for the same when it reads and saves through the API (`OpenPmsDentalBusiness/Api/TreatPlans`, `Api/Procs`).

### Reading

| Use | Operation | | Called |
|---|---|---|---|
| **At opening:** everything above | `getTreatPlanModule`, `GET /treatplanmodules/{PatNum}`, `Parts` `Summary,PreAuths,SavedRows`; `PopUps` too if the frame takes them from here; `AsOf` only for another day | there | the same |
| Lists: definitions, display fields, codes, providers, clinics, carriers, preferences, layouts, program links, users | `getReferenceData`, in memory already | there | the same |
| Later: the rows of a plan with `IsRowsLeftOut` | `getTreatPlanModule` with `TreatPlanNum`. Only that plan has rows then, so it is kept beside the first answer, not in its place | there | the same |
| Before paper or e-mail | `getTreatPlanModule` with `TreatPlanNum`, `Parts` `SavedRows,Signatures,ToothChart`; for a current plan `ToothChart` | there | the same |
| Panel of a current or a new plan, and once more right before its save | `getTreatPlanEdit`, `GET /patients/{PatNum}/TreatPlanEdit` | there | the same |
| Panel of a saved plan | `getTreatPlan`, `GET /treatplans/{TreatPlanNum}` | there | the same |
| The stored PDF | `getDocumentFile`, `GET /documents/{DocNum}/File` | there | opens the file |
| Quick buttons in Add Procs | `listProcButtonQuicks`, `GET /procbuttonquicks` | there | the same |
| Insurance remaining, with services by number | `getPatientInsuranceSummary`, `GET /patplans/Summary` | there | the same |
| The state of predeterminations | `listWorkflowPredeterminations` | there; the neighbor's | the same |

**The audit trail.** Reading the module counts as opening the patient's record. The second and later readings of the same patient are no new opening, so they go with
`Openpms-Background: true`. Where a click caused one, the page also tells `/app/active` that somebody is there.

### Saving

| Use | Operation | | Called |
|---|---|---|---|
| In step | `synchronizeTreatPlans`, `POST /treatplans/Synchronize` | there | the same |
| Priorities | `setTreatPlanPriorities`, `POST /treatplans/Priorities` | there | the same |
| Note; a saved plan; clear the signatures | `updateTreatPlan`, `PUT /treatplans/{TreatPlanNum}` | there | the same |
| New TP | `createTreatPlan`, `POST /treatplans` | there | the same |
| Current plan, Make Active | `saveTreatPlanEdit`, `POST /treatplans/{TreatPlanNum}/Edit` | there | the same |
| Delete a plan | `deleteTreatPlan`, `DELETE /treatplans/{TreatPlanNum}` | there | the same |
| Save TP | `saveTreatPlan`, `POST /treatplans/{TreatPlanNum}/Save` | there; [two members](#what-is-missing) decided, to be built | the same, but with `Rows` |
| A row of a saved plan | `updateProcTP`, `deleteProcTP`, `/proctps/{ProcTPNum}` | there | the same |
| Discount | `discountProcedures`, `POST /procedurelogs/Discount` | there | the same |
| Update Fees | `updateTreatPlanFees`, `POST /procedurelogs/UpdateFees` | there | the same |
| Add Procs | `createProcedures`, `POST /procedurelogs/Batch` | there; by code or button with teeth and surfaces decided, to be built (C1) | the same, with finished entries |
| Delete procedures | `deleteProcedures`, `POST /procedurelogs/Remove` | there | the same |
| Planned appointment without its panel | `createPlannedAppointment`, `POST /appointments/Planned` | there | opens the window first |
| File the printed copy | `uploadDocumentFile`, `createDocument` | there | writes the file itself, or the same |
| "It was printed" | `logPrinting`: `Kind` `Sheet` with the day, the layout and the patient; for the stored PDF of a signed plan `SignedTreatPlan` | there | the same |
| Fill the practice's layout for the paper | `fillSheet`, `POST /sheets/Fill`, for the kind Treatment Plan | [decided](#what-is-missing), to be built | from the database |

### What is missing

All are **decided** (2026-12-31) and to be built in the API, T1 and T2 before phase 3. The same rows are in [parity.md](../parity.md#operations-that-are-missing).

| | For | What there is | Decided | Kind | Phase |
|---|---|---|---|---|---|
| T1 | The paper of a treatment plan, here and in `treatment-sign` | `fillSheet` refuses this kind (422 `not_filled_here`) and says such paper comes from an operation of its own. There is none. `getTreatPlanModule` has the rows, the tooth chart and the signatures, but not the layout's other fields, nor the grids in words with their sums | `fillSheet` takes a `TreatmentPlan` layout with `TreatPlanNum` and the Show boxes, and fills its fields and the grids, Subtotal and Total among them | A kind of an existing one | 3 |
| T2 | Save TP, when what is shown isn't as of today with maximum and deductible | `saveTreatPlan` with `ProcNums` saves only that. Anything else went with `Rows`, made by the client | Two more members of `saveTreatPlan`: without the maximum, and `AsOf`. The page doesn't use `Rows` | Members | 3 |
| T3 | The mark `[PreAuth]` at a procedure whose saved plans the patient has all declined | `listWorkflowPredeterminations` lists a procedure only when the provider has decided something on it, or when it is in a preauthorization. Only then it can say `DeclinedOption` | It lists an undecided procedure too when its state is `DeclinedOption`. Until then the mark stays ([known differences](../parity.md#known-differences)) | A value | 1 |
| T4 | Create Preauth Now in `predetermination`, and that what the provider decided goes by itself | `decideWorkflowPredeterminations` only records the decision. Which preauthorization is made of it, sending it, and the report of what stopped it are steps of the Windows app, over `createClaimsFromProcedures`, `sendClaims` and `reportWorkflowPredeterminationNotSent`. One that lapsed isn't asked for again by a decision | With the server after 1.0.0, to be decided: one action for a patient that makes and sends what is decided, lapsed ones too when asked, and says what was stopped and why; and a job of the server that does it after the quiet time. Until then the page decides, and the Windows app sends it with its next catch-up | New | 5 |
| T5 | Signing exactly what was shown | `signTreatPlan` takes `ExpectedKeyText`, by which the plan and its rows are known to be as they were read. No read answers it | With the server after 1.0.0, to be decided: `KeyText` in `getTreatPlan`. Until then the page sends `If-Match` and the patient's sum | A value | 3 |

Add Procs waits for C1 of [chart.md](chart.md#what-is-missing), which takes a code or a button with teeth and surfaces; it must take several in one request. Everything
else of this page is there. Only the neighbor `predetermination` needs a new operation (T4): what it does has rules of its own, which stand in the Windows app alone.

## The page

Address: `/patients/912/treatment-plan?plan=5531&asOf=2027-01-12`. Without `plan` the first one; `asOf` only where the practice checks frequencies. Title of the tab:
"Treatment Plan 912". Boxes, sort order and selected rows are not in the address.

**Wide screen**

```text
+-patient bar (the frame's) ----------------------------------------------------------------------------+
| PreAuthorization  Discount  Update Fees  Lab Case  Consent v  Print TP  Email TP  Sign TP  Add Procs  |
| the practice's program links                                                                          |
+-Treatment Plans ---------------------------------------------------------+-Pre Authorizations --------+
| Date        Status   Heading                  Signed          [New TP]   | Date Sent   Carrier  St.   |
|             Active   Active Treatment Plan                               | 12/02/2026  Sample   R     |
| 12/14/2026  Saved    Crown option             X                          |                            |
+-Active Treatment Plan ---------------------------------------------------+-Set Priority --------------+
| Estimates as of [12/31/2026]                                2 selected   | [no priority] [1] [2]      |
| [Save TP] [Delete] [Plan Appt] [Plan + Release] [Schedule]               | [Next visit] [Wait]        |
|                                                                          | +- Show                    |
| Priority Tth Surf Code   Description      Fee Pri Ins Discount      Pat  | [x] Use Ins Max and Deduct |
| 1        3   MO   EX001  Sample filling 200.00  120.00    30.00    50.00 | [x] Fees  [x] Ins Est ...  |
|                          Subtotal       200.00  120.00    30.00    50.00 | Sort by: Tooth | Entered   |
| 2        14       EX002  Sample crown   900.00  400.00   100.00   400.00 | +- Benefits                |
|                          Subtotal       900.00  400.00   100.00   400.00 |             Pri      Sec   |
|                          Total        1,100.00  520.00   130.00   450.00 | Family     ...             |
+-Note --------------------------------------------------------------------+----------------------------+
| ...                                                                      | Individual ...             |
+--------------------------------------------------------------------------+----------------------------+
```

A panel opens over the right column; the plans, the procedures and the note stay in view.

**Tablet**

```text
| patient bar                          |
| [Active Treatment Plan v]   [New TP] |   plans as one choice field
| As of ...        Show v     Sort v   |
| [ ] 1  #3 MO  Sample filling   50.00 |   priority, tooth, description, Pat; a tap on the arrow
| [ ] 2  #14    Sample crown    400.00 |   opens the other columns below the row
|        Total                  450.00 |
| > Note   > Benefits   > Pre Authorizations      sections, closed at first
| 2 selected: Priority v  Schedule  Save TP  ...  |   at the bottom, when rows are ticked
```

| Part of the page | Shared part |
|---|---|
| Plans, procedures, preauthorizations, the two lists of a plan | `Grid`. Procedures with `menu` and `onOpen`; boxes to tick come by themselves on touch |
| Toolbar, buttons | `Button`, `MenuButton`; `needs` for the permission, `why` for "Select the active plan first" |
| Set Priority | Buttons that are always in view, so that it stays at two steps: rows, then priority. In the definitions' colors (`colors.ts`). Also in the right-click menu |
| Show, sort, day, note | `CheckField`, `ChoiceField`, `DateField`, `NoteField` |
| A current plan, a saved plan, a saved row, Add Procs, insurance remaining | `Panel` with `Section`. The plan's panel needs width for two lists: below each other, each with a filter, and the buttons **Add** and **Take off** |
| Discount, the name of Save TP, the questions | `Dialog`, `useAsk` |
| Loading, nobody, failures, "not in step" | `Loading`, `Empty`, `Failed`, `Bar` |
| Keys | `useKeys`: `Delete`, `Ctrl+S` in a panel, `Ctrl+Enter` |

**Asked of whoever looks after the shared parts**

1. `Grid`: rows that are no records (Subtotal, Total): not selectable, not counted, not moved by sorting. A click on a column's head must either be off for this grid
   or sort within a priority only.
2. `Grid`: a text for one cell that shows when the mouse rests on it or on a tap (the whole frequency sentence).
3. Columns from the practice's *Display Fields*, with what one person arranges on top of it (G1 of [parity.md](../parity.md#operations-that-are-missing)).
4. `NoteField` with date, quick notes and auto notes.

**How it behaves where the web differs**

- **Schedule** is new ([ui.md](../ui.md#five-everyday-tasks), task 2): the appointment book opens beside with the selected procedures. Plan Appt stays for a visit
  without a day.
- **Nothing waits for `synchronizeTreatPlans`.** The page shows the answer, then sends it once in the background if `IsInStep` is false, the day is today and the
  phase allows saving. Until its answer is there the buttons that change something wait. If it says why it couldn't, a `Bar` above the plans says it.
- **Deleting a plan or a saved row asks first**, as nothing brings it back.
- **Priority** is saved at once, with **Undo** for ten seconds: the same operation with the priorities from before.
- **The note** is saved when one leaves it, and says "Saved".
- **Save TP** keeps the practice's order, also when somebody has sorted the list another way.
- **No selection means all** for Discount and Save TP, as before. The dialog says it: "All 7 procedures of this plan".
- **"Estimates as of" begins with today for each patient.**
- **Another patient's plan can't be changed by mistake:** each save names the plan and patient that the page shows.

## Where each old function went

| Old function | New place |
|---|---|
| **Toolbar** PreAuthorization | The same button; `predetermination`, phase 5 |
| Discount | The same button, a dialog |
| Update Fees | The same button, with its question |
| LabCase | Button Lab Case; `lab-case` |
| Consent, and its menu of forms | Button Consent with the same menu; `form-fill`, with the selected procedures |
| Print TP | The same button. The PDF opens in the viewer and is printed from there ([design.md](../design.md#10-printing-and-pdf)) |
| Email TP | The same button; `email-compose` with the PDF |
| Sign TP | The same button; `treatment-sign` |
| Add Procs | The same button, a panel |
| Program links | The same place in the toolbar |
| **Buttons** New TP | The same, above the plans; the panel of a plan |
| Save TP | The same, above the procedures |
| Delete | The same, and in the right-click menu |
| Refresh | Left out: the page keeps itself current, and another day loads at once |
| Plan Appt | The same |
| Plan + Release | The same; opens `appointment` at its part Scheduling |
| Ins Rem | Link **Insurance remaining** at Benefits, for everybody: the page needs no country for it. The panel is `patient-insurance`'s |
| **Plans** click | The same |
| Double click | The same, Enter, or **Edit** in the menu: the panel |
| **Procedures** click, `Ctrl`, `Shift`, drag over rows | The same |
| A click on a Canadian lab procedure or its own selects all that belong together | The same |
| Double click, active or inactive plan | `procedure`, as a panel; afterwards plan and row are selected as before |
| Double click, saved plan | The panel of the row |
| Right click: *Withdraw Predetermination...* | `predetermination` |
| Right click: copy cell, copy rows | The grid's own: `Ctrl+C` copies as a table |
| Mouse rests on the description or Predet | The same; on a tablet a tap |
| `Delete` key | The same |
| `Space` on Predet | `predetermination`. In the web's grid Space selects, so it needs another key there |
| **Preauthorizations** click selects its procedures | The same |
| Double click | `claim` |
| Right click: four entries for attachments | `claim-attachments` |
| **Set Priority** click | Buttons at the right, the right-click menu, on a tablet the bar at the bottom |
| **Tab Show** all seven boxes | Section Show at the right, same names and same rules. *Graphical Completed Tx* there too, with "on paper" |
| The question whether the rule shall stop for the session | Left out ([decided](#decided)): a box that somebody switched stays as it is until they sign out |
| **Tab Sort by** | Below Show; as long as the page lives |
| **Tab Printing**, classic view | Left out ([decided](#decided)): such plans print with the practice's layout |
| **Estimates as of** | The same, above the procedures, and in the address |
| **Family, Individual, Discount Plan** boxes | Section Benefits |
| **Note**, with right-click menu | The same field; its menu is the shared note field's |
| **A current plan** heading, note, type | The panel's fields |
| Arrows left and right | **Add**, **Take off**; a double click or Enter does the same |
| Go To Appointment, Go To Planned Appointment | Right-click menu and a link in the column Apt; `appointment` |
| Make Active Treatment Plan | Button in the panel, saved with Save |
| Delete, Save | The panel's |
| **A saved plan** date, heading, note | The panel's fields |
| Responsible party: Pick, Clear | A field that finds patients, with a cross to empty it |
| Presenter `...` | A choice field with "none" |
| User Entry | A line in the panel |
| Clear Signature | Button in the panel, saved with Save |
| Saved Document: View, Detach | A link that opens the PDF, and a button |
| **A saved row** all fields, Delete, Save | The panel of the row |
| **Add Procs** code, Add, Search Codes, quick buttons, list, Remove, Priority, Add to Plan | The panel. Search is in the field itself, by code and name |
| The notice in each row | What the API found missing, after *Add to Plan*. "Ready" and the number of procedures before that: left out, as the rule for it is the API's |
| **Discount** percent, Save | The dialog |
| Save TP while an outside record system is connected (eCW): duplicate check, a message with the PDF, Plan Appt hidden | Not built ([decided](#decided)); says "In the Windows app" |
| A part of a plug-in of the Windows app (`Plugins.HookAddCode`) | Left out: such plug-ins are programs for Windows |
| Chart: button New TP | The panel of a new plan, opened from there |

## Decided

On 2026-12-31.

| | What | Decided |
|---|---|---|
| 1 | What Save TP sends | `ProcNums` with `ExpectedPatAmt`, and two new members: without the maximum, and `AsOf` (T2). Not `Rows` |
| 2 | Who fills the paper | The API: `fillSheet` with the kind Treatment Plan (T1), for `treatment-sign` as well |
| 3 | The classic view, for plans saved before version 17.1 | Left out. Such plans print with the practice's layout, or from the Windows app as long as it is there |
| 4 | The boxes' rule | The question about the session goes. A box switched by hand stays for that person until they sign out |
| 5 | eCW: the step at Save TP that ends in a message to another program | Says "In the Windows app" until a practice asks for it |
| 6 | When the copy of a printed plan is filed | With **Print** in the viewer and with sending the e-mail, not with looking |
| 7 | `synchronizeTreatPlans` in phase 1 | Not sent. The rows are right without it |
| 8 | Add Procs | By code or quick button with teeth and surfaces. The rules are the API's; when something lacks, nothing is written and all of it is named ([decisions.md](../decisions.md#26-entering-procedures)) |

## Open questions

One, for phase 1: what does `getTreatPlanModule` answer for a patient whose first plan is still to be made, when `synchronizeTreatPlans` isn't sent? There are planned
procedures, but no plan to show them in. The specification doesn't say. To be looked at on the trial server.

## Not read, and not sure

**Read whole:** `ControlTreat.cs` and all its parts with the designer file; `FormTreatPlanCurEdit`, `FormTreatPlanEdit`, `FormProcTPEdit`, `FormTreatPlanDiscount`,
`FormTreatPlanAddProcs`, `FormInsRemain` and their parts, without all designer files; `TreatmentPlanModules` with its parts; `TreatPlanDeclines`,
`TreatPlanProcDelete`, `TreatPlanSigning`, `TreatPlanListGrid`, `TreatPlans`; the three benefit boxes; everything in `Api/TreatPlans` but the calls for signing.

**Read in part or by search:** `ProcAddHelper` (without its last part), `ProcTPs`, `SheetFiller` and `SheetDataTableUtil` (only the treatment plan),
`AppointmentL.CreatePlannedAppt`, `FormInsPlanSelectFam`, the main window where it calls the module, `FormTPsign` (half).

**Not read:** how an estimate is worked out (`Procedures.ComputeEstimates`, `ClaimProcs`, `Benefits`, `DiscountPlans`): the API does it, and the page shows it. Edit
Procedure, Edit Claim, Edit Appointment. The service's code. Nothing was run.

**Not sure**

- What `getTreatPlanModule` answers for a procedure whose code is gone. To be tried on the trial server.
- What `createProcedures` answers when the plan in `TreatPlanNums` was made inactive a moment ago. To be tried on the trial server.
- The keys that every grid and every note field of the Windows app has. They belong to the shared parts.

## Related

[parity.md](../parity.md#treatment-plan) · [ui.md](../ui.md) · [design.md](../design.md) · [plan.md](../plan.md) · [web-server.md](../web-server.md) ·
[decisions.md](../decisions.md)
