# Chart

**What this is.** The plan of one place, `chart` in [judged-pages.tsv](../inventory/judged-pages.tsv), with its two parts `progress-notes` and `tooth-chart`: what
the window of the Windows app shows, checks, asks and saves; the operations; the page; where each old function goes. Steps 1 to 3 of
[the order of work](../plan.md#working-in-parallel).

**Status.** 2027-01-01. In `web/src/modules/chart`: the page to look at, entering treatment, the progress notes with what is done with them, Edit
Procedure, missing and primary teeth, movements, planned appointments, drawing, and the teeth
through time, also large. [What there is](#what-is-built).

**Read from** the Windows app at `08423b3832` and the API's specification at `3e7ade59`. Names like `FillProgNotes` are methods of `ControlChart`
(`OpenPmsDental/Main Modules/ControlChart.cs` and its parts `ControlChart.*.cs`), unless another class is named. What was not read: [the end](#what-was-not-read).

## Contents

1. [What it is for](#what-it-is-for)
2. [What is shown](#what-is-shown)
3. [What it checks and asks](#what-it-checks-and-asks)
4. [What it saves](#what-it-saves)
5. [What an event refreshes](#what-an-event-refreshes)
6. [Keyboard of the old window](#keyboard-of-the-old-window)
7. [Operations](#operations)
8. [The page](#the-page)
9. [Where each old function went](#where-each-old-function-went)
10. [What is built](#what-is-built)
11. [Decided](#decided)
12. [What was not read](#what-was-not-read)

## What it is for

One patient's clinical record on one screen: what is on the teeth, what was found, planned and done, and the notes about it. Findings and treatment are entered here,
notes are written and signed, and the next visits are planned.

| Phase | What of it |
|---|---|
| **1, to look at** | Tooth chart with date slider; progress notes with chart views, boxes, dates, search and audit; patient info; treatment note as text; planned appointments; treatment plans in the Chart; the strip of pictures; large tooth chart. Nothing can be changed; what saves stands in its place and says that it comes later. Opening the plans is a save too (`synchronizeTreatPlans`), so in this phase they are shown as they are stored |
| **3, complete** | Entering treatment; missing and primary teeth, movements, drawing; statuses, deleting, Edit All; group notes, signing, appending; visits; chart views; planned appointments; the treatment note; printing |
| **Later, in other places** | Dictation tab, electronic prescriptions, ortho chart and hardware, EHR and CCD, Communication (phase 7). Their buttons stand here as soon as their places do |

## What is shown

### The parts and where they stand

The built-in layout (`ChartModuleStandardLayout.xml`), at 100 percent:

| Left, 410 wide | Right, from 412 |
|---|---|
| Tooth chart, 410 x 307 | Tabs, 524 x 259: Enter Treatment, Missing/Primary, Dictation (only with dictation), Movements, Planned Appts, Show, Draw, Ortho (by preference) |
| Date slider with its date | **Progress Notes**, to the right and lower edge. In its place: the treatment plans, or the ortho grids |
| One line of text from procedures whose code paints "text below", only while there is any | |
| Treatment note (also called odontogram notes) | |
| Patient Info, to the lower edge | |

Above all of it the toolbar, along the lower edge the tabs of the picture strip. A practice can have layouts of its own (sheets of the kind Chart Module), and each
user picks one (`LayoutToolBar`, `SheetLayoutController`, kept as the user's setting `DynamicChartLayout`). The tooth chart has a grip at its corner: dragged it
grows and the neighbors make room, a double click gives the usual size; kept for each user on that computer (`ControlChart.ToothChartSize.cs`).

### States of the whole

| State | What is shown | Source |
|---|---|---|
| The user hasn't the permission `ChartModule` | Nothing of the patient; the page says which permission is needed | `getChartModule` |
| No patient | All parts empty and off, all toolbar buttons grey, teeth without work | `RefreshModuleScreen`, `IsPatientNull` |
| Waiting for the answer | First nothing new, then "Loading..."; the patient before is never left standing | `ChartStateChanged`, `ChartNoticeShow` |
| No answer | "The chart cannot be shown now", it keeps trying by itself | the same |
| Patient deleted meanwhile | Said in a box, then no patient | `ChartPatientIsGone` |
| Archived patient | Shown to whoever has `ArchivedPatientSelect`, else no patient. All works as with others, but no appointment can be made | `ModuleSelected`, `butPin_Click` |
| Many rows | The newest rows first; older ones come behind the drawn page, and until then the title says "(older entries are being loaded)" or "(... cannot be loaded now)", with a new try every 10 seconds | `ChartReadOlder`, `GetProgNotesTitle` |
| More than 500 rows | Pages of 500 with a bar to turn them. Sorting by a column puts all rows on one page | `FillProgNotesInternal` |
| A clinic that is medical, not dental | No tabs Missing/Primary and Movements, no surface buttons, no Perio Chart, no Tooth Chart button, no "Selected Teeth" | `RefreshModuleScreen`, `LayoutToolBar` |
| Preference `EasyHideClinical` | No Patient Info, no boxes Existing, Referred, Rx, Commlog, Proc Notes, no All and None, no entry statuses but TreatPlan, Complete and Condition, no diagnosis and prognosis | `EasyHideClinicalData` |

**With another patient:** the entry status goes back to TreatPlan where the preference `AutoResetTPEntryStatus` is on, the search is emptied, the list stands at its
end (the newest). **With the same patient** drawn again because something changed, what is selected, typed or scrolled stays (`ChartRedraw`).

### Toolbar

`LayoutToolBar`, `ToolBarMain_ButtonClick`. All are off without a patient.

| Button | Shown | Does |
|---|---|---|
| Print, with a menu | Always; the menu only with documents and dictation: Visit Summary, and Record Visit when the patient has an appointment today of a type that is recorded | [Printing](#printing) |
| New Rx, menu Rx Manage | Always | Permission `RxCreate`, then the choice of a prescription |
| eRx, menu Refresh, Pending Prescriptions, Refill Requests, Transaction Errors | Program link eRx on. The number of things waiting stands on the button; red when the service doesn't answer | Opens the service's page |
| LabCase | Always | A new lab case |
| Perio Chart | Not in a medical clinic | The perio chart |
| Ortho, named after its first tab, menu with the other tabs | Preference `OrthoShowInChart` | The ortho chart |
| Consent, menu with the practice's consent forms | Always | A new sheet; forms with a list of procedures ask for those first |
| Tooth Chart, menu Show Big, Save to Images | Not in a medical clinic | See below |
| Exam Sheet | Always | The patient's exam sheets |
| CCD | In the United States | Summary of care |
| EHR | Preference `ShowFeatureEhr` | EHR |
| HL7 and MedLab, named after their definitions | An HL7 definition is on | Sends the marked (else today's completed) procedures; medical lab results |
| Layout, menu with the layouts and Add/Edit Layouts | Always | Picks a layout; editing needs `Setup` |
| Communication | CRM available to this user | The CRM's page of the patient |
| Program links | Those set for the Chart's toolbar | Opens another program with the patient |
| Commlog | Only with one outside program (eClinicalWorks) | A new commlog. Otherwise it is in the main toolbar |

### Tooth chart

Drawn from two lists: the patient's **tooth marks** (`ToothInitials`) and the **procedures** among the rows of the progress notes. The rules are `ToothChartPainter`
in `WpfControlsOD/UI/ToothChart/ToothChartRelay.cs`. The page needs the same as plain functions that end in the `ChartContent` of
[`web/src/ui/tooth-chart`](../../web/src/ui/tooth-chart/README.md).

**Which procedures** (`GetChartModuleRows`): those the boxes of the progress notes let through (not the search); while the treatment plans are shown, all completed,
existing, referred and conditions, and of the planned ones those on the selected plans.

**The date slider** (`FillTrackSlider`, `ShouldRowShowGraphical`) has one step for each day on which one of these procedures was planned, entered or done, and today.
It stands at today at first. On an earlier day:

- planned later than that day: not drawn;
- completed later, but planned by then: drawn as planned;
- of another status than planned or completed, entered later: not drawn;
- a tooth whose extraction came later is not missing (`GetChartModuleToothInitials`).

**In which order:** primary teeth; then the marks as stored (missing, hidden, turned, tipped, shifted, drawings, texts); then the procedures in the order of the
rows; then ortho hardware of the chosen exam day, if "Show Graphics" is on.

**What each procedure paints** goes by the paint type of its code. Left out: procedures with `HideGraphics`, codes without a paint type, codes for the whole mouth
(but not with `TextBelow`); completed and existing extractions unless the practice's setting for it is on (it is at first).

| Paint type | Drawn | Color |
|---|---|---|
| `FillingDark`, `FillingLight` | Surfaces | dark, light |
| `CrownDark`, `CrownLight` | Crown | dark, light |
| `BridgeDark`, `BridgeLight` | Pontic where the tooth is missing or hidden, else crown | dark, light |
| `DentureDark`, `DentureLight` | The same for each tooth of the range; for an arch teeth 2 to 15 or 18 to 31 | dark, light |
| `Extraction`, `Implant`, `PostBU`, `RCT`, `RetainedRoot`, `Sealant` | Big X, implant, post or build-up, root canal, root, sealant | dark |
| `SpaceMaintainer` | A bar over each tooth of the tooth, the range, or the quadrant (4 to 8, 9 to 13, 20 to 24, 25 to 29) | dark |
| `Veneer` | Veneer | light |
| `Text` | The code's own letters; `W` is the watch mark | dark |
| `TextBelow` | Nothing on the tooth: the text stands in the line under the slider, for a code of any area, by date, several with `; ` between | |

**Colors** (`GetToothColors`), definitions of the category `ChartGraphicColors` by place: dark 0 planned, 1 completed, 2 existing current provider, 3 existing other,
4 referred, 16 condition; light 5 to 9 and 17 in the same order; 10 background, 11 text, 12 and 13 text and field of a selected tooth. A code with a color of its own
has that in every status but inactive plan. A locked procedure that was made invalid paints white. Who has the setting `ToothChartUsesDiffColorByProv` sees completed
work of **other** providers in the colors of existing other. "Other" is: not the user's own provider; for a user who is none, not one of today's appointment; without
one, not the patient's primary provider. Pictures that are saved never have this.

**Numbers:** the practice's way of numbering (`UseInternationalToothNumbers`); in ortho mode Palmer in place of Universal.

**Clicking** a tooth selects it, another click lets go, dragging selects several. A selected tooth filters the progress notes if "Selected Teeth" is on, and fills
the fields of Movements. The right-click menu of the chart has nothing of its own; Show Big and Save to Images are at the toolbar button.

- **Show Big** (`FormToothChartingBig`): a window beside the program with the same drawing, for looking only.
- **Save to Images** (`menuItemChartSave_Click`): a picture of the chart with a heading, into the image category that is set for tooth charts. Without one: "No Def
  set for Tooth Charts."

### Treatment note

Free text of the patient (`PatientNote.Treatment`). Saved when one leaves the field, and also when the mouse leaves it, another patient is chosen, the module is left
or somebody logs off (`textTreatmentNotes_Leave`, `ControlChart.TreatmentNote.cs`).

### Patient Info

Two columns, name and value. Which fields, in which order and under which names: display fields of the category `ChartPatientInformation` (`FillPtInfo`).

| Field | Shows | Double click opens |
|---|---|---|
| Age, ABC0, Billing Type, City, Gender, Preferred Pronoun, Prov. (Pri, Sec), Specialty, Super Head, AskToArriveEarly | The value; Super Head only with one | Edit Patient |
| Date First Visit | The date, "NEW PAT" today, "??" without one | Edit Patient |
| Birthdate | Masked with preference `PatientDOBMasked` or without `PatientDOBView`; right click View DOB shows it once | Edit Patient |
| Pri Ins, Sec Ins | Carrier, with "(pending)" | Edit Patient |
| Referred From | The first source, or "??" | The patient's referrals |
| Admit Date, Discharge Date | Unless `EasyHideHospitals` | Edit Patient |
| Payor Types | The newest | Payor types |
| Broken Appts | The number | Nothing |
| Med Urgent, Medical Summary, Service Notes | The texts; Med Urgent red and bold | Medical |
| Premedicate | Red and bold, only if so | Medical |
| Medications | Each current one with its generic name, note and the medication's note; "none" | Medical, tab Medications |
| Allergies | Each active one, red, with the reaction; "none"; "MISSING ALLERGY" if its definition is gone | Medical, tab Allergies |
| Problems | Each active one, red, with the note; "none" | Medical, tab Problems |
| Tobacco Use | The last three assessments; only with `ShowFeatureEhr` | Medical, tab Tobacco Use |
| Pat Restrictions | Each, in the color for restrictions; "None" | Edit Patient |
| PatFields | The practice's own fields that are set for the Chart | The field |

The medical rows have the background of `MiscColors` "Chart Module Medical". Edit Patient needs `PatientEdit`. All are refused while the patient fills in forms at a
kiosk.

### Tab Enter Treatment

`FillDxProcImage`, `FillProcButtons`, and the region "Tab EnterTx".

| Part | What |
|---|---|
| Surfaces | Field and buttons M, O/I, D, B/F, L, B5, L5. They work only with a tooth selected. The first selected tooth decides between O and I, B and F, B5 and F5. L and L5 put each other out. L5 is the lingual class V: stored as L with a mark of the procedure (`IsLingualClassV`), B5 and F5 as V. In Canada: B/V, and 5 for B5 |
| Entry Status | TreatPlan (at first), Complete, ExstCurProv, ExstOther, Referred, Condition. It stays until changed; with another patient it goes back where `AutoResetTPEntryStatus` is on |
| Date, box Today | The day for what is entered and for Set Complete. Empty means today |
| Diagnosis, Prognosis, Priority | From their definitions; the diagnosis is emptied after each entry, the two others stay |
| Type Proc Code and OK | A code; OK or Enter enters it. A single `d` becomes `D`; four digits get a `D` in front (United States) unless they are a code of their own |
| Procedure List | The list of all codes. Several go in with one save, in the order in which they were chosen; what is chosen stays over another search and stands below the list, with **Clear** |
| Procedure Buttons | Categories at the left: "Quick Buttons", then the practice's categories. At the right the buttons of the category with picture and name, or the quick buttons in their lines, with labels between |
| Treatment Plans | Box, only if the chart view says "Is TP View": shows the plans in place of the progress notes |

**What a click enters** (`ProcButtonClicked`, `EnterTypedCode`, `butAddProc_Click`). The page sends the button, the quick button or the code, with the selected teeth,
the chosen surfaces and what stands in the other boxes. **The API decides** what comes of it ([C1](#what-is-missing),
[decisions.md](../decisions.md#26-entering-procedures)): one procedure for each tooth, quadrant or arch, or one for all teeth; the code that fits where a button has
auto codes; which procedures belong together as visits. The exact rules stand in the specification of `createProcedures`, and none of them is in the page.

What a person sees of it:

| Case | What happens |
|---|---|
| A code for the whole mouth | Entered at once |
| No tooth selected | A button's quadrant codes are entered as UR, UL, LL, LR, beginning with UR at each click. Everything else is asked for, also a quadrant code that was typed or picked from the list |
| A surface code without a surface | Asked for |
| A quick button for a surface code | It enters its own surfaces. When it has none, or they don't fit the tooth, they are asked for, also when others are chosen in the surface buttons |
| Priority | The one in the box. On a button with visits, and with the status TreatPlan, its codes get the priorities after the last one that is planned |
| Fee | Existing work (both kinds) and referred work are entered with fee 0; planned and completed work and conditions with their fee |
| After each entry | Surfaces, diagnosis and typed code are emptied, teeth are let go, the rows come new |

### Tabs Missing/Primary and Movements

| Group | Buttons |
|---|---|
| Missing | For the selected teeth Missing, Not Missing, Hidden (the number goes too); Edentulous for all 32; the list of hidden teeth with Unhide |
| Primary | For the selected teeth Primary, Permanent; for all: Set All Primary, Set All Permanent, Set Mixed Dentition (primary at 4, 5, 6, 11, 12, 13, 20, 21, 22, 27, 28, 29 and the places behind the last primary teeth, 1, 2, 15, 16, 17, 18, 31, 32) |
| Shift, in mm | Mesial, Occlusal, Facial: a field and - and + (2 mm) |
| Rotate/Tip, in degrees | Rotate - and + (20), Mesial Tip and Facial Tip - and + (10) |
| Apply | For numbers that were typed; an empty field changes nothing, 0 takes the movement away |
| Clear Movements | Selected Teeth; All Teeth, after a question |

The fields show the movements of the selected teeth; where they differ the field is empty (`FillMovementsAndHidden`).

### Tab Planned Appts

Grid (`FillPlanned`): number, Min (five for each sign of the time pattern), Procedures, Note, DateSched ("Unsched" and "Broken" in place of a date), Scheduling
(state of the release for online booking). Completed ones are hidden unless "Show Completed" is on: the appointment made from it is complete, or all its procedures
are. The procedures begin with "(Completed)", "(Today's)" or "(Some Procs Complete)". Colors as those of appointments in the progress notes.

Buttons Add, Delete, Pinboard, Up, Down, box **Done** (the patient needs no more). A double click opens the appointment; right click: Scheduling.

### Tab Show

- **Chart Views**, with F1 to F12 in front: a click takes one, a double click edits it; Add, Up, Down. When somebody changes a box afterwards, no view is marked and
  "Custom View" stands there.
- **Object types:** Appointments, Commlog, Family, Super Family (preference `ShowFeatureSuperfamilies`), Tasks, Email, Lab Cases, Rx, Sheets (these, eForms,
  questionnaires and chart letters). Family off puts Super Family off; Commlog off both; Super Family on puts both on.
- **Procedures:** Treat Plan, Completed, Existing (both kinds), Referred, Conditions.
- **Proc Notes** (shows the notes), **Audit**, **Selected Teeth**, **Is TP View**, **Show Auto Commlogs** (kept for the user, not in the view); All and None.
- Selected Teeth on: all procedure boxes on, all object types off. Off: everything on.
- **Dates** with `...`: All, Today, Yesterday, ThisYear, LastYear, or two days.
- **Search**: looks half a second after the last key. Every word must be somewhere in the row: in the shown columns or, if Proc Notes is on, in the note. Only among
  the kinds that are shown.

A view keeps name, boxes, dates, columns with their names, widths and order (`FormChartView`, permission `ChartViewsEdit`). Without any view everything is on and the
usual columns are shown.

### Tab Draw and tab Ortho

- **Draw:** Pointer, Pen, Eraser, Change Color, Move Text; colors from the chart's own ten (dark and light of five statuses), black, Other; a list of free texts with
  Add and Delete, a double click changes the text.
- **Ortho** (preference `OrthoShowInChart`): Show Ortho grids, Tooth chart ortho mode, Show Graphics, Show Hidden, Show Exam Date; Hardware: Add Single,
  Prescriptions, Copy, Delete, Hide, Unhide. The grids stand in place of the progress notes: first tab Hardware (Date, Type, Teeth, Description, Note), then the
  practice's ortho tabs, for looking; signed days green, invalid signatures pink. With `ChartOrthoTabAutomaticCheckboxes` the tab switches both on, leaving it
  switches them off.

### Progress Notes

**Columns** come from the chart view (`GridProgRowConstruction`). Usual: Date, Th, Surf, Dx, Description, Stat, Prov, Amount, Proc Code, User, Signed. Also possible:
Time, End Time, Length, Priority, Prognosis, Date TP, Date Entry, Quadrant, Abbr, Locked, HL7 Sent, Clinic, ClinicDesc, Attachment. The note stands below its row
over the columns from the third on.

A row of today has **Today**, bold, in place of its date, so that what belongs to this visit is found among the rows of years. The date shows when the mouse rests
there, and it is what is copied, found by typing and printed. The Windows app has the date alone.

**Rows** (`ChartModules.MakeProgNotes`). Colors are definitions of `ProgNoteColors` by place, text and background.

| Kind | Description | Note | Color |
|---|---|---|---|
| Procedure | The code's layman's term, else its own; `#` and the range. A locked one made invalid: "-invalid-". A lab fee (Canada) with `^ ^` under its procedure | The newest. In audit all, newest first, each with time, user, "(signed)" | 0 planned, 1 completed, 2 existing current, 3 existing other, 4 referred, 22 condition; black deleted. Background `MiscColors` "today's procedures" when its appointment is today; with `UseProviderColorsInChart` the provider's for completed and existing current |
| Group note | As a procedure of the group note's own code | The note | 2 |
| Appointment | "Appointment - " and time, then its procedures; BROKEN, UNSCHEDULED, PLANNED; patient notes as such | Its note | 8, 9 today; 10, 11 past; 12, 13 future; 14, 15 broken, unscheduled; 16, 17 planned; 18, 19 note; 20, 21 completed note |
| Commlog | "Comm - " and the type; of another person with the first name in front | The note; of an automatic one only the first line | The type's, else 6 |
| Task | "Task - In List: " and the path; "Completed" | Text and all notes with user and time | 18, 19; done 20, 21 |
| E-mail | "Email - ", "(unsent)", subject | The text; raw HTML: only that it is | 6 |
| Lab case | "LabCase - ", laboratory, phone, due, state | Instructions | 7 |
| Prescription | "Rx - ", drug, number, pharmacy. A look into a monitoring program: "PDMP Access" | Notes | 5, black |
| Sheet, eForm | Its name; of a clone with the first name; "(deleted)"; in the web app "(not signed)" at a consent sheet in which no box is signed, "(partly signed)" where some are | | black |
| Questionnaire | "Questionnaire" | | 6 |
| Chart letter | Its name and state | | black |

**Amount** is the fee times the quantity. **Stat** of a procedure in a group of visits that isn't finished is "In Process". **Signed** for a procedure or group note
with a note: the signer's name, both with two, or "Unsigned"; "Unsaved" while a draft is held. For others: "Signed", for forms also "Partial".

**Order:** by day; within a day appointments, procedures, commlogs and tasks, e-mails and the rest. The API answers in this order, a lab fee behind its procedure and
a group note behind the last of its procedures. The list then puts each group note's procedures right above it (`ProgNotesGroupOrder`).

**Which rows** (`DoesGridProgRowPassFilter`, `ShouldDisplayProc`, `ProcStatDesired`): the boxes and the dates. Deleted procedures only in audit, or with Completed
when locked. Inactive-planned ones only while the treatment plans are shown. Tasks of family members go with the box Family. E-mails marked as hidden in the Chart
never. With Selected Teeth: surface and tooth codes of these teeth, ranges, quadrants and arches that hold one; never mouth and sextant; a group note if one of its
procedures shows or it has none.

**A click** selects; `Ctrl` and `Shift` as usual. A click on a group note's first line marks its procedures too. A click into the **text** of a group note opens it
for typing at that place ([next section](#a-note-in-its-row)). A double click opens: a procedure its window, each other kind its own.

**The right-click menu** (`menuProgRight_Popup`, `NoteRow_MenuPopup`, `ChartLetters_MenuPopup`): an entry shows if it fits one of the marked rows at least, and is
grey unless it fits all.

| Entry | For |
|---|---|
| Edit Procedure..., Open..., Open Group Note... | One row; the word goes by its kind |
| Group Note | Procedures, or nothing marked (an empty one) |
| Auto Note..., Edit Auto Note, Append... | One group note; Append only for a locked one, the others for one that isn't; Edit Auto Note if the note has open prompts |
| Add Procedure... | Always: opens the Procedure List |
| Sign Note... | Procedures and group notes; only for users who may sign |
| Delete, Set Complete, Set Existing Current, Set Existing Other, Edit All | See [checks](#statuses-and-deleting) |
| Print Progress Notes, Print Day for Hospital | The second unless `EasyHideHospitals`, if the day has a completed procedure |
| Print Routing Slip | One appointment |
| Attach Lab Fee, Detach Lab Fee | Canada. Attach: two or three rows, one of them an ordinary procedure and the others lab procedures. At most two labs on a procedure, and not when it is on a claim (409 `not_regular`, `not_lab`, `too_many_labs`, `on_claim`) |
| Group for Multiple Visits, View Multivisit Group(s) | Two procedures or more; those in a group |
| New Chart Letter, Edit Document, Properties, Delete Chart Letter | The last three for one letter |

**Audit** makes the list read-only: nothing is edited, deleted or set complete.

### A note in its row

`ControlChart.NoteInRow.cs`, rules in `ProcNoteEditing`. **Only group notes** are typed in the list; a procedure's own note is typed in its window.

- It opens read again from the API. One that may not be changed says why; a locked one opens for reading, with Append.
- While something is typed and not saved, "Unsaved" stands under Signed and the draft is kept, also when the list is filled anew.
- It is saved with `Ctrl+Enter`, by a click on another row, by any command, before another patient, module or log-off. `Esc` drops it.
- With the preference `ProcPromptForAutoNote` the auto notes named in the text as `[[name]]` are asked for when it opens.
- Its menu: Dictate, Insert Auto Note, Open Group Note.
- What can't be saved at a log-off is shown to be copied, and never shows under another user's name.

### Group Note window

`FormProcGroup`. Date, entry date, provider, note with Auto Note, Edit Auto Note, Exam Sheets and Dictate; the procedures attached (columns from the display fields
`ProcedureGroupNote`) with Add and Remove; signature with Change User; a second signature if the practice shows it (off at first); Save, Delete; Lock
(`ProcLockingIsAllowed`), and for a locked one Append and Invalidate.

### Treatment plans in the Chart

`FillTreatPlans`, `FillGridTpProcs`. With the box on, in place of the progress notes:

- **Treatment Plans:** Status, Heading, Procs (number). The active one first, then inactive ones; saved ones not. Several can be marked. A double click edits the
  plan. **New TP**.
- **Procedures** of the marked plans: Priority, Tth, Surf, Code, Description, each plan under its heading, by priority, tooth, date; in the color of the priority. A
  double click opens the procedure.
- **Set Priority:** a click gives the marked procedures that priority, on that plan.
- The boxes for procedures in Show are off meanwhile. What is entered goes onto the marked plans.

### Pictures

A strip along the foot (`FillImages`): tabs All and one for each image category that is marked to show in the Chart. Closed at first; a click on a tab opens it, a
second one closes it; its upper edge can be dragged. By date, each with date and description. A picture that lies in a mount isn't shown alone. A double click opens
it in the viewer, another kind of file in its program.

### Printing

- **Progress notes** (`pd2_PrintPage`): the list as it is filtered, with heading, name, patient number, "Page 1 / 3", and a line for signature and date unless
  `EasyHideHospitals`. Always with a preview.
- **Day for hospital** (`menuItemPrintDay_Click`, `pd2_PrintPageDay`): only the completed procedures with notes of the marked row's day; heading with practice or
  clinic, name, birth date, print date, ward, the patient's picture; a line for the signature.

## What it checks and asks

The API checks everything again. What the page needs to know before is in `getAuthMe`, the preferences and the last members of each procedure row (`IsOnClaim`,
`HasPaySplits`, `PreauthClaimNums` and so on).

### Entering

| Rule or question | What comes of it | API |
|---|---|---|
| The date isn't one | Said, nothing is entered | the page |
| Status Complete without the preference `AllowSettingProcsComplete` | Refused, with the place of the setting | 409 `setting_complete_off` |
| Status Complete without `ProcComplCreate` for that day (and code and fee) | Refused, the permission is named | 403 |
| Completed on a day after today without `FutureTransDatesAllowed` | Refused | 422 or 409 in words |
| Leaving the date field with a later day, without that preference | Said, and the field goes to today | the page |
| Code unknown; code in a hidden category | Refused; the typed text stays | 409 `hidden_code` |
| A button's auto code is gone or has no codes | Refused before anything is entered | With C1 |
| The range is longer than the field | Refused, never cut | 400 |
| **Another code fits better** (auto codes) | "... is the recommended procedure code ... Change procedure code and fee?" **Yes** takes it. **No** keeps the code; with `ProcEditRequireAutoCodes` the second button is **Edit Proc** and opens the procedure; cancelled there, it isn't entered | 409 `question` `auto_code`, answered in the entry's `AutoCode` |
| A tooth, surface or area is missing | The Windows app opens Edit Procedure for each, one after the other. Here nothing is written, everything that is missing is named at once, and the page asks for it in one panel | With C1 |
| One of several is refused | The Windows app enters the others and names the refused ones. Here nothing is written, and all are named with the reason | With C1 |
| A diagnosis, prognosis or priority chosen that somebody has hidden meanwhile | Said, the page is read again | |
| A carrier of the patient, or the practice's list, wants a preauthorization for a new planned code | One reminder for the whole click: **Create Preauth Now**, **Later** (`ControlChart.PreAuth.cs`). Not for procedures the provider has decided about | see [missing](#what-is-missing) |

### Statuses and deleting

**Set Complete, Set Existing Current, Set Existing Other** (`MenuItemSetSelectedProcsStatus`, `ProcStatusChange`). All marked ones are checked first; one that can't
be changed stops all.

| Refused when | API |
|---|---|
| Nothing marked, audit mode, a row that is no procedure, a group note | `group_note` |
| Complete: the setting is off, hidden category, no `ProcComplCreate` for the day, a day after today | `setting_complete_off`, `hidden_code`, 403 |
| Deleted meanwhile, locked, has the status already, its code is gone | `deleted`, `same_status`, `code_missing` |
| On an appointment of a later day | in words |
| It was complete, and has payments; is on a claim (preauthorizations don't count); is on an ortho case | `patient_paid`, in words, `ortho_procedure` |
| No permission for the old status and its day | 403 |

Asked: a completed one with adjustments: "... will delete any adjustments ... Continue?" (`adjustments_deleted`).

**Set Complete on one appointment:** "Set appointment complete?" Not done when its procedures aren't those that the Chart showed (`ThrowIfProceduresChanged`): both are named, and one looks at it first. Refused (`CanCompleteAppointment`): no `AppointmentEdit`, complete already, a patient note, planned
or unscheduled, hidden category, no `ProcComplCreate`, a later day (`ApptAllowFutureComplete`, `FutureTransDatesAllowed`), no procedures (`ApptAllowEmptyComplete`),
a provider past their term. Asked: procedures that are complete under another provider: change them too? (`completed_provider`). The API's codes:
`appointment_status`, `hidden_code`, `future_appointment`, `future_date`, `no_procedures`, `provider_term`. **On one task:** "... will be marked Done and will affect
all users."

**Delete** (`DeleteRows`, `CanDeleteRow`; menu or key): "Delete the selected item?" or "the N selected items?", Yes and No. What may not go is skipped and counted,
each reason in its own message:

| Skipped | API `Skipped.Reason` |
|---|---|
| Completed, existing or locked | `Completed` |
| On an ortho case | `OrthoCase` |
| No `ProcDelete` for the day (of a planned one the day of its entry) | `NotAllowed` |
| All procedures of a preauthorization are marked | `Preauth` |
| With payments | `Payments` |
| Prescription without `RxEdit`; a look into a monitoring program never | 403 |
| A sheet, but for a referral letter that was kept as a file, with `SheetDelete` | 403 |
| Any other kind | the page |

All are refused if an appointment would lose a procedure its type requires (`required_procedure`), or its last one where the practice wants one
(`last_on_appointment`).

### Edit All

`FormProcEditAll`: date with Today, clinic, provider. An empty field changes nothing; where all marked ones have the same value it is filled in. Refused: audit, a
row that is no procedure, locked ones, no `ProcCompleteEdit` or `ProcExistingEdit` for the days (old and new), completed ones on a later day. For existing work the
day of its entry counts. Another provider is refused when one of them is on a claim that is received, supplemental or capitation, while the preference
`ProcProvChangesClaimProcWithClaim` is on. On a claim the date is closed until **Edit Anyway**. Asked: the day isn't its appointment's (`appointment_date`); another
provider means other fees: change them? (`provider_fee`). Fees of planned ones only with `ProcTPEditFee`, else said.

### Notes and signatures

| Rule or question | What comes of it | API |
|---|---|---|
| A group note is made of | Any status, date, provider, or none; not group notes, locked, deleted, or completed ones of a later day | 409 `not_attachable` |
| Who may change a group note | `ProcCompleteNote` for its day if a completed procedure, existing work or nothing is attached, else `ProcDelete` for the day it was entered; one signed by another user: `GroupNoteEditSigned` too. Typed in its row, added to, or signed with Sign Note it also needs `ProcedureNoteFull` or `ProcedureNoteUser`, as these operations ask for one of them | 403 |
| Who may change its date, provider and procedures | `ProcCompleteEdit` or `ProcDelete`, by the same rule, and twice: for the note as it was, on its old day, and as it will be, on its new one. So adding a completed procedure, or taking the last one off, needs `ProcCompleteEdit`. Not dated after today without `FutureTransDatesAllowed` | 403 |
| Who may change or sign a procedure's own note | `ProcedureNoteFull`, or `ProcedureNoteUser` for an unsigned note or one's own. Of a completed procedure also `ProcCompleteNote` for its day, of existing work `ProcExistingEdit` for the day it was entered. Never a locked one, which is added to | 403 |
| A changed text, date or set of procedures | Takes the signatures away. If one is another user's: "Saving this note removes another user's signature from it. Continue?" That user gets an alert, if they subscribe to the alert `SignatureCleared`. Another provider doesn't take signatures away | `signature_cleared` |
| Somebody saved a newer note meanwhile | Both texts and a joined one: Keep Mine, Keep Theirs, Save Merged, Cancel. Without the right to change theirs only Keep Theirs. A practice can have them joined without asking | `note_merge` |
| Signing | Only users who may sign; another person with Change User. Not with open prompts if `ProcNoteSigsBlockedAutoNoteIncomplete`. The second signer is another person than the first, and may sign without the right to change the text, as long as the second box is empty or their own and the note can be saved | `prompts_left`, `same_signer` |
| After a merge the signed text is another | Sign again | `sign_again` |
| Lock | Only with `ProcLockingIsAllowed` and the right to change the note, and not for a day before the lock date. What was typed is saved with it | |
| Append to a locked note | Text and signature; time and name are put before it. It needs the right to change the note, for one signed by another user `GroupNoteEditSigned` too. Only the signed-in user signs it: no Change User. The signature of the note before goes, whether the addition is signed or not, and its signer gets an alert as above | `not_locked` if it isn't; 400 with `Openpms-Signer` |
| Invalidate a locked group note | `ProcDelete` and `GroupNoteEditSigned`; it stays, struck out | |
| Delete a group note | "Delete this group note?" With the right to change it, and only one that isn't locked. In its panel; Delete in the list skips it | `deleteProcedureGroupNote` |
| Close with changed text | "Note has been changed. Unsaved changes will be lost. Continue?" | the page |

**Sign Note** (`FormSignNotes`): the marked notes with Date, Code, Note and "Will be signed" or why not (none, signed already, a draft, no right, open prompts); one
signature for all; afterwards how many were signed and skipped.

### Planned appointments

| Action | Checks and questions |
|---|---|
| Add | `AppointmentCreate`; the patient may be scheduled (restriction); not archived or deceased; a patient who was merged into another: use the other? Procedures marked in a plan that isn't the active one: "... Continue without selections?" |
| Delete | `AppointmentDelete`; "Delete planned appointment(s)?" |
| Done on | `AppointmentDelete` if there are any; "ALL planned appointment(s) will be deleted. Continue?" |
| Pinboard | Not archived or deceased; `AppointmentMove` only if an appointment was made from it already; not with completed procedures; asked if that appointment is complete or on the schedule |
| Leaving the Chart, preference `ShowPlannedAppointmentPrompt` | If anything was planned today, an exam too; there is planned treatment other than diagnostics and prevention that is on no appointment; none of it is on a planned appointment; and no later appointment has such work: "Create Planned Appointment with highest priority planned treatment selected?" (`PlannedApptPromptHelper`). Who says No is asked once for this patient as long as they are signed in, and again when something was planned since; the Windows app asks each time |

### The rest

- **Teeth:** "Please select teeth first." "Clear all movements on all teeth for this patient?" Typed numbers must be numbers.
- **Visits:** at least two procedures, no group note, none in a group already. Ungroup: when one would be left, all go.
- **Chart views:** `ChartViewsEdit`; a name is needed; "Delete this chart view?"
- **Printing** while older rows are missing: "The oldest progress notes are not loaded yet. Go on without them?"
- **Treatment note** changed by somebody else: both texts are shown; one is kept, or both are joined.
- **Ortho hardware:** questions when no or another day than today is shown before adding, before copying, hiding and deleting.

## What it saves

Each save names the Chart as its screen (`Openpms-Screen: getChartModule?PatNum=...` with the parts and boxes as they are), so the answer brings the new Chart.

| Action | Operation | What else changes, all in the API |
|---|---|---|
| Enter with a procedure button, a quick button, a typed code, or one from the Procedure List | `createProcedures`, `Source` `Chart`, with `ProcButtonNum`, `ProcButtonQuickNum` or the code in place of finished `Entries` (to be built, C1), `TeethSelected`, `Surfaces`; `DateTP`, `ProcDate` (not for existing other), status, priority, diagnosis and prognosis; `TreatPlanNums` the marked plans | The API makes the entries: area, teeth, auto codes, visits, groups of visits, and priorities of visits, which it adds to the practice's list where it is too short (C2). Provider, clinic and fee, 0 for existing and referred work; estimates; the plan (made if there is none); first visit; for completed ones discount, tax, the visit's group note, ortho case, missing tooth, recalls, log. When something lacks, nothing is written and all of it is named |
| Enter one with its window | `createProcedures` with `Edited` at the window's Save. Nothing before | The same |
| Automations | `listAutomationsToRun` after completed procedures or appointments, and after new prescriptions; then each one's own operation | |
| Status | `changeProcedureStatuses` | Date, clinic and place from the appointment; estimates, adjustments, group note, recalls, log |
| Appointment complete | `completeAppointment` | Its procedures, recalls, aging, messages |
| Task done | `finishTask` | |
| Delete | First `deleteProcedures` for all procedures; if it is refused, nothing else goes. Then `deleteRxPat` and `deleteSheet` for each | Estimates, recalls, log; the letter's file |
| Edit All | `updateProcedures` | Claim procedures, estimates, log |
| Group note, new | `createProcedureGroupNote` at the window's Save. With `ProcGroupNoteDoesAggregate` the notes of its procedures are joined into it, and unsigned ones emptied there | Links, log |
| Group note, changed | `updateProcedureGroupNote` with only what changed. Typed in its row: `saveProcedureNote` | A new note row; the old ones stay. Alerts to signers whose signature went |
| Append | `saveProcedureNote` with `AppendNote` | |
| Delete, invalidate | `deleteProcedureGroupNote` | |
| Sign | `signProcedureNotes` | A new row with the signature |
| Visits | `groupProcMultiVisits`, `ungroupProcMultiVisits` | Claims wait or go |
| One button of Missing, Primary, Movements | **One** `setToothMarks`: `ClearTypes` first, then `Changes` (`Set`, `Add`, `Clear`) | |
| Drawing, text | `createToothInitial`, `updateToothInitial`, `deleteToothInitial`; the place is counted in 410 x 307 | |
| Treatment note | `updatePatientNote`, field `Treatment`, with its `If-Match`; refused, `getPatientNote` says what stands there now | |
| Planned: new | `getNewAppointmentEdit`, then `saveAppointmentEdit`, as the appointment's panel does | The hygienist, and Done goes off |
| Planned: delete, order, done | `deleteAppointments` with `Source` `Chart`, `reorderPlannedAppointments`, `setPlannedAppointmentsDone` | Procedures are let go |
| Priorities in a plan | `setTreatPlanPriorities` | The active plan's go to the procedures |
| Opening the plans | `synchronizeTreatPlans`, each time the Chart is opened with the plans shown | The plans come in step |
| Plan new or edited | `createTreatPlan`, `saveTreatPlanEdit`, `deleteTreatPlan` | |
| Chart views | `saveChartView`, `setChartViewOrder`, `deleteChartView` | Log |
| Show Auto Commlogs | `setUserOdPrefs`, kind `ShowAutomatedCommlog` | |
| View DOB | `showPatientField`, `Place` `ChartModule` | Log line, before it is shown |
| Lab fee, Canada | `attachProcedureLab`, `detachProcedureLab` | Estimates |
| Tooth chart to Images | `uploadDocumentFile`, then `createDocument`, both with `Origin` `ToothChart` | |
| Print | `logPrinting`, `Kind` `ProgressNotes` or `HospitalDayReport` | |
| Ortho hardware | `addOrthoHardwares`, `setOrthoHardwaresHidden`, `deleteOrthoHardwares`, `updateOrthoHardware` | |

**Versions.** What the answer of `getChartModule` has is sent with the save; for the rest the record is read right before, as the Windows app does.

| Save | Its version |
|---|---|
| Procedures that are not done, deleted or locked | `ETag` of the row, in `ETags` of `deleteProcedures`, `changeProcedureStatuses`, `updateProcedures` |
| Done ones | `getProcedure` right before; the rows have none |
| Group note | `getProcedureGroupNote`, and `ProcNoteNumSeen` with the newest note's number |
| Treatment note | `ETags` of the answer, `patientnotes` |
| Drawings, texts, prescription, sheet, appointment, ortho hardware | `getToothInitial`, `getRxPat`, `getSheet`, `getAppointment`, `getOrthoHardware` right before |
| `setToothMarks`, the planned appointments' order, entering | None: they say what is to change, or are refused when the list is another |

**In which order within a click:** one request. When something lacks, one panel asks for all of it, and the request goes again with the answers; then the questions
about codes; then the reminder of preauthorizations, when no dialog is open any more; then the automations, for completed ones.

## What an event refreshes

- `getChartModule` names them itself (`x-changed-by`): everything of the patient (procedures, notes, marks, appointments, commlogs, tasks, e-mails, sheets,
  documents, plans, claims, payments, coverage, health), and the lists behind (definitions, codes, display fields, task lists, carriers, programs and more).
- `getReferenceData` for chart views, procedure buttons, auto notes, layouts, users' settings.
- **The quick buttons** come with the Chart (part `Buttons`), but `procbuttonquick.*` is not among its events. The page listens to those itself and asks for that
  part again.
- While somebody types in a note or has a window open, the answer waits (`IsChartHeld`). Then only what changed is drawn: selection, slider, scroll, typed text and
  entry status stay.
- Another patient or another person signed in: nothing of the one before is kept.

## Keyboard of the old window

| Key | Where | Does |
|---|---|---|
| F1 to F12 | Everywhere in the Chart | Chart view 1 to 12. Without that many views nothing. F2 is the second view |
| Enter | Code field | Enters the code |
| Enter | List, one group note marked | Opens it for typing at its end |
| Delete, Backspace | List | Delete, with its question |
| `Ctrl+Enter`, `Esc` | Note in its row | Save; drop |
| The practice's key for Dictate | Note in its row | Dictation, held or pressed |
| Alt with A, U, D | Show | Add, Up, Down of the chart views |
| `Ctrl+X`, `Ctrl+Alt+R` | Main window | Referrals. Not in a browser ([ui.md](../ui.md#keyboard)) |

## Operations

*Windows app* says whether it calls the operation for the same thing already. "As a row" means with its general way of saving one record.

### Reading

| When | Operation | Windows app |
|---|---|---|
| Start of the app | `getReferenceData`: `ChartViews`, `DisplayFields`, `Defs`, `ProcedureCodes`, `ProcButtons`, `AutoNotes`, `AutoNoteControls`, `Providers`, `Userods`, `Clinics`, `Prefs`, `ForkSettings`, `UserOdPrefs`, `ProcMultiVisits`, `Medications`, `DiseaseDefs`, `Referrals`, `Pharmacies`, `Sops`, `PatFieldDefs`, `OrthoHardwareSpecs`, `OrthoChartTabs`, `SheetDefs`, `ToolButItems`, `Programs`, `HL7Defs`, `Automations` | Yes |
| **Opening a patient** | **`getChartModule`**, one request, with `Parts`: `ProgressNotes`, `ToothChart`, `PlannedAppts`, `Appointments`, `Ortho`, `PatientNote`, `Insurance`, `Benefits`, `PopUps`, `Buttons`, and those the practice's fields of Patient Info need (`Allergies`, `Problems`, `Medications`, `BrokenAppts`, `Referrals`, `PayorType`, `Discharge`, `Specialty`, `Tobacco`, `PatFields`, `PatRestrictions`) | Yes |
| Behind it, if `NotesNext` has a day | `getChartModule` with `NotesBefore`, marked `Openpms-Background`, until all are there | Yes |
| Plans shown; ortho grids; strip opened | The same with `TreatPlans`, `OrthoChart`, `Images` added. What was asked for once stays in the question | Yes |
| Audit on; Super Family on | The same with `Audit`, `SuperFamilyCommlogs`. Every other box filters what is there, without a request | Yes |
| A small picture | `getDocumentThumbnail`, `getMountThumbnail`, if `HasSmallPicture`; else the web server makes one | Yes |
| A group note is opened | `getProcedureGroupNote` | Yes |
| The plan's window | `getTreatPlanEdit` | Yes |
| A chart view is edited | `getChartViewWhole` | Yes |
| Older versions of one note | `listProcNotes`, or audit | Audit |
| A procedure is opened | `getProcedureEditData`, the place Procedure | Yes |

An opening is entered in the audit trail by the API. So a patient's Chart is never loaded ahead ([design.md](../design.md#14-speed)).

### Saving

| Operation | Method and path | Windows app |
|---|---|---|
| `createProcedures` | POST `/procedurelogs/Batch` | Yes |
| `changeProcedureStatuses` | POST `/procedurelogs/ChangeStatus` | Yes |
| `deleteProcedures` | POST `/procedurelogs/Remove` | Yes |
| `updateProcedures` | POST `/procedurelogs/EditAll` | Yes |
| `saveProcedureNote` | POST `/procedurelogs/{ProcNum}/Note` | Yes |
| `signProcedureNotes` | POST `/procedurelogs/SignNotes` | Yes |
| `createProcedureGroupNote` | POST `/procedurelogs/GroupNote` | Yes |
| `updateProcedureGroupNote`, `deleteProcedureGroupNote` | POST, DELETE `/procedurelogs/{ProcNum}/GroupNote` | Yes |
| `groupProcMultiVisits`, `ungroupProcMultiVisits` | POST `/procmultivisits/Group`, `/procmultivisits/Ungroup` | Yes |
| `attachProcedureLab`, `detachProcedureLab` | POST `/procedurelogs/{ProcNum}/AttachLab`, `/DetachLab` | Yes |
| `setToothMarks` | POST `/toothinitials/SetMarks` | Yes |
| `createToothInitial`, `updateToothInitial`, `deleteToothInitial` | POST `/toothinitials`; PUT, DELETE `/toothinitials/{ToothInitialNum}` | As a row |
| `updatePatientNote` | PUT `/patientnotes/{PatNum}` | As a row |
| `completeAppointment` | POST `/appointments/{AptNum}/Complete` | Yes |
| `deleteAppointments` | POST `/appointments/Remove` | Yes |
| `reorderPlannedAppointments`, `setPlannedAppointmentsDone` | POST `/appointments/Planned/Reorder`, `/appointments/Planned/Done` | Yes |
| `getNewAppointmentEdit`, `saveAppointmentEdit` | GET `/appointments/NewEdit`, POST `/appointments/SaveEdit` | Yes |
| `synchronizeTreatPlans`, `setTreatPlanPriorities` | POST `/treatplans/Synchronize`, `/treatplans/Priorities` | Yes |
| `createTreatPlan`, `saveTreatPlanEdit` | POST `/treatplans`, `/treatplans/{TreatPlanNum}/Edit` | Yes |
| `finishTask` | POST `/tasks/{TaskNum}/Done` | Yes |
| `deleteRxPat`, `deleteSheet` | DELETE `/rxpats/{RxNum}`, `/sheets/{SheetNum}` | As a row; yes |
| `saveChartView`, `setChartViewOrder`, `deleteChartView` | POST `/chartviews/Save`, `/chartviews/SetOrder`; DELETE `/chartviews/{ChartViewNum}` | Yes |
| `setUserOdPrefs` | POST `/userodprefs/Set` | Yes |
| `showPatientField` | POST `/patients/{PatNum}/ShowField` | Yes |
| `logPrinting` | POST `/audit/trail/Printing` | Yes |
| `uploadDocumentFile`, `createDocument`, `discardDocumentFile` | POST `/documents/Files`, `/documents`, `/documents/Files/Discard` | Yes |
| `listAutomationsToRun` | GET `/automations/ToRun` | Yes |
| `addOrthoHardwares`, `setOrthoHardwaresHidden`, `deleteOrthoHardwares` | POST `/orthohardwares/Add`, `/SetHidden`, `/Delete` | Yes |
| `updateOrthoHardware` | PUT `/orthohardwares/{OrthoHardwareNum}` | As a row |

`createPlannedAppointment` (POST `/appointments/Planned`) makes a planned appointment in one step, without its window. It is the better way for the question when the
Chart is left.

### What is missing

Each was looked for by its words in the whole specification and among the parts and members of the operations above. The same rows are in
[parity.md](../parity.md#operations-that-are-missing).

| | Needed for | What there is | Proposed | Kind |
|---|---|---|---|---|
| C1 | A click on a procedure button, and a typed or picked code | `createProcedures` takes finished entries. The rules that make entries (area, teeth, auto codes, visits, groups of visits, six pictures) stand in the Windows app only | **Decided 2026-12-31**, to be built before phase 3: `createProcedures` also takes `ProcButtonNum`, `ProcButtonQuickNum` or a code, each with teeth and surfaces, in place of finished `Entries`. A button and a typed or picked code are told apart in the request, as a button alone takes the quadrants in turn. When something lacks, nothing is written, and the answer names everything that lacks at once. Tested with the same examples as the Windows app. The page holds none of the rules | A member |
| C2 | Priorities added for a button's visits | `createDefinition`, which belongs to the setup (`DefEdit`) | **Decided 2026-12-31** with C1: the API adds them | Part of C1 |
| C3 | The reminder of preauthorizations | `PreAuthNeed` of each row in `getTreatPlanModule` (needs `TPModule`); decisions in `listWorkflowPredeterminations` (`TPModule` or `AppointmentsModule`) | `PreAuthNeed`, as it is after the decision, for each procedure in the answer of `createProcedures`. Until then the reminder comes only for who has those permissions | A member |
| C4 | Sending marked procedures by HL7 | `listHL7Msgs`, `listHL7ProcAttaches`: reading only | An action of its own, designed with HL7 | New, phase 7 |
| C5 | The tooth chart's size, the strip's height, which tab is open, kept for the person | G1 of [parity.md](../parity.md#operations-that-are-missing) | Nothing more | G1 |
| C6 | `procbuttonquick.*` as an event of the Chart | The events exist, `x-changed-by` of `getChartModule` doesn't name them | Name them | Text |
| C7 | Erasing or recoloring a drawing, moving, changing or deleting a text | `updateToothInitial` and `deleteToothInitial` want `If-Match`, but `ETags` of `getChartModule` has only the patient, the notes and the custom fields. So `getToothInitial` has to be asked before each | `toothinitials` among the `ETags` of `getChartModule`. Until then the extra request | A value |

Needed from other parts of this repository: [the drawing tools and a picture of the tooth chart](#what-the-page-needs-from-others).

## The page

Address `/patients/{PatNum}/chart`. **Large** makes the teeth large within this page, which is no second opening of the patient; `/chart/teeth` is the same in a window of its own.

### Wide screen

```text
+--------------------------------------------------------------------------------------------+
| the patient's header (shared) with its tabs                                                |
| Chart                                                      [New Rx] [Perio Chart] [...]    |
+--------------------------+--------------------------------------------+--------------------+
| TEETH [12 x][Large][...] | Enter Treatment | Missing/Primary | ...     | TREATMENT NOTE     |
|                          | [ 12 do fil                     ] [Enter]  | .................  |
|                          | Tooth 12, DO: Sample filling, TreatPlan    +--------------------+
|  <---- date slider --->  | TreatPlan | Complete | ExstCurProv | ...   | PATIENT INFO       |
|  text below              | M O D B L B5 L5   Date      [Dx, priority] | what else there is |
|                          | categories | their buttons [Procedure List]| the rest in short  |
+--------------------------+--------------------------------------------+--------------------+
| Progress Notes | Treatment Plans    F1 Everything | F2 ...   [dates v] [boxes v] [search]  |
| Date  Th Surf Dx Description                              Stat Prov Amount Code User Signed |
|   ...                                                                                      |
|            ( 2 selected  [Set Complete] [Group Note] [Sign Note] [Edit All] [Delete] ... )  |
+--------------------------------------------------------------------------------------------+
| Pictures: All | BW | Pano ...                                                       [^]    |
+--------------------------------------------------------------------------------------------+
```

- **Teeth above, notes below, both in view.** The upper row has one height (at most 330 pixels at 1280 and more), whatever stands in it: the buttons scroll by
  themselves, and diagnosis, prognosis and priority stand behind a button until one of them is chosen. The list has the rest and scrolls, not the page. A button above
  it gives it the whole page. `npm run look` holds the height and that the list begins in view.
- **What warns stands in the patient's header,** as on every page of a patient, whole and never as a number ([ui.md](../ui.md#the-frame)): premedication, the urgent medical note and allergies. The header
  doesn't scroll away, so one has them in view at the teeth and at the notes. It costs the Chart their lines of height, and only for patients who have alerts.
- **Patient Info in short:** in a few words what else there is, and how many problems and medications wait on a form; the panel has them by name. **Show all** has every field that the practice has chosen, and the whole treatment note, in a panel, with the way to Medical. Where there
  is less width, two buttons in the head of the page open them.
- **Filters stand above the list** and no longer in a tab: the views with their keys, dates and boxes as menus, the search. **Several at once...** in the menu of the
  boxes opens all of it in a panel, also the dates from and to. The chosen view and dates are in the address (numbers only), the search is not.
- **Treatment Plans** is a switch above the list, in place of a box in Enter Treatment. Where "Is TP View" is off for a view it isn't shown.
- **A bar at the foot of the list** comes with the second marked row: what can be done with all of them. What fits only some is grey and says why; what takes a
  permission that one hasn't stands under `...` with its name. The same is in the right-click and `...` menu of a row.
- **The list is the shared grid** (`ui/grid`): note below the row, procedures in the color of their status, anything else with its color at the edge; drawn only where it
  is seen, so there are no pages of 500. It keeps its order and opens at its newest end. Older rows come in above without moving what one reads; until then a line
  above it says so.
- **Group notes are typed in place:** the arrow of the row opens its text as a field. A double click opens the panel, with day, provider and procedures. Both work on the
  same draft, which stays while one is signed in, also with another patient ([ui.md](../ui.md#the-chart)). Above the list stands how many drafts there are.
  What one's own work has added to the note meanwhile, as a completed procedure does with its default note, goes to the end of the draft without a question
  (`NoteRow_TryTakeOwnAddition`).
- **Two people at once:** whatever is typed is saved by the version with which one began, never by that of the newest read, and only what one has changed oneself. So a colleague's newer day, provider, place or words
  are never written back: in Edit Procedure, Edit All, a group note and its day, the treatment note, and the texts on the teeth, where place and words are stored as one.

### Panels, dialogs, in place

| Form | What |
|---|---|
| **Side panel**, one at a time, with **Open as page** where a page exists | Procedure (also a new one that lacks something), Group Note, two people in one note (Theirs, Mine, Merged), Edit All, Sign Notes, Chart Views, Appointment (planned), Commlog, Lab Case, Treatment plan with its procedures, Group of visits |
| **Dialog** | Another code fits better; Set Complete with adjustments; Delete; another user's signature goes; the reminder of preauthorizations; planned appointment before leaving |
| **In place** | Append under a locked note; dates; boxes; priority of marked procedures; texts on the tooth chart |
| **A bar that goes by itself** | "Entered: 2 procedures", "3 deleted, 1 skipped: completed" with the rows named. Several refusals are one bar, not one box each |

**What is still open after a procedure was completed**: the materials of all that was completed together are asked for in one panel, as in the Windows app. Where a payer wants pictures or a narrative for
them, Attachments for the Claim opens as well, for the procedures' own provider only; everybody else finds it in the work list ([procedure.md](procedure.md#attachments-for-the-claim)).

When new procedures lack something, **one panel asks for all of it**: a line for each, with what is missing in it. Nothing is written before; Save sends the same entry
again with the answers. A dialog never opens another: answers are collected and sent once.

### Entering by typing

One line in Enter Treatment, in place of Type Proc Code: `3 mo comp`, Enter. Read from left to right: status (`tp`, `c`, `ec`, `eo`, `r`, `cn`) if given; teeth (`3`,
`3,4`, `2-5`, `a`), quadrant, arch; surfaces as the buttons write them; then a code, or the beginning of a button's or code's name. What was understood stands below
it while one types, and the teeth it names are marked in the tooth chart; if several fit, they are offered, and the arrow key goes there. Nothing typed for the teeth: the selected ones are taken. A button's name is sent as a
click on that button, a code with its teeth and surfaces (C1).

A comma with a space goes on to the next tooth, so that each can have its own surfaces: `11 b, 12, 13 mo fil`. `3,4` without a space are two teeth for one thing.

### Tablet

- Top: tooth chart over the whole width, tabs below it as a bar. Then the list with its most important columns (Date, Th, Surf, Description, Stat); the rest opens
  per row. Patient Info and treatment note are one line beside the title.
- **The upper row keeps its height for a finger too.** What doesn't fit in the tabs scrolls by itself, so the teeth stay beside what one presses for them and the notes begin in view. Held across, the cards at the
  side give their room to the tabs.
- **What was entered or set complete is said with its teeth, surfaces and name**, as the row itself can lie below: "Entered: #14 MOD White filling, three surfaces."
- **A tooth is tapped**, and its surfaces are buttons beside the teeth, which **Large** makes about twice as wide. Buttons of 44 pixels. Marked rows with boxes.
- Panels come from below. Signing takes the whole width.

### Parts of `web/src/ui` used

`ToothChart` with `ToothChartWords` beside it; `Grid`; `Panel`, `Section`, `Dialog`, `useAsk`; `Menu`, `MenuButton`; `ChoiceField`, `CheckField`, `DateField`,
`TextField`, `NoteField`; `Bar`, `Loading`, `Empty`, `Failed`; `useKeys` for F1 to F12, Enter, Delete, `Ctrl+Enter`, `Esc`.

### What the page needs from others

| From | What |
|---|---|
| `ui/tooth-chart` | The tools: pen, eraser, change color, move text (its README says they aren't there). A picture of the chart as a file, for Images and paper. For dictation later: work at half strength |
| `ui` | A box for signatures, shared with treatment plans and forms. A strip of pictures, shared with Imaging |
| `app` | Opening a panel that belongs to another module (Procedure, Appointment, Commlog, Lab Case, Treatment plan), since modules don't import each other. Drafts that outlive a page. Running automations. The composer of auto notes |
| `crates/paper` | Progress notes and the hospital's day report as PDF. The page hands over the rows as it shows them; nothing is asked of the API twice |

## Where each old function went

### Toolbar and its menus

| In the Windows app | In the web app |
|---|---|
| Print; Print Progress Notes | **Print** > Progress Notes, a PDF with preview |
| Print > Visit Summary, Record Visit | Under `...`, where the practice dictates: **Record Visit** when an appointment of today is recorded ([dictation.md](dictation.md)); **Visit Summary** writes the page that the patient takes home ([visit-summary.md](visit-summary.md)); **Dictate Next Steps** and **Dictations** ([dictation.md](dictation.md)) |
| New Rx; Rx Manage | Button **New Rx**; **Rx Manage** under `...` ([prescriptions.md](prescriptions.md)) |
| eRx; Refresh, Pending Prescriptions, Refill Requests, Transaction Errors | **eRx** under `...`, and one entry for the service's list of the other three. Refresh: left out, the page does it when eRx is closed |
| LabCase, Perio Chart, Consent, Exam Sheet | The same: Perio Chart as a button, the others under "...". A consent form opens on the page [Fill a form](form-fill.md); one with a table of procedures takes the marked ones, and asks when none is marked |
| Ortho and its tabs | Button named as the practice's first ortho tab, arrow for the others (place Ortho chart) |
| Tooth Chart > Show Big | **Large** in the corner of the tooth chart: the teeth stand beside the tabs, and below these what was planned and done on the chosen ones. Under `...` also in a window of its own. It follows changes |
| Tooth Chart > Save to Images | `...` and right click of the tooth chart |
| CCD, EHR | **EHR** under `...`, where the practice has it: its page has the summaries of care too |
| HL7 button | Under `...` by the name of its definition; it waits for C4 and says so |
| MedLab button | Under `...` by the name of its definition: the page [Medical labs](labs.md) |
| Layout: choose a layout; Add/Edit Layouts | Left out ([decided](#decided)): the page has one arrangement, with lines that can be moved and parts that can be closed. |
| Communication | **Communication** under `...` |
| Program links | At the end of `...`. One that is a web address opens; for a program it says "Opens only from the Windows app" |
| Commlog (only with eClinicalWorks) | Commlog is on every page of a patient |
| Panel of eClinicalWorks, its hidden buttons, its own layout | Left out ([decided](#decided)); shown as "In the Windows app" |

### The teeth through time

Under the teeth the slider has one step for each day on which one of the shown procedures was planned, entered or done, and today. The day of a
visit that is still to come is no step: it changes nothing on the teeth. On an earlier day the line below it
says what that day brought: "Planned: 14 Sample crown. Completed: 3 MO Sample filling". **Play** goes through the days from the first to today, or on from the day that one
looks at, each for a quarter of a second to one second, so that all of it takes about twelve seconds. **Stop**, or a hand on the slider, ends it there. It asks the API for nothing:
what the teeth were like follows from the rows that are there ([which procedures](#tooth-chart)).

### Tooth chart, slider, notes, Patient Info

| In the Windows app | In the web app |
|---|---|
| Click, second click, drag over teeth | The same. By keyboard: arrow keys and Space |
| Date slider and its date | The same; also with the arrow keys. A line says what was planned, done and found on that day. New: [Play](#the-teeth-through-time) |
| Line of text below the chart | The same |
| Grip at the corner; double click on it | The line between left and right; double click for the usual size |
| Treatment note; saved when the mouse or cursor leaves | The pencil at the note, or **Treatment Note** in the head of the page, opens it beside the page; saved with **Save**. Nothing is saved by leaving: what isn't saved is asked about |
| Patient Info, double click on a row | In the panel Patient Info the name of each field leads to its place: Medical, Referrals, Edit Patient, the payor types, and for the practice's own fields the page Family. Broken appointments are only counted. Medical facts and restrictions have the practice's color at their edge |
| Right click > View DOB | **View DOB** at the field, where the birth date is masked. The audit trail says so |
| Copying cells and rows (menu of every list) | `Ctrl+C` in the grid |

### Enter Treatment

| In the Windows app | In the web app |
|---|---|
| Surface buttons M, O/I, D, B/F, L, B5, L5 and the surface field | The same; or a click on the surface of the tooth; or typed |
| Entry Status | The same six |
| Date, box Today | Date field that stands at today; it is marked when it is another day |
| Diagnosis, Prognosis, Priority | The same three |
| Type Proc Code, OK, Enter | The one line for typing |
| Procedure List | The same button; or type the code's name |
| Categories, buttons, quick buttons with labels | The same, in the same order and lines. What a click makes is the API's work (C1) |
| Box Treatment Plans | Switch above the list |
| Click on the open tab closes the tabs | The same, as a small arrow |

### Missing/Primary, Movements, Draw, Ortho

| In the Windows app | In the web app |
|---|---|
| Missing, Not Missing, Hidden, Primary, Permanent | The same buttons; also in the right-click menu of a tooth |
| Edentulous, Set All Primary, Set All Permanent, Set Mixed Dentition; Unhide with its list | The same |
| - and + for Shift, Rotate, Tip; the fields; Apply; Clear for Selected or All Teeth | The same |
| Pointer, Pen, Eraser, Change Color, Move Text | The same tools. The eraser also erases with one press |
| Ten colors, black, Other | The same |
| Text: Add, Delete, double click to change | The same, typed in the tab. In the list, Ctrl and an arrow key move a text, and the Delete key takes it away |
| Ortho: Show grids, ortho mode, graphics, hidden, exam day | Graphics, hidden and exam day in the tab Ortho; grids and ortho mode in the [ortho chart](ortho-chart.md) |
| Hardware: Add Single, Prescriptions, Copy, Delete, Hide, Unhide, double click on a piece | The [ortho chart](ortho-chart.md), tab Hardware |
| Ortho grids in place of the list; double click opens the ortho chart | A button for each tab of the [ortho chart](ortho-chart.md), in the tab Ortho |

### Planned appointments

| In the Windows app | In the web app |
|---|---|
| Add | **Add**: a panel with the planned procedures that are on no planned appointment, by priority, those marked in the progress notes ticked, and a note. `createPlannedAppointment` makes it; length and providers come from the procedures |
| Delete, Done, Show Completed | The same |
| Up, Down | Up and Down, in the row below the list and in the menu |
| Pinboard | **Pinboard**: it goes to the appointment book, as in the Windows app. Later also **Schedule**: the book opens beside it ([ui.md](../ui.md#the-appointment-book)) |
| Double click | The same, or Enter: the panel Appointment |
| Right click > Scheduling | Waits for that part of the appointment's panel, and says so; **Lab Case** is there too, for this appointment |
| Columns Note and Scheduling | Below the row, so that nothing scrolls sideways |

### Show and the list

| In the Windows app | In the web app |
|---|---|
| Chart views, F1 to F12 | Buttons above the list, the same keys |
| Add, double click to edit, Up, Down | `...` above the list, **Edit Chart Views...**: a panel with the same |
| All boxes, All, None | Menu **Boxes**, with the same names and the same rules between them; all at once in a panel, which has Is TP View and Show Auto Commlogs too. The last is kept for the user |
| Dates with `...` | Menu **Dates** |
| Search and its X | Field above the list |
| "Custom View" | No view is marked, and a mark says it. A new view begins with the boxes that show |
| Pages of 500 | Left out: the list is one |
| Click on a column head | Left out: the list keeps the order of the days |
| Click on a group note's first line marks its procedures | The same |
| Click or double click into a group note; Enter, F2 | The arrow of its row, or the right arrow key. F2 is the second view |
| Double click on a procedure or other row; Edit Procedure, Open | Double click or Enter: its panel, for a procedure [Edit Procedure](procedure.md); a sheet or an eForm opens on its page, an old questionnaire on the page Forms. A deleted sheet, a deleted procedure and audit mode open what there is to read |
| Open Group Note; Group Note; Auto Note; Edit Auto Note; Append; Add Procedure; Sign Note | The same names in the bar, the right-click and `...` menu |
| Dictate, Insert Auto Note, Open Group Note on the note's own menu | Buttons under the open note; a double click on the row opens its panel |
| Set Complete, Set Existing Current, Set Existing Other, Edit All, Delete | The same, in the bar and the menu; key Delete. Backspace: left out |
| Print Day for Hospital; Print Routing Slip | **Print** |
| Attach Lab Fee, Detach Lab Fee | The same, Canada only |
| Group for Multiple Visits; View Multivisit Groups with Ungroup | The same; the group in the panel |
| New Chart Letter, Edit Document, Properties, Delete Chart Letter | `...` menu; they open [Letters and labels](letters.md), the last three at the properties of the letter |
| Refresh (main menu and notice line) | Left out: the page keeps itself current; the browser reloads |

### Treatment plans, pictures, the rest

| In the Windows app | In the web app |
|---|---|
| Plans: click, several, double click; New TP | The same; the double click opens the plan's panel |
| Procedures of the plans: double click; Set Priority | The same; Set Priority below the list and in the menu of a row |
| Strip: tabs, open and close, drag its edge, double click on a picture | The same; one click opens the viewer |
| Question for a planned appointment when leaving | The same question, before the page is left |
| Dictation tab with Listen, Dictate, Undo, Pause, Throw Away, Add to Chart, its lines and orders | Next steps are dictated from `...`, and read line by line ([dictation.md](dictation.md)). The rest is in the Windows app. Where the practice dictates, the entry "Exam and treatment by voice" under `...` says so |
| Pop-ups of the patient | In the patient bar, on every page |
| Changes to a chart letter that was still open in the word processor when the program closed: store them? | The changed file is put in by hand ([Letters](letters.md)) |
| Hooks for plug-ins | Left out ([decisions.md](../decisions.md#22-what-isnt-built)) |

## What is built

What is different from the drawing, and what isn't there:

| | |
|---|---|
| Entering treatment | The line, the six statuses, surfaces, date, diagnosis, prognosis, priority, quick buttons, the practice's buttons, Procedure List, and the panel that asks for what lacks. It needs a server that makes the entries itself (C1); the page asks for that. Where it isn't, the line says so before anybody types, and field, statuses and buttons are closed; all that is no entering stays open there. After planning, what the patient's carrier or the practice's list wants a preauthorization for is asked about once, and leads to the panel Predeterminations; it is read after the save (C3) by who may open treatment plans. Not there: one's own buttons, the six pictures of a new patient |
| Automations | After entering as completed, Set Complete, and completing an appointment: messages, commlogs, restricting the patient's scheduling or allowing it again, the patient's status. `listAutomationsToRun` says which. A consent form, an exam sheet or a letter is offered with a button, which opens it filled in a tab of its own. A status for a patient who still has appointments in the future stays as it is, and that is said |
| The look of the teeth | Not that of the Windows app ([decisions](../decisions.md#14-tooth-chart)): refined models, enamel and roots as they look, without gums. What is on which tooth, in which color, and where one clicks is the same. Crowns, pontics and veneers look like glazed ceramic, fillings lie a little lower with a fine edge, an implant is a threaded screw, root canals and posts are seen through the root, each in the color of its status. A sealant keeps its S and also shows in the fissures. The chosen teeth have a blue column and a filled number |
| A tooth in words | What is on it, as the list of words says it: when the mouse rests on it, when a finger stays on it (which then chooses nothing), and while the keyboard is on it |
| The tongue's side | **Tongue side** in the menu of the tooth chart, and as a button over the large teeth, shows the two outer rows from the tongue; **Front side** brings them back. Mirrored, as in the Windows app: each tooth keeps its place over its number, and mesial stays toward the middle. The band L5 is half as high there, as nothing hides it. Drawings and texts made by hand are hidden meanwhile, and a line below the teeth says so. Another patient, leaving the Chart, and a tool to draw with bring the normal view back. Nothing is saved, and prints and saved pictures always show the normal view |
| Tilting, turning, making larger | On the large teeth, as in the Windows app since 1.0.4: tilted from -20 to 75 degrees, each tooth turned by up to 70 to each side, up to four times larger. **By mouse:** the right button held and moved, the wheel, and the wheel held to move the larger chart. **With two fingers:** apart or together for the size; moved together they tilt and turn, or move the chart while it is larger. **By keyboard**, on a tooth: Shift and the arrow keys, plus, minus and 0. Larger, Smaller and **Back to normal** are in the menu too, and Back to normal is a button while anything is changed; a double click beside the teeth does the same. What is seen is what is clicked. Drawings and texts are hidden while the angle is another one, and a line below the teeth says so. It ends with another patient, with a tool to draw with, and with the small teeth; nothing is saved, and prints and saved pictures show the normal view |
| The practice's ground | The teeth stand on the color that the practice has chosen for the chart, in a framed field of its own; where that is white, or none, on the card. A letter or a number that couldn't be read on it is black or white |
| Save to Images | In the menu of the tooth chart: the teeth as they show, with what is drawn on them and nothing selected, 1,230 by 921 points, as a PNG of less than 1 MB in the category for tooth charts. Without the file's name or its contents saying whose it is. On an earlier day of the slider the description says which. The same picture sent again, after an answer that was lost, is the same file; a file that couldn't be recorded is taken back (`discardDocumentFile`) |
| Printing | The routing slip of an appointment, from its row: filled from what the records say now, by the practice's first layout for it. **Progress notes** and **day for the hospital** the web server draws: the page sends the rows as the list shows them, each with its record's number and the values it was made from, and the server compares them with the chart as it is then. What has changed is said by name, and **Print as it is now** sends them once more. Letters not yet |
| Clinics | Edit Procedure and Edit All offer those that one may choose: for a user who is kept to some clinics, these, and the one that is set |
| The list beside a panel | The columns grow narrower together as far as they may, and the row that the panel is about stays in sight |
| Missing/Primary, Movements | All of it. The field of a movement that was typed stays when another movement is changed by its button |
| Planned Appts | Adding, deleting, the order, Done, Show Completed, Scheduling and the lab case. The question for a planned appointment when the Chart is left: it comes before the page is left, and after Yes one goes on. **Pinboard** puts the marked ones on that of the appointment book and goes there, with the checks of the Windows app; one without an appointment stays planned, and a new one is made from it |
| Draw | All of it, beside the small tooth chart. What is drawn shows at once and is stored one after the other; what is refused goes away again, and that is said. With the large teeth too |
| Statuses, deleting, Edit All | Set Complete for procedures, an appointment or a task; Existing Current and Other; Delete; Edit All; visits that belong together. Where the stock of supplies is counted, the panel Materials Used opens for what was completed and waits for it. Their provider is asked at once for the attachments that a payer wants ([procedure.md](procedure.md#attachments-for-the-claim)) |
| Notes | Group notes: new, typed, changed, locked, made invalid, added to; two people in one note. Signing: several notes at once, the one or two boxes of a group note, and what is added to a locked one. **Change User** lets a second person sign in for it, as soon as the web server can; until then it says so. Signing on a signature pad stays in the Windows app. **Auto Note** and **Edit Auto Note** at each of them, with the shared composer ([app](../../web/src/app/README.md)). Dictation and printing come with their shared parts |
| Edit Procedure | From a row, and for one that isn't entered yet from the questions: [procedure.md](procedure.md) |
| Chart views | New, changed, moved, deleted, with boxes, dates and columns |
| The large tooth chart | The same page with other parts in view: the drawing goes on, and the list keeps what is typed in it and how far it is scrolled. In a window of its own (`/chart/teeth`) it is an opening of the patient. |
| Medical, not dental | By the practice's preference only. A clinic's own mark waits for the choice of a clinic in the frame |
| Tab Ortho | What hardware there is of an exam day, Show Graphics and Show Hidden for the teeth, and a button for each tab of the [ortho chart](ortho-chart.md), where all of it is changed |

## Decided

On 2026-12-31.

| | What | Decided |
|---|---|---|
| 1 | Own layouts of the Chart (sheets of the kind Chart Module, one chosen by each user) | Left out. They place parts by pixels, which doesn't fit a page that adapts |
| 2 | eClinicalWorks: its panel, its layout, the buttons it hides | Left out |
| 3 | The rules of procedure buttons and of typed or picked codes (C1, and C2 with it) | They go into the API before phase 3. The page holds none of them ([decisions.md](../decisions.md#26-entering-procedures)) |
| 3a | One of several lacks something or is refused | Nothing is written. Everything is named at once, and the page asks for it in one panel |
| 4 | A procedure's own note | As in the Windows app: typed with the procedure, here in its panel. In the list only group notes are typed |
| 5 | The date of existing work of another office | As in the Windows app: the day is sent as `DateTP`, and no `ProcDate` |
| 6 | Attachments and materials that are asked for after each completed procedure | One panel for all that was completed together |
| 7 | The Canadian lab fee | Here, in phase 3 |

## What was not read

| | |
|---|---|
| Read whole | `ControlChart.cs`, its 15 parts, the texts and events of its designer file; `FormProcEditAll`, `FormSignNotes`, `FormProcNoteAppend`, `FormMultiVisitGroup`, `FormChartView`, `FormChartViewDateFilter`, `FormToothChartingBig`, `FormProcGroup` with its two parts; `ToothChartPainter`; `ProcStatusChange`; `ChartModules.MakeProgNotes` |
| Only the parts that matter here | `ProcNoteEditing`, `GroupNotes`, `ProcButtonVisits`, `AutoCodeItems`, `AppointmentL`, `ChartModuleReads`, `ProcedureSaves`, `DisplayFields`, `ChartLetterL`, `Tooth` |
| Not read | Edit Appointment and the other windows that open from here and have places of their own; the service of electronic prescriptions; the dictation's own classes; `SheetLayoutController`; the calculation of estimates, which is the API's |
| From the source alone, not tried | Everything here. No program was started. Least sure: on which page of 500 a patient opens; the exact codes of refusals marked "in words" |
| From the specification alone | What an operation does. Nothing was sent to a server |

## Related

[ui.md](../ui.md) · [parity.md](../parity.md) · [plan.md](../plan.md) · [design.md](../design.md) · [obstacles.md](../obstacles.md) ·
[the tooth chart](../../web/src/ui/tooth-chart/README.md)
