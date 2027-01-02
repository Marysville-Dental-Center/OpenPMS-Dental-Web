# Public health screening (`public-health`, `screening-chart`)

**Page** `/public-health`, one group `/public-health?group=12`, a new one `?group=new` · **size** M · **seen in** phase 7, **complete in** phase 7 · [parity.md](../parity.md#manage)

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/public-health`, and for the sheets `web/src/modules/forms/fill/screening.ts`).

A hygienist sees a class in a school, one child after the other, and writes down what each needs. Read from the Windows app at 1.0.4: `FormScreenGroups`, `FormScreenGroupEdit`, `FormScreenEdit`, `Screens`, `ScreenSaves`.

## The groups

The groups of some days, at first today's, with date, description, screener and school. Day before, Today and Next day look at one day. Add begins a group like the last one of today, for today, without its patients.

## One group

| Part | Rule | Read in |
|---|---|---|
| Group | Date and description are needed. The provider fills in the screener's name; a name that is typed is nobody's of the list. County, school, place of service. Something that is no longer in its list still shows | `FormScreenGroupEdit:GetFromWindow` |
| Patients for Screening | Who is expected, each once, and whether they may be screened. Several at once can be given a permission or taken off the list; the screening of somebody taken off stays. A double click edits the patient; what then changed of the sex, the grade or the birth date goes into their screening | `FillScreenPats`, `butAddPat_Click` |
| Start Screens | From the chosen patient on, round to the beginning: each who is Allowed and wasn't screened yet. What was changed in the group is saved first | `StartScreensForPats` |
| Add Anonymous | Screenings without a name, one after the other | `AddAnonymousScreens` |
| Screenings | In their order, with grade, age, race, sex, urgency, the six findings and the comments. A medical practice has no findings on teeth | `ShowScreens` |
| Delete | After a question, with all screenings of the group. Where the server lists `AsksPermission` it needs `SheetDelete`, but for a group of today without a screening | `butDelete_Click` |

Save sends what was changed and the whole list of patients, with the version that was read.

## One screening (`screening-chart`)

A panel beside the group. Order, grade, age, sex, race, urgency, the findings each Yes, No or Unknown, comments.

- **Of a patient** sex, grade and urgency come from the patient. The birth date does too, and the server fills it in and works out the age: nobody sees or types it here.
- **Without a name** the birth date can be typed. An empty age is worked out from it.
- **Save and Next** goes on with the next one, until nobody is left.
- Changing one sends only what was changed. Delete asks.

## One screening with a sheet

Where Preferences say "Screenings use Sheets", a screening is a sheet of the kind Screening, on the page that [fills sheets](form-fill.md). Its address has the numbers of the group, of the person on its list and of the provider. Read in `FormScreenGroupEdit:StartScreensForPats`, `Screens:CreateScreenFromSheet`, `Screens:ProcessScreenChart` and `ScreeningApi`.

- **Which layout:** the one that the group has. Without one a patient gets the built-in one, and somebody without a name the practice's first one of its own, if there is any.
- **Save & Next** saves and opens the sheet of whoever comes next on the list, or another one without a name. When nobody is left the group says so. **Save** goes back to the group.
- **The screening is made from the sheet** each time it is saved, by the server. If that fails the page stays, says so and has **Retry**; the sheet isn't saved twice.
- **What was marked and ticked is entered in the patient's chart**, with the provider of the group:

| On the sheet | In the chart |
|---|---|
| S in the chart for sealants needed | D1351 on that tooth and surface, planned. Nothing where it is planned already |
| S in the chart for sealants placed | The planned D1351 there is completed; without one a completed one is entered |
| A tick at assessment, fluoride or another procedure | That procedure, completed |

- Only what was marked since the sheet was opened is entered, so saving again enters nothing twice.
- **If the chart refuses one**, the others are entered all the same. The page names it with the reason, and goes back to the group instead of on to the next person, so that somebody reads it.
- A screening without a name enters nothing, as there is no chart.
- To Kiosk, Hand to patient and Change Pat aren't there. Print, Create PDF and Email need the sheet to be saved first.
- Deleting the sheet deletes its screening. What was entered in the chart stays there.

Without the preference a screening that has a sheet opens as its values, as in the Windows app.

## Operations

`listScreenGroups`, `getScreenGroupEdit`, `saveScreenGroup`, `deleteScreenGroup`, `createScreen`, `getScreen`, `updateScreen`, `deleteScreen`, `getPatient`, `getReferenceData`. With sheets: `fillSheet`, `saveSheet`, `getSheetWhole`, `deleteSheet`, `saveScreenFromSheet`, `listProcedures`, `createProcedures`, `changeProcedureStatuses`.

## Differs from the windows, on purpose

| What | Why |
|---|---|
| A new group is stored when it is saved | The Windows app stores it as the window opens, and deletes it again when somebody gives up |
| Of the screening before only grade and, without a name, age are taken over | The Windows app takes over all, also the findings, the comments and the birth date of somebody else |
| A screening whose sheet is another patient's is marked | The Windows app deletes it as the window opens. Somebody should look first |
| A sheet for somebody without a name begins with sex and race unknown, and with nothing of the one before | The Windows app takes over what the last one says |
| A mark that was S and becomes PS enters nothing | What is entered is what was found or done now |
| A procedure that can't be entered is named | The Windows app leaves out a code that the practice doesn't have without a word |
| After a patient was edited only what changed in the chart goes into the screening | The Windows app puts sex, grade and birth date of the chart over what somebody had corrected in the screening |
| A group is deleted on its own page only | There one sees what goes with it |

**Tablet:** the parts below each other, the panel at the foot. **Phone:** the same.

## Related

[parity.md](../parity.md#manage)
