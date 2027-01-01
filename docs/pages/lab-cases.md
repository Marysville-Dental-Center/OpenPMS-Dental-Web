# Lab cases (`lab-cases`)

**Address** `/lab-cases`, and `/lab-cases/{LabCaseNum}` for one (`lab-case`) · **size** M and S · **phase** 3 · [parity.md](../parity.md#appointments)

All lab cases by the day of the visit, the one that is open, and the laboratories (`laboratories`, `/lists/laboratories`). Files as [with the book](schedule.md#where-the-rules-were-read).

**Status.** Built in `web/src/modules/lab-cases`: the list with its steps, one case as a page and as a panel, choosing one for an appointment, the laboratories with their turnaround.
Not yet, and marked "In the Windows app": sending to a laboratory and asking there for the status.

| File | What |
|---|---|
| `cases.ts`, `laboratory.ts` | A case in words, its views; a laboratory and its services |
| `useCase.ts`, `form.ts`, `useActs.tsx` | What is read, typed and sent; what becomes of a save; slip and Delete |
| `LabCases.tsx` | The list |
| `CaseBody.tsx`, `LabCasePage.tsx`, `LabCasePanel.tsx` | One case, on its page and beside others; Select Lab Case |
| `visitTeeth.ts` | The teeth of the visit's procedures, for a product |
| `DictatedOrder.tsx`, `dictated.ts` | What was dictated, read before any of it is in the fields |
| `Laboratories.tsx` | The laboratories |

## The list

| | Rule | Read in |
|---|---|---|
| Filters | From and to, empty at first; completed ones too; those without an appointment too; clinic | `FormLabCases:42–55`, `FormLabCases:62–68` |
| Columns | Visit, its status, procedures, patient, status of the case, laboratory and its phone, instructions | `FormLabCases:84–99` |
| How far it is | The last of sent, received, quality checked | `listLabCasesShown` |
| Open, go to the visit | Double click; the menu. Not when the visit has no date | `FormLabCases:143–168`, `FormLabCases:184–215` |
| Print | The list as it stands, with its columns and its days; nothing when it is empty | `FormLabCases:245–250` |

## One case

| Part | Rule | Read in |
|---|---|---|
| Laboratory, provider | Both are needed | `FormLabCaseEdit:405–411` |
| Visit, planned visit | Shown, each can be detached. It is attached from [the appointment](appointment.md) or from the treatment plan | `FormLabCaseEdit:273–281` |
| Created, sent, received, checked | With Now, by the server's clock | `FormLabCaseEdit:314–327` |
| Due | Typed, or from the laboratory's turnaround, which counts working days | `FormLabCaseEdit:283–311` |
| Instructions, fee, invoice | Text and an amount; instructions can be dictated | `FormLabCaseEdit:458`, `FormLabCaseEdit.Dictated:1–4` |
| New Slip | The case is saved first; then a slip on the laboratory's own layout, else the program's, opens filled on the page [Fill a form](form-fill.md), which prints it and keeps it with the case. **Edit Slip** opens the one that is there, as it was stored | `FormLabCaseEdit:344–379` |
| Teeth of a product | A new one begins with those of the procedures of its visit; **From Procedures** puts them there again | `LabCaseProducts:91–166` |
| Delete | Asked | `FormLabCaseEdit:382–396` |
| Patient gone | To look at or delete only | `FormLabCaseEdit:82` |
| Choose one for a visit | The patient's cases that aren't attached yet, or a new one | `FormLabCaseSelect:37–174` |
| Sending to a laboratory directly | Products, account, state of the order; only where it is switched on | [parity.md](../parity.md#operations-that-are-missing) says when |

## A dictated order

**Dictate** beside Auto Note, with a server that takes recordings. The draft is read in a panel of its own, and nothing of it is in the lab case before it is ticked; nothing is ticked beforehand.

- **Instructions**: restoration, teeth, material, shade and what else was said, each on a line of its own. They can be corrected, and come below what stands there. The heard words stand beside them, and
  what wasn't found in them is marked.
- **When it is due** is shown as a day with its weekday. A day that could be one of two ("next Friday") or that has passed isn't guessed: one enters it. Where the case is due on another day already, that is said.
- **Save** of the lab case stores both with everything else. Only then the dictation is done; until then it waits in Dictations.

The Windows app puts a second due date into the instructions, and takes the laboratory when there is only one; here one chooses.

## The laboratories

| Part | Rule | Read in |
|---|---|---|
| The list | Description, phone, hidden, notes; hidden ones too | `FormLaboratories:29–55` |
| One | Its texts, the lab slip (Default, or one of the practice's layouts), hidden. "Description cannot be blank." | `FormLaboratoryEdit:132–160` |
| Turnaround | For each service the published and the actual days. "Actual Days cannot be zero.", "Please enter a description." | `FormLabTurnaroundEdit:31–50` |
| Who | `Setup` to change. One that a case uses can't be deleted, only hidden | API |

## Opening it from another page

`openPanel("lab-case", …)`, or the address `/lab-cases/{LabCaseNum}`:

| With | Shows |
|---|---|
| `{ LabCaseNum }` | That case |
| `{ PatNum }`, also with `ProcNums` | A new one for the patient, with the patient's provider and the time. Nothing is stored before Save |
| `{ PatNum, AptNum }` | **Select Lab Case**: those attached already, and those of the patient that belong to no visit, of which several can be attached; or **New**. Without any it is a new one at once. For a planned appointment it is attached as the planned one |

## Operations

`listLabCasesShown`, `listLabCases` (when each is due; those of a patient), `getLabCaseEdit`, `saveLabCase`, `deleteLabCase`, `attachLabCases`, `getAppointment`, `listLaboratories`,
`listLabTurnarounds`, `getLabTurnaroundDueDate`, `getLaboratoryWhole`, `saveLaboratory`, `deleteLaboratory`, `logPrinting`. The slip is filled and kept by [Fill a form](form-fill.md).

Every save takes the version that was read. What somebody else has changed meanwhile is taken over, what one typed stays, and a person saves again. Every product and every service
goes along by its number, as one that is left out is deleted.

## The page

```
┌ Lab Cases   [Open | All | Without a visit 1]                                             Print  … ┐
├ From ▾  To ▾  Lab ▾                                                                                │
│ Visit             │ Patient      │ Procedures │ Due    │ Status                  │ Next step │ Lab │
│ Jan 3, 10:00      │ Gina Specimen│ 30 crown   │ Jan 1  │ ● Sent 12/16 (Not here) │ [Received]│     │
```

- **The next step is a button in the row:** Sent, Received, Checked, in one click, with Undo. It is saved with what is stored at that moment; what somebody else has marked already
  isn't written over.
- **New: a mark "Not here"** when the visit is within three days, or was already, and its case isn't back. The book says "3 NOT RECEIVED"; here stands which.
- **A case without a visit** isn't hidden behind a tick but counted in the filter.
- **Status of the appointment, phone and instructions** are columns that one can add at the head of the list. The paper has them all.
- **One case:** four steps with Now. A time that is set is changed in the line below. Under them when it is due, by hand or by the laboratory's turnaround, and how that stands to the
  visit: "One day before the visit. It came in time."
- **Products and Sent online** show only where the practice has the program link of a laboratory that takes orders online.

**Used** daily by one person, and by all through the mark on an appointment. Invoice and turnaround weekly.

**Tablet:** visit, patient, status and the next step come first; that is what is ticked beside the delivery box. **Phone:** the same.

**When a case is due** the list says itself with the server after 1.0.0. With an older one the page asks `listLabCases` for it ([parity.md](../parity.md#operations-that-are-missing), L1).

## Related

[schedule.md](schedule.md) · [appointment.md](appointment.md)
