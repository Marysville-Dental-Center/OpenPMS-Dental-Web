# Forms (`patient-forms`)

**Address** `/patients/{PatNum}/forms` · **size** M · the window Patient Forms (`FormPatientForms` with `PatientFormsList`), and the two windows that choose a new form (`FrmSheetPicker`, `FrmEFormPicker`).

**Status.** 2027-01-01. The list and the adding are built (`web/src/modules/forms`), against made-up answers; not yet tried with the API's trial server. Import comes next, see [Left out](#left-out).

## What it shows

A patient's sheets (patient forms, medical histories; consents where the practice wants them here), eForms and scanned forms, the newest first.

| Column | What |
|---|---|
| Type | Sheet, eForm or Document |
| Description | Bold while the form waits in the kiosk, or its answers wait to be taken over |
| Status | **Kiosk**, **Waiting for patient**: the patient is to fill it. **Submitted online**, **Filled**: its answers can be imported. **Imported** |
| Kiosk | Its place in the patient's queue |
| Image Category, Submitted | Of a scanned form, where it is filed; when the patient gave it in |
| Updated | Behind **Columns** |

**Both, Sheets, eForms** and the order are kept for each person, in the same place as the Windows app keeps them (`userodpref`, `PatientFormsView`). A scanned form shows with the sheets, as there.

## What one does

| Old | New |
|---|---|
| Double click | Double click, Enter, or **Open**: the sheet or eForm on [its page](../parity.md), a scanned form in [Imaging](images.md) |
| Add Sheet | A panel with the practice's forms; **Fill here**, or **To Kiosk** |
| Add eForm | A panel; the chosen one opens on its page |
| Pre-Fill, Copy | In the row's menu. For sheets only |
| Kiosk, the entries of Setup | Under "…" |

**Add Sheet.** Several can be ticked for the kiosk; they go there in one save, all or none. One at a time is filled here. The window let one choose several for both and opened only the last: here the button says so.

- **A form with a table of procedures** asks for them: all of the patient, the newest at the end. Without any it can go on too.
- **A form whose text names an appointment** asks which, when there are several. The only one is taken by itself.
- **Nothing is stored** by choosing: a form that is filled here is saved on its page.
- **An answer that was lost** may mean that the forms are in the kiosk. The choice can't be changed then, and **Retry** sends the same with the same key, so they come there once.

## Operations

| Operation | For | Permission |
|---|---|---|
| `getAccountModule`, else `getFamilyModule`, else `getChartModule` | [Opening the patient](communication.md#operations), before anything else | `AccountModule`, `FamilyModule`, `ChartModule`: the first that the person has |
| `getPatientForms` | The list | Any module's |
| `getRecordsForSheet` | Procedures and appointments to choose from, when a form asks | Any module's |
| `fillSheet`, `createSheets` | To Kiosk: each form filled from the records, then all in one save | Any module's; anybody |
| `setUserOdPrefs` | What one chose to see | Anybody |

Layouts, their fields, eForms and the image categories come with the practice's lists (`SheetDefs`, `SheetFieldDefs`, `EFormDefs`, `Defs`). Of a kind for which the practice has no layout the built-in ones are offered.

**With keys:** in the list up and down, Enter opens, and the menu key opens the row's menu.

## Left out

| | Why |
|---|---|
| Import | Comes next. Until then its button says "Use the Windows app" |
| Filling, Pre-Fill and Copy | Come with the page that [fills a form](../parity.md) |
| Kiosk, Setup | With their own pages |
