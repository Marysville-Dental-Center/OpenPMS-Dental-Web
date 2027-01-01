# Display fields (`display-fields`)

**Address** `/setup/display-fields?view={Category}` · size M, **phase** 6 · [parity.md](../parity.md#setup)

**Status.** 2027-01-01. Built. The lists at the left, the columns of one at the right; the columns of a chart view belong to the Chart.

`FormDisplayFieldCategories`, `FormDisplayFields`, `FormDisplayFieldEdit`; for the ortho chart `FormDisplayFieldsOrthoChart`, `FormDisplayFieldOrthoEdit`, `FormOrthoChartSetup`, `FrmOrthoChartTabEdit`.

## The columns of a list

| | Rule | Read in |
|---|---|---|
| Which there are | `columns.data.ts` has them all, with their widths and for whom: clinics, hospitals, EHR, a medical practice | `DisplayFields.GetAllAvailableList` |
| Usual ones | A list without rows of its own shows them. One that is saved just like them has no rows either | `DisplayFields.SaveListForCategory` |
| Headings | No two are the same, and none is the name of another column | `FormDisplayFields:220` |
| Width | 1 to 2000, in the pixels of the Windows app | `FormDisplayFieldEdit` |
| ERA | Recd and Patient stay | `DisplayFields.IsRequiredField` |
| SuperFamily | Fields of patients can be columns; only their heading changes | `FormDisplayFieldEdit:40` |
| What a feature had | Tobacco Use, Admit Date and Discharge Date go when EHR or hospitals are switched off | `FormDisplayFields:45` |

**New:** how the list looks, with invented entries.

## The ortho chart

Each tab has its fields; one field can stand on several, and has a width on each.

| | Rule | Read in |
|---|---|---|
| Name | Patients' charts name a field by it, so each only once; the display name is what shows | `FormDisplayFieldOrthoEdit:330` |
| Type | Text, a pick list, the signature or the provider. Another type clears the pick list, which is asked about. Only one field is the signature | `FormDisplayFieldsOrthoChart:560` |
| Taken away | Asked about when patients have something in it and no other tab shows it. What they have stays, and the field is offered again | `FormDisplayFieldsOrthoChart:320` |
| Two people at once | Each field and each tab is as whoever changed it has it. What both changed stays as it is here and is named, before one saves; **Show theirs** takes it instead | `OrthoSaves.SaveColumns` |
| Tabs | Named, dragged, hidden, never deleted; one always shows. They are saved by themselves | `FormOrthoChartSetup:120` |

**Operations:** `getDisplayFieldsOfCategory`, `setDisplayFields`, `listRecordUses`, `saveOrthoChartColumns`, `replaceOrthoChartTabs`.
**Permission:** `Setup`.
