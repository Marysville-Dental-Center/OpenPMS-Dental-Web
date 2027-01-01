# Audit Trail (`audit`)

**Address** `/audit`, with the filters `?from= to= permission= user= patient= source= editedFrom= editedTo= rows=` · **also a panel** for one record · **size** M ·
**phase** 6 · [parity.md](../parity.md#tools)

Who did what and when, for the practice, for one patient, or for one record. The windows are `FormAudit` and `FrmAuditOneType`.

**Status.** 2027-01-01. Built, but for what stands at the end.

## The whole trail

| What | Rule | Read in |
|---|---|---|
| Who may read it | `AuditTrail`. Without it nothing is asked, and the page names the permission | `FormAudit`, the API |
| From Date, To Date | The last ten days at first. Both are needed | `FormAudit:60`, `FormAudit:134` |
| Permission | All, or one of those under which something is ever entered | `FormAudit:38`, `GroupPermissions.HasAuditTrail` |
| User | All, None (what the server or a patient did), or one, hidden ones too | `FormAudit:75` |
| Patient | All, one that is searched, or **Current**: the selected one. Entries of patients who were merged into that one come too | `FormAudit:112`, the API |
| LogSource | All, None, or one | `FormAudit:45` |
| Previous From Date, To Date | By when the record was changed before. With the first one entries without that day are left out | `FormAudit:144`, the API |
| Limit Rows | The newest so many, 1 to 99,999. At first the preference **Number of Audit Trail entries displayed** | `FormAudit:89`, `FormAudit.designer:94` |
| The columns | Date, Time, Patient, User, Permission, Computer, Log Text; Log Source and Last Edit when one shows them | `AuditTrailGrid` |
| A view | The permission of a module stands there when somebody opened a patient in it: "Chart Module Viewed" | `AuditTrailGrid:36` |
| A user who is no longer there | "Unknown" with the number | `FormAudit:190` |
| A query | 200 letters in the list, all of it in the entry | `AuditTrailGrid:20` |
| What is masked | Birth dates and Social Security numbers, by the API | the API |

- **One entry** opens with a double click or Enter: all its values and its whole text.
- **From an entry** (right click, or **...**): only this patient; the trail of its appointment, prescription or procedure code.
- Nothing is kept: who comes back reads anew. A name stands on the screen only, never in the address, the title of the window or a log.
- More than 1,000 lines come in several answers; the first ones show at once. When later ones don't come, the page says that older ones are missing.
- That somebody opened the Audit Trail is entered by the API, once in 30 minutes. The page enters nothing.

## One record

The panel `audit` shows the lines of one record. Any module opens it: `openPanel("audit", { Kind: "Appointment", PatNum, Key: AptNum })`.

| Kind | With | Permission |
|---|---|---|
| `Appointment` | `PatNum`, `Key` | `ViewAppointmentAuditTrail` |
| `Prescription`, `ChartLetter` | `PatNum`, `Key` | `ChartModule` |
| `Document` | `Key` | `ImagingModule` or `ChartModule` |
| `ProcedureCode` | `Key` | `ProcCodeEdit` |
| `EhrMeasureEvent` | | `EhrMeasureEventEdit` |

Each says since when such changes are entered at all, as the window does. Who may read the whole trail has a link to that of the patient.

**Operations:** `getAuditTrail`, `getRecordAuditTrail`.

## Differs from the windows, on purpose

| What | Why |
|---|---|
| The newest entry stands at the top | The window sorts the oldest first and jumps to the end |
| Permissions in the words of the security window, not by their names in the program | They are the words staff know from Setup |
| Any entry opens, not only a query | A long text has little room in the list |
| The list follows each filter; **Refresh** reads what was entered since | The window does the same, but for dates and rows |
| A patient's number stands behind the name, not before it | As everywhere here |

**Keys:** arrows move, Enter opens an entry, Ctrl+C copies the marked ones.

## What is missing

| What | Why |
|---|---|
| **Print** | Printing of lists comes for all pages together. The button says so |
| The trail of an ortho chart, with its days to choose from (`FormAuditOrtho`) | It belongs to the place `ortho-chart` |
