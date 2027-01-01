# Claim form editor (`claim-form-editor`)

**Address** `/setup/insurance/claim-forms/{ClaimFormNum}` · size L, **phase** 7 · [parity.md](../parity.md#setup)

**Status.** 2027-01-01. Built: `FormClaimFormEdit`, `FormClaimFormItemEdit`. Where each field stands on one of the practice's claim forms. Everything is saved together.

| | Rule | Read in |
|---|---|---|
| Places and sizes | Hundredths of an inch from the upper left corner. A width or height of 0 is no limit. Text begins a sixth of its size right of its place | `FormClaimFormEdit`, [the web server's drawing](../../crates/paper/src/claim.rs) |
| Amounts | End at their place, as do the letters of the diagnosis codes. Lab amounts: of ten procedures | `FillDisplayStrings` |
| What stands at a field | An X, an amount, today in the field's format; else the field's name | `FillDisplayStrings` |
| Move | With the mouse, or the arrow keys by 1, with Shift by 10; all that are marked, and none off the form. Or by numbers: one number for all that are marked | `FormClaimFormEdit_KeyDown`, `panel2_MouseMove` |
| Several | With Ctrl, in the list or on the form. What they don't have alike is blank | `FormClaimFormEdit:574` |
| A new item | Comes at 540 from the top, and is marked | `butAdd_Click` |
| Field Name, Format String | The same fields, by name, with those of the 15 procedures at the end. Dates show nothing without a format | `FormClaimFormItemEdit.FillFieldNames` |
| A picture | Instead of a field, by the name of its file among the practice's claim form files. Of a form that is bought printed none is drawn | `ClaimFormItems.IsUnshippedBackground` |
| Save | Needs a description, whole numbers for the form, a font, and for each item a field or a picture. One stays on the form | `ValidateFields` |
| Print | The form as it stands, moved by its offsets, its pictures with Print Images. The print is noted | `pd2_PrintPage` |

New here: **As printed** shows the form that is stored as the web server draws a claim, with the name of each field in its place ([Papers](../web-server.md#papers)). Its own pictures are on it with Print Images; where one can't be drawn, the page says why and offers the form without them. **With a claim** shows an invented claim in the fields, and prints it, to lay it over a printed form.

**Operations:** `getClaimFormWhole`, `saveClaimForm`, `getPracticeFile`, `logPrinting`.
**Permission:** `Setup`. Without it one looks at the form.

## What is missing

| What | Why |
|---|---|
| The forms that come with the program | They are files of the Windows app, which copies them |
| Fonts other than Arial, Times New Roman and Courier New | The web server prints these. One that a form has already stays |
