# Recall of a patient

Id `patient-recall`, a panel beside the page one is at, size M; it has no address of its own. Parts and words as in [ui.md](../ui.md); the card it is opened from is in
[Family](family.md), the list of everybody who is due in [recall](recall.md).

Read from the Windows app: `FormRecallsPat` and `FormRecallEdit`. The rules are functions in `web/src/modules/family/recall/recall.ts`, with their tests beside them.

## What it shows

The patient's recalls as a list, and below it the one that is chosen, ready to be changed. Choosing another one, by mouse or arrow keys, opens that; what isn't saved is asked about first.

| Column | Content |
| --- | --- |
| Type, Previous Date, Due Date, Sched Date | Due Date is bold and red once it is past |
| Interval | "6m", "1y1d" |
| Status | The practice's definition |
| Note | "Disabled", "Disabled until" a date or a balance, then the note |
| Time Override | Shows when one asks for the column |

When the panel opens, the patient's recalls are brought up to date (`synchRecalls`), as the window does, and read again only if that changed a date. The same follows each save.

## What one can do

- **Change one.** Only what was changed is sent. The type of a recall that is there can't be changed here, and its previous, calculated and scheduled dates belong to the API.
- **Add.** The type comes first and brings its interval. A type that no procedure sets off is dated by hand, beginning today.
- **Always Disabled** empties the due date; switched off again, the calculated one is back.
- **Set Perio, Set Prophy** change the one into the other; a patient with neither gets a Perio recall. Both types must be set up, each with a trigger.
- **Delete** asks. For a recall with a previous date the question says that Disabled is usually the better way.

The interval takes 0 to 127 years and 0 to 255 months, weeks and days. The time pattern takes only `/` and `X`.

If a colleague has changed the same recall meanwhile, the save is refused. The form then has what is stored now, with what was typed on top, and says so.

When no answer comes to a new recall, only the same save can go again, and the recall is there once. The Windows app also asks when the same recall was sent without an answer from another window. Here that holds for the page one is on; another tab knows nothing of it.

## From another page

`openPanel("patient-recall", { PatNum, RecallNum })`; with `RecallNum` that one is open at first.

## Operations

`getFamilyModule` for the list, `getRecall` for the one that is open and its version, `createRecall`, `updateRecall`, `deleteRecall`, `switchRecallType`, `synchRecalls`.

## Where it does something else

| Windows app | Here |
| --- | --- |
| Two windows, one over the other | One panel |
| More than one Prophy or Perio recall is asked about when the window closes | A sentence above the list for as long as it is so |
