# Setup of appointments (`setup-appointments`)

**Address** `/setup/appointments/{Page}` · the place has size L and **phase** 6 · [parity.md](../parity.md#setup)

**Status.** 2027-01-01. Built. How a list of settings works: [Setup](setup.md). Files as [with the book](schedule.md#where-the-rules-were-read). Online Scheduling is a place of its own, and the
schedules stand in [Appointments](provider-hours.md).

A view says which operatories and providers stand in the book, and what an appointment shows. Each clinic has its own; the first twelve have `F1` to `F12`.

## Operatories

| | Rule | Read in |
|---|---|---|
| The list | In the order of the book, with clinic, provider, hygienist, Is Hygiene and hidden ones; by clinic. The order is saved with the whole list; a new one stands last. With one clinic chosen, an operatory that also stands in an appointment view without a clinic isn't moved: that is done with all clinics shown | `FormOperatories:42`, `FormOperatories:456` |
| One | The name can't be blank; at most 5 letters of abbreviation. Providers: those of the clinic and those of none | `FormOperatoryEdit:93`, `FormOperatoryEdit:232` |
| Is Hidden | Not while it has future appointments; the server knows. Those in clinics that one can't open are counted. Operatories are never deleted | `FormOperatoryEdit:237` |
| Update provs on future appts | The appointments from today on take the providers of the schedule. Needs `AppointmentEdit`. It says how many were changed and how many stayed | `FormOperatoryEdit:118` |
| Combine | Two or more, and the one that stays. Two of the same name are told apart by the abbreviation. The server counts the appointments and asks. Nothing is combined when any would overlap | `FormOperatories:190` |
| Appointment Conflicts | After that refusal the page lists those that would overlap, the first 200 of them: to print, to open, and to send to the pinboard, one or several. What is on the pinboard leaves the list | `FormApptConflicts:40`, `FormApptConflicts:111` |

**Operations:** `getAllOperatorys`, `getOperatory`, `createOperatory`, `updateOperatory`, `replaceOperatorys`, `mergeOperatories`, `updateOperatoryAppointmentProviders`, `listRecordUses`, `listAppointments`, `getRecordNames`, `logPrinting`.
Right: `Setup`; to read the appointments that overlap also `AppointmentsModule`.

## Types, rules, fields

| | Rule | Read in |
|---|---|---|
| Appointment Types | The list is saved as a whole with its two switches, as the window does when it closes. Time in the steps of the book; without one the procedures say it. With the first required procedure all are needed, until one says that one is enough. A new color: whether future appointments take it is asked. Blockout types on which nobody may schedule aren't offered | `FormApptTypes:391`, `FormApptTypeEdit:80`, `FormApptTypeEdit:418` |
| Delete a type | Refused while it is in use; hide it instead | `FormApptTypeEdit:118` |
| Appointment Rules | Description and two codes that exist; changed in the row. Enabled counts at once | `FrmApptRuleEdit` |
| Appointment Field Defs | A name that no other field has, large and small letters being the same; text or a list with a value on each line. Delete is refused while an appointment has something in it. One that Field Display hides says so | `FrmApptFieldDefEdit` |

**Operations:** `getAllAppointmentTypes`, `replaceAppointmentTypes`; `getAppointmentRule` and its three saves; `getApptFieldDef` and its three saves, `reorderApptFieldDefs`. Right: `Setup`.

**Missing:** which fields show in Edit Appointment (**Setup** in the window's menu). It comes with that page.

## Recall Types

| | Rule | Read in |
|---|---|---|
| Special Type | Prophy, ChildProphy and Perio stand in the preferences, each for one type. It can't change while patients have the type, nor be taken from a type that patients have | `FormRecallTypeEdit:95`, `FormRecallTypeEdit:560` |
| ChildProphy | No triggers and no interval of its own: those of Prophy count. The age from which a patient is an adult | `FormRecallTypeEdit:140` |
| Default Interval | After a change: whether the recalls that still have the old one get the new one. Those set by hand stay | `FormRecallTypeEdit:640` |
| Delete all recalls of a type | Needs `SecurityAdmin`, and no triggers. The type itself stays | `FormRecallTypeEdit:440` |
| Recall Sync | For all patients, on the server: it goes on when one leaves the page, and whoever comes sees it running. After a change the page offers it. It asks first; how many recalls change is known only afterwards | `FormRecallTypes:140`, `FormRecallTypes:255` |
| Switch between Prophy and Perio by itself | A setting of the server; it refuses it until both have a trigger | `FormRecallTypes:115` |

**Operations:** `getRecallType`, `createRecallType`, `updateRecallType`, `setRecallTypeTriggers`, `applyRecallTypeInterval`, `deleteRecallTypeRecalls`, `listRecordUses`, `savePreferences`, `listDefLinks`,
`setDefLinks`, `synchAllRecalls`, `getRecallSynchProgress`, `getSettingValues`, `updateSettingValues`. Right: `Setup`.

## Recall, Confirmations, Reactivation

Pages of settings, made and saved like those of [Preferences](setup.md#preferences), and found with the same search.

| | Rule | Read in |
|---|---|---|
| Messages | A subject has at most 200 letters. None may have one of the short addresses of the electronic services | `FrmRecallMessageEdit`, `FormRecallSetup:390` |
| In other languages | For recall: one of the languages of patients, each text saved when one leaves it. Nothing there: blank, and the practice's own text counts | `FormRecallSetup:300` |
| Numbers | Blank is stored as -1, which means no limit or no filter. 1, 3 or 4 postcards on a sheet | `FormRecallSetup:420`, `FormReactivationSetup:140` |
| Types to show | Not Child Prophy, which goes with Prophy | `FormRecallSetup:120` |
| Status | Each must be set. Those for confirmations may be hidden ones | `FormRecallSetup:380`, `FormConfirmationsSetup:40` |

**Operations:** `savePreferences`, `setLanguagePat`. Right: `Setup`.

## The views: the list

| | Rule | Read in |
|---|---|---|
| Views | By clinic, in the order staff see them; up and down | `FormApptViews:55–73`, `FormApptViews:174–215` |
| Add, Copy, open | A copy has all settings and stands after the first one; nothing is stored before Save | `FormApptViews:79–148` |
| Time increment | 5, 10 or 15 minutes, for the whole practice | `FormApptViews:44–52`, `FormApptViews:242` |

## One view

| Part | Rule | Read in |
|---|---|---|
| Description, clinic | The description can't be empty | `FormApptViewEdit:664` |
| Operatories, provider bars | At least one of each. A clinic's view offers that clinic's operatories. Those hidden since stay in the view until they are taken out | `FormApptViewEdit:263–276`, `FormApptViewEdit:91`, `FormApptViewEdit:656–662` |
| Only operatories of scheduled providers | And then: only if they work before, or after, a time | `FormApptViewEdit:316–332`, `FormApptViewEdit:683–702` |
| Week | Only days on which somebody works or there are appointments | `FormApptViewEdit:77` |
| Rows for each time step | 1 to 3 | `FormApptViewEdit:617–624` |
| Least width of an operatory | 0 to 2,000 pixels; the book scrolls sideways when they don't fit | `FormApptViewEdit:668–677` |
| Where the book begins | A time, 8:00 if none is given, or by the day's schedule | `FormApptViewEdit:70–71`, `FormApptViewEdit:703–713` |
| Card on resting, mirrored appointments | On or off for this view | `FormApptViewEdit:72–78` |
| Waiting room | How names are written there | `FormApptViewEdit:98` |
| **What an appointment shows** | Three areas: the main one, upper right, lower right. Into each come facts of the program, the practice's appointment fields and patient fields. Every row has its text color, and some a background; both corners say whether they grow sideways or downward. At least one row in the main area | `FormApptViewEdit:110–262`, `FormApptViewEdit:336–560`, `FormApptViewEdit:679` |

The facts are listed [with the book](schedule.md#on-an-appointment).

## Operations

`listApptViews`, `getApptViewWhole`, `saveApptView` with `If-Match`, `copyApptView` with `View` at its Save, `reorderApptViews`, `deleteApptView`; `savePreferences` for the
increment. Right: `Setup`.

## The page

```
┌ Views   Clinic ▾     F1 Front desk   F2 Hygiene   F3 Dr. Example   + Add                                ┐
├ Name …   Operatories ☑☑☐☑   Providers ☑☑☐        │  ┌───────────────┐                                  │
│ An appointment shows                              │  │ Anna Sample  !│  How it looks, with invented     │
│   Main ▾ [name] [procedures] [note] [+]           │  │ Cleaning, exam│  appointments                    │
│   Upper right ▾ [!] [V]   Lower right ▾ [lab]     │  └───────────────┘                                  │
│ More ▸  width, first hour, week, card, waiting room                                              [Save] │
```

- **New: the picture at the right** changes while one chooses. In the Windows app one sees the result only in the book.
- Rows are dragged within an area, or moved with `Alt` and the arrow keys; "..." takes one to another area. The color stands beside each.
- Views are shared by both apps, so what is changed here shows there, and no fact may be missing in either.

**Used** when the practice begins, and a few times a year. **Tablet, phone:** it works, without dragging; not made for it.

**Proc Colors** of the window is a page of its own beside this one (`FormProcApptColors`, `FormProcApptColorEdit`): ranges of codes, each with the color of its words in the book and whether the day it was last done stands there. The range may not be blank. Permission `Setup`; operations `getProcApptColor`, `createProcApptColor`, `updateProcApptColor`, `deleteProcApptColor`.

**Missing:** a way here from the book.

## Related

[schedule.md](schedule.md) · [design.md](../design.md)
