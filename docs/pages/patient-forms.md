# Forms (`patient-forms`)

**Address** `/patients/{PatNum}/forms` · **size** M · the window Patient Forms (`FormPatientForms` with `PatientFormsList`), and the two windows that choose a new form (`FrmSheetPicker`, `FrmEFormPicker`).

![The forms of a patient, with a line about answers that wait for somebody to look](../images/page-forms.png)

Read from the Windows app at 87620d5e0 (release 1.0.4), but for eForms.

**Status.** 2027-01-01. The list, the adding and the import of sheets are built (`web/src/modules/forms`), against made-up answers; not yet tried with the API's trial server. See [Left out](#left-out).

## What it shows

A patient's sheets (patient forms, medical histories; consents where the practice wants them here), eForms and scanned forms, the newest first.

| Column | What |
|---|---|
| Type | Sheet, eForm or Document |
| Description | Bold while the form waits in the kiosk, or its answers wait to be taken over |
| Status | **Kiosk**, **Waiting for patient**: the patient is to fill it. **Submitted online**, **Filled**: its answers can be imported. **Being filled**: a patient is to finish it, and nothing is imported before. **Imported** |
| Kiosk | Its place in the patient's queue |
| Image Category, Submitted | Of a scanned form, where it is filed; when the patient gave it in |
| Updated | Behind **Columns** |

**Both, Sheets, eForms** and the order are kept for each person, in the same place as the Windows app keeps them (`userodpref`, `PatientFormsView`). A scanned form shows with the sheets, as there.

## What one does

| Old | New |
|---|---|
| Double click | Double click, Enter, or **Open**: the sheet or eForm on [its page](form-fill.md), a scanned form in [Imaging](images.md) |
| Add Sheet | A panel with the practice's forms; **Fill here**, or **To Kiosk** |
| Add eForm | A panel; the chosen one opens on its page |
| Pre-Fill, Copy | In the row's menu. For sheets only |
| Import | At a form that waits for it, beside its status, and in the row's menu: [below](#import). On a phone and a tablet held upright the description, Import and the status come first |
| Kiosk, the entries of Setup | Under "…" |

**Add Sheet.** Several can be ticked for the kiosk; they go there in one save, all or none. One at a time is filled here. The window let one choose several for both and opened only the last: here the button says so. A double click on one fills it here, as long as no other one is ticked.

- **A form with a table of procedures** asks for them: all of the patient, the newest at the end. Without any it can go on too.
- **A form whose text names an appointment** asks which, when there are several. The only one is taken by itself.
- **Nothing is stored** by choosing: a form that is filled here is saved on its page.
- **A sheet that was filled here,** also by Pre-Fill or Copy, stands selected in the list afterwards (`?Selected={SheetNum}`).
- **An answer that was lost** may mean that the forms are in the kiosk. The panel is closed under a question then, and **Send again** sends the same with the same key, so they come there once.

## Import

`/patients/{PatNum}/forms?Import={SheetNum}`, in the place of the list; `&Is=eForm` for [an eForm](eform-fill.md#the-import). Each answer of a patient form or a medical history stands beside what the chart has, and what is ticked goes to
the chart in one save.

- **Ticked at the start** is what differs. An answer that is empty takes nothing away: the chart's value stays until somebody empties the import value.
- **An import value** is changed in its line: click, or Enter. Escape leaves it as it was.
- **Who sent the patient, and medications that they typed,** are chosen from the practice's lists first.
- **To be compared with the chart** names above the table what would be written over. An address is one thing there, and so are the name and phone of the emergency contact: when a part of it differs, every part is named that isn't the same on both.
  Where a part of the chart's own would stay beside a new one (a new street, and the form gives no city, or somebody doesn't tick it), a line above the address says which part stays, before Import is pressed. The ticks are left to the staff.
- **Same for entire family** is there whenever the form has an address. Ticked, the family gets the address too.
- **Allergies, problems, medications:** Yes adds one or sets it active again, No sets it inactive. Where nobody can tell which of several a No means, none is ticked. A name that looks
  almost like one that the patient or the list has is pointed out.
- **A name that the practice's list of allergies or problems lacks** goes in as "Other", in the patient's own words, as they stand on the form. **Add this name to the practice's list** is a choice of its own at the line, and begins without a tick.
  Hidden names of the list count as the practice's. Where the list has no "Other", adding it there is the only way, and the line says so. What the chart has under "Other" is found again by its words. With the tick the list gets that name, and the chart's entry becomes it: two saves before the rest. When the second fails the page says that the list has the name and the chart still has the patient's words; **Retry** sends only the second, or it is left as "Other". Before the import it is asked once more about each such name
  that would be left out without anybody having decided that.
- **What becomes inactive** is named once more in a question before the save, each allergy, problem and medication by its name.
- **A birth date that can't be read** stops the import until it is changed or left out.
- **Masked numbers** stay masked, with **View** for who may. A masked one on the form is no answer.
- **Somebody else has changed the same meanwhile:** nothing is saved, and the line shows the new value.
- **No answer came:** nothing can be changed, and **Retry** sends the same with the same key. When nobody can say any more what became of it, the lines begin again with what the chart
  has then.
- **Nothing is new:** the button says **Mark as imported**.
- **The insurance cards** that the patient took with the form stand above the lines, one picture for each side, and each opens whole in a tab of its own. They can be folded away.
- **Insurance** is shown beside what the patient has, also as it was read from the card. What is new goes to the patient's **pending insurance**, as a save of its own before the rest; on the page Family somebody chooses the plan for it. A person says who the subscriber is
  where the name on the form fits nobody or several, and how the patient is related to them. Without a subscriber in the chart or without an ID it can't be added. Of an insurance that the patient has already, and of which only the group or the telephone differs,
  the line begins without a tick. What isn't set for import keeps the form among those to import, unless **The insurance is done** is ticked.

## Operations

| Operation | For | Permission |
|---|---|---|
| `getAccountModule`, else `getFamilyModule`, else `getChartModule` | [Opening the patient](communication.md#operations), before anything else | `AccountModule`, `FamilyModule`, `ChartModule`: the first that the person has |
| `getPatientForms` | The list | Any module's |
| `getRecordsForSheet` | Procedures and appointments to choose from, when a form asks | Any module's |
| `fillSheet`, `createSheets` | To Kiosk: each form filled from the records, then all in one save | Any module's; anybody |
| `setUserOdPrefs` | What one chose to see | Anybody |
| `getSheetWhole`, `getPatientFormImport` | The form, and what the chart has beside it | Any module's |
| `getDocumentFile` | The pictures of the insurance cards | `ImagingModule` |
| `importPatientForm` | Import | Anybody |
| `showPatientField` | View, at a masked number or birth date | `PatientSSNView`, `PatientDOBView` |
| `listAllergyDefs` | Names that look alike | Any module's |

Layouts, their fields, eForms and the image categories come with the practice's lists (`SheetDefs`, `SheetFieldDefs`, `EFormDefs`, `Defs`). Of a kind for which the practice has no layout the built-in ones are offered.

**With keys:** in the list up and down, Enter opens, and the menu key opens the row's menu.

## Setup

Whether a patient's consents stand here too is set in Setup > Forms and Notes > Patient Form Options, `/setup/forms?view=options` (`web/src/modules/setup/sheets/pages.ts`), after
`FrmSheetSetup`. Needs `Setup`. Here it is under `...`, beside the ways to the layouts and to the image categories.

## Left out

| | Why |
|---|---|
| Checking an address with the post on import | In Edit Patient |
| Kiosk | With its own page |
