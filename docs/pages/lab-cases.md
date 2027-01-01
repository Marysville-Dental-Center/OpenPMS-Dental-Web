# Lab cases (`lab-cases`)

**Address** `/lab-cases`, and `/lab-cases/{LabCaseNum}` for one (`lab-case`) · **size** M and S · **phase** 3 · [parity.md](../parity.md#appointments)

All lab cases by the day of the visit, the one that is open, and the laboratories (`laboratories`, `/lists/laboratories`). Files as [with the book](schedule.md#where-the-rules-were-read).

**Status.** Built in `web/src/modules/lab-cases`: the list with its steps, one case as a page and as a panel, choosing one for an appointment, the laboratories with their turnaround.
Not yet, and marked "In the Windows app": sending to a laboratory and asking there for the status. Not there at all yet:
dictating the instructions, and *From Procedures* at the teeth of a product.

| File | What |
|---|---|
| `cases.ts`, `laboratory.ts` | A case in words, its views; a laboratory and its services |
| `useCase.ts`, `form.ts`, `useActs.tsx` | What is read, typed and sent; what becomes of a save; slip and Delete |
| `LabCases.tsx`, `Paper.tsx` | The list, and the list on paper |
| `CaseBody.tsx`, `LabCasePage.tsx`, `LabCasePanel.tsx` | One case, on its page and beside others; Select Lab Case |
| `Laboratories.tsx` | The laboratories |

## The list

| | Rule | Read in |
|---|---|---|
| Filters | From and to, empty at first; completed ones too; those without an appointment too; clinic | `FormLabCases:42–55`, `FormLabCases:62–68` |
| Columns | Visit, its status, procedures, patient, status of the case, laboratory and its phone, instructions | `FormLabCases:84–99` |
| How far it is | The last of sent, received, quality checked | `listLabCasesShown` |
| Open, go to the visit | Double click; the menu. Not when the visit has no date | `FormLabCases:143–168`, `FormLabCases:184–215` |
| Print | The list as shown; nothing when it is empty | `FormLabCases:245–250` |

## One case

| Part | Rule | Read in |
|---|---|---|
| Laboratory, provider | Both are needed | `FormLabCaseEdit:405–411` |
| Visit, planned visit | Shown, each can be detached. It is attached from [the appointment](appointment.md) or from the treatment plan | `FormLabCaseEdit:273–281` |
| Created, sent, received, checked | With Now, by the server's clock | `FormLabCaseEdit:314–327` |
| Due | Typed, or from the laboratory's turnaround, which counts working days | `FormLabCaseEdit:283–311` |
| Instructions, fee, invoice | Text and an amount; instructions can be dictated | `FormLabCaseEdit:458`, `FormLabCaseEdit.Dictated:1–4` |
| New Slip | The case is saved first; then a slip on the laboratory's own layout, else the program's, as the web server's paper ([web-server.md](../web-server.md#papers)). It is printed only, and not kept with the case: that waits until the page that fills a form makes one for a lab case. **Edit Slip** opens the one that is there, as it was stored | `FormLabCaseEdit:344–379` |
| Delete | Asked | `FormLabCaseEdit:382–396` |
| Patient gone | To look at or delete only | `FormLabCaseEdit:82` |
| Choose one for a visit | The patient's cases that aren't attached yet, or a new one | `FormLabCaseSelect:37–174` |
| Sending to a laboratory directly | Products, account, state of the order; only where it is switched on | [parity.md](../parity.md#operations-that-are-missing) says when |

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
`listLabTurnarounds`, `getLabTurnaroundDueDate`, `getLaboratoryWhole`, `saveLaboratory`, `deleteLaboratory`, `logPrinting`; `fillSheet` through the web server. To keep a slip, later: `saveSheet`.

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
