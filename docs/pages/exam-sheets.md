# Exam sheets (`exam-sheets`)

**Address** `/patients/{PatNum}/exam-sheets` · **size** S · [parity.md](../parity.md#chart) · the window Exam Sheets (`FormExamSheets`), read at
[OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Built (`web/src/modules/forms/exams`), with its tests, and tried with the API's trial server: adding, a save
without an answer, opening, deleting, the list and the preview in a second window, and a person without the permission.

A patient's exams on sheets, under the tab Chart. They are no part of the list [Forms](patient-forms.md), as in the Windows app, and are filled, signed, printed and deleted on [the page of all forms](form-fill.md): there
is no second way to fill a sheet.

| | Rule | Read in |
|---|---|---|
| Columns | Date, Time, Description, Type; by date, the newest at the end | `FormExamSheets.FillGrid` |
| Type | The exam's layout as it is called now; empty where that is gone | `FormExamSheets.FillGrid` |
| Show Types Filter | **All types**, or one of the practice's exam layouts. It stands in the address | `FormExamSheets.FillListExamTypes` |
| Preview | The selected exam on its paper, beside the list or below it on an upright tablet. One can't type into it, and it is no entry in the audit trail. The window showed the first page; here one scrolls to the others | `FormExamSheets.ShowPreview` |
| Selected at first | The newest, which is also the one that was added just now. The window selected the oldest at first, and the new one after Add | `FormExamSheets.FormSheetFillEdit_Add_FormClosing` |
| Add | One layout of the practice, chosen in the button's menu. Without any the button says so: the program has no exam layout of its own. Nothing is stored before the first save | `FormExamSheets.butAdd_Click`, `FrmSheetPicker` |
| Open | Double click, Enter, or the row's menu | `FormExamSheets.gridMain_CellDoubleClick` |
| Setup > Sheets | Behind "…", with the permission Setup | `FormExamSheets.menuItemSheets_Click` |

**Live:** an exam that somebody adds, changes or deletes shows by itself, in the list and in the preview.

**Operations**

| Operation | For | Permission |
|---|---|---|
| `getChartModule`, else `getFamilyModule` | [Opening the patient](communication.md#operations), before anything else | `ChartModule`, `FamilyModule`: the first that the person has |
| `listSheets` | The list, with `SheetType` `ExamSheet` | `FamilyModule` or `ChartModule` |
| `getSheetWhole` | The preview | The same |

The layouts come with the practice's lists (`SheetDefs`), and so do the auto notes that a field may begin with.
