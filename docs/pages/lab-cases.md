# Lab cases (`lab-cases`)

**Address** `/lab-cases`, and `/lab-cases/{LabCaseNum}` for one (`lab-case`) · **size** M and S · **phase** 3 · [parity.md](../parity.md#appointments)

All lab cases by the day of the visit, and the one that is open. Files as [with the book](schedule.md#where-the-rules-were-read).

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
| Lab slip | The laboratory's own form, else the program's; made once, then opened | `FormLabCaseEdit:344–379` |
| Delete | Asked | `FormLabCaseEdit:382–396` |
| Patient gone | To look at or delete only | `FormLabCaseEdit:82` |
| Choose one for a visit | The patient's cases that aren't attached yet, or a new one | `FormLabCaseSelect:37–174` |
| Sending to a laboratory directly | Products, account, state of the order; only where it is switched on | [parity.md](../parity.md#operations-that-are-missing) says when |

## Operations

`listLabCasesShown`, `getLabCaseEdit`, `saveLabCase`, `deleteLabCase`, `attachLabCases`, `listLaboratories`, `listLabTurnarounds`, `getLabTurnaroundDueDate`; the slip with `fillSheet` and `saveSheet`.

## The page

```
┌ Lab cases   [Open 9 | All | Without a visit 1]   Visits Jan 11 – Jan 22 ▾   Laboratory ▾            Print ┐
├ Visit │ Patient │ What │ Laboratory │ Due │ ● sent ○ received ○ checked                │ Panel: one case  │
│ ! Tue Jan 12, 9:00 │ Anna Sample │ Crown, tooth 3 │ Example Lab │ Jan 11 │ ● ○ ○      │                  │
```

- The steps are buttons in the row: **Received** and **Checked** in one click, with Undo.
- **New: a mark when a visit is near and its case isn't here.** The book says "3 NOT RECEIVED"; here stands which.
- Due is a column. A case without a visit isn't hidden behind a tick but counted in the filter.

**Used** daily by one person, and by all through the mark on an appointment. Invoice and turnaround weekly.

**Tablet:** visit, patient, steps; that is what is ticked beside the delivery box. **Phone:** the same.

**Missing:** nothing.

## Related

[schedule.md](schedule.md) · [appointment.md](appointment.md)
