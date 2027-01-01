# Changes of a family

Id `family-changes`: three panels beside the page, and what only needs a yes. They have no address of their own. Parts and words as in [ui.md](../ui.md). What each change checks,
asks and saves is in parts 2 and 3 of [Family](family.md); this page says how it looks here.

Read from the Windows app: the toolbar and the menus of `ControlFamily`, and `FormCloneAdd`. The rules are functions in `web/src/modules/family/changes/changes.ts`, with their tests beside them.

## Where it is opened

| Place on Family | Action | How |
| --- | --- | --- |
| `...` of a member | Family relationships | [Edit patient](patient-edit.md), at its section Relationships |
| | Set Guarantor, Delete | A question |
| | Move to another family | The panel **Move** |
| Super family | Add | In no super family yet: the family begins one at once. Else the panel **Add to the super family** |
| | Remove | At once |
| | Disband | A question; where the head of the super family is gone, it says so |
| Patient clones | Add | The panel **Add a clone** |
| | Sync | A question, then a panel with what was changed in each chart, and **Copy All**. **Copy All** is the way to print it: into a text program. The window has Print as well |
| | Break | A question; for the original it says that every link goes |

After each of them a line says what is so now. When the API refuses one, its reason stays until it is closed, and the page is read again. So it is after a lost answer: the page shows whether it is done, and the same once more is the same change, never a second one.

What ends is what one was asked about. A patient is deleted in the version that was there when the question came. For the clones and the super family the API takes no version: after the yes the page looks whether they are still the same, and otherwise does nothing and says so.

## Move

To an existing family, found by any of its members, or to a new one. Below the field it says whose family it is, with its members and address. "What happens" says what becomes of popups, financial notes and super family, where the Windows app asks several questions one after the other. Somebody who is a guarantor can't begin a new family. The same family is refused with a sentence. A family that is with a collection agency is asked about, and the harmless answer is the usual one.

## Add to the super family

The family is chosen in the same way. One that is in this super family already is refused. One that heads another super family asks for one of two things: all of that super family comes along, or it is disbanded and only this family comes.

## The insurance of the super family's guarantor

With `SuperFamNewPatAddIns`, when the guarantor of the super family is the subscriber of an own primary plan, the panel goes on after a family has joined, also after a move to a new family that stays in the super family: would one like to add that plan to the patients of this family? When a whole super family joins, each of its families can be left out.

Everybody becomes the subscriber of their own coverage. Who has a `MedicaidID` is done with that as the subscriber ID. The others stand in the panel with a field each, where the Windows app opens the plan's window for one after the other. Who gets no ID loses the coverage again; one whose save got no answer may have it, and keeps it.

## Add a clone

Names and birth date to read, a masked one with **View** for whoever has `PatientDOBView`; specialty, primary provider (the practice's default at first, also one that is hidden by now) and, with clinics, the clinic. A specialty that another clone has isn't offered. With clinics a specialty is offered only where a clinic has it, and Unspecified for the clinics that are left without one. The clone is the selected patient afterwards. If its insurance could not be copied it is there all the same, and a line says how to copy it.

## From another page

`openPanel("family-changes", { PatNum, what })`, with `what` being `"move"`, `"super family"` or `"clone"`.

## Operations

`getFamilyModule` for the family shown, `getPatientFamily` for the one that is chosen, `setPatientGuarantor`, `movePatient`, `deletePatient`, `addToSuperFamily`, `removeFromSuperFamily`, `disbandSuperFamily`, `createPatientClone`, `syncPatientClones`, `breakPatientClones`, `showPatientField` with the place `CloneAdd`, `getPatientInsuranceSummary`, `addSuperFamilyInsurance`, and for the IDs `getInsPlanEdit`, `saveInsPlanEdit`, `cancelNewInsPlanEdit`.
