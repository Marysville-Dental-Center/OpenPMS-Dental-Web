# Public health screening (`public-health`, `screening-chart`)

**Page** `/public-health`, one group `/public-health?group=12`, a new one `?group=new` · **size** M · **seen in** phase 7, **complete in** phase 7 · [parity.md](../parity.md#manage)

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/public-health`), but for what stands [at the end](#what-is-missing).

A hygienist sees a class in a school, one child after the other, and writes down what each needs. Read from the Windows app at 1.0.4: `FormScreenGroups`, `FormScreenGroupEdit`, `FormScreenEdit`, `Screens`, `ScreenSaves`.

## The groups

The groups of some days, at first today's, with date, description, screener and school. Day before, Today and Next day look at one day. Add begins a group like the last one of today, for today, without its patients.

## One group

| Part | Rule | Read in |
|---|---|---|
| Group | Date and description are needed. The provider fills in the screener's name; a name that is typed is nobody's of the list. County, school, place of service. Something that is no longer in its list still shows | `FormScreenGroupEdit:GetFromWindow` |
| Patients for Screening | Who is expected, each once, and whether they may be screened. Several at once can be given a permission or taken off the list; the screening of somebody taken off stays | `FillScreenPats`, `butAddPat_Click` |
| Start Screens | From the chosen patient on, round to the beginning: each who is Allowed and wasn't screened yet. What was changed in the group is saved first | `StartScreensForPats` |
| Add Anonymous | Screenings without a name, one after the other | `AddAnonymousScreens` |
| Screenings | In their order, with grade, age, race, sex, urgency, the six findings and the comments. A medical practice has no findings on teeth | `ShowScreens` |
| Delete | After a question, with all screenings of the group | `butDelete_Click` |

Save sends what was changed and the whole list of patients, with the version that was read.

## One screening (`screening-chart`)

A panel beside the group. Order, grade, age, sex, race, urgency, the findings each Yes, No or Unknown, comments.

- **Of a patient** sex, grade and urgency come from the patient. The birth date does too, and the server fills it in and works out the age: nobody sees or types it here.
- **Without a name** the birth date can be typed. An empty age is worked out from it.
- **Save and Next** goes on with the next one, until nobody is left.
- Changing one sends only what was changed. Delete asks.

## Operations

`listScreenGroups`, `getScreenGroupEdit`, `saveScreenGroup`, `deleteScreenGroup`, `createScreen`, `getScreen`, `updateScreen`, `deleteScreen`, `getPatient`, `getReferenceData`.

## Differs from the windows, on purpose

| What | Why |
|---|---|
| A new group is stored when it is saved | The Windows app stores it as the window opens, and deletes it again when somebody gives up |
| Of the screening before only grade and, without a name, age are taken over | The Windows app takes over all, also the findings, the comments and the birth date of somebody else |
| A screening whose sheet is another patient's is marked | The Windows app deletes it as the window opens. Somebody should look first |
| A group is deleted on its own page only | There one sees what goes with it |

## What is missing

| What | Why |
|---|---|
| Screenings with sheets (Preferences, Screenings use Sheets) | The sheet of a screening has two charts for sealants, which the page that fills sheets can't draw yet. Then `saveScreenFromSheet` makes the screening and `createProcedures` enters what was ticked. Until then the buttons say so |
| Taking sex, grade and birth date into the screening again after the patient was edited | The Windows app does it when the patient is edited from this window. Here one corrects the screening |

**Tablet:** the parts below each other, the panel at the foot. **Phone:** the same.

## Related

[parity.md](../parity.md#manage)
