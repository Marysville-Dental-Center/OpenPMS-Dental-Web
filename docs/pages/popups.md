# Popups (`popups`)

**Address** none: a card over the page, and a panel from **…** in the patient's header · **size** S · **phase** 1 · [parity.md](../parity.md#the-places)

What a practice has written down for whoever opens a patient, and tasks that come up. The windows are `FormPopupDisplay`, `FormPopupsForFam`, `FrmPopupEdit`, `FrmPopupAudit`, and
for tasks `FormOpenDentalTasks`.

Read from the Windows app at 87620d5e0 (release 1.0.4).

## What it shows

| What | Rule | Code |
|---|---|---|
| The card at the upper right | When a patient is selected: the patient's own popups, those for the family by anybody in it, and those for the super family, unless they are disabled or deleted. One after the other, by number. It stands until somebody answers it, also on another page. One that is written meanwhile comes up the next time | `over/patient-popups.tsx`, `rules.ts` |
| Under the text | Who wrote it and when, and when it was changed last, with the times | `rules.ts` |
| The panel | All popups of the family and the super family, in the order of the API or sorted by a column of the window, both ways, with the level, until when they come up, and at what time each came up last in this window. **Show Deleted**. An open one says who wrote it and when, and when its text was changed last | `PopupsPanel.tsx`, `seen.ts` |
| The card at the lower left | A task that somebody has just filed for the person or answered, and a reminder at its time. Not one's own words, and nothing of a list that is blocked; that one may be heard all the same. Three at once, the others as a number | `over/task-popups.tsx`, `mine.ts` in `tasks` |
| The number beside Tasks | New tasks of the lists that one follows, without reminders and archived lists | `mine.ts` in `tasks` |

## What staff do

| To do | Rule |
|---|---|
| OK | It doesn't come again for 10 minutes in this window |
| Disable for | 10 minutes, an hour, or up to a day, in this window. Nothing of it is stored: who loads the page again sees it again. For good: on all computers, for who wrote it or with `PopupEdit`; that is asked first, and has **Undo** |
| New popup, Edit | Text, for whom, until when. A page may open the panel with a new one begun (`Text`), as after an ended plan was dropped; it is stored only with Save. What is typed goes only after a question: when the panel closes, and when another popup is opened in its place. A new one ends after the time that the practice has set (`PopupsDisableTimeSpan`). Another text keeps the old one in the audit trail |
| Audit Trail | Every text that the popup had, each with who wrote it, the time of the change, the level and the end. The newest stands first; the window has the oldest first |
| Delete | Asked first, as it warns of something. It can be read with **Show Deleted** |
| A task: Open, Done, Later | Done has **Undo**. Later only takes the card away |

**Popups of automations** (`PopUp`, `PopUpThenDisable10Min`) show where the automation runs, from `app/automations`. What one of the second kind has said to somebody of the family stands in the panel for the ten minutes in which it isn't said again, as `Auto:` with what started it, after the popups that come up and before the disabled ones. Nothing of it is stored: it is what this window has said. The panel goes along while it is open; the window shows the state at opening. It is changed in Setup, so nothing can be changed here.

## Operations

`listFamilyPopups`, `listPopups` for the audit trail, `createPopup`, `updatePopup`; `getPatient` for whether there is a super family; `searchPatients` for who of those that an automation spoke to is in the family. For tasks `getMyTasks`, `logTaskAction`, `updateTask`, and the
event `task.popup`.

## What is missing

| What | Why |
|---|---|
| Disabling for some minutes on all computers | A popup has one time in the database, from which on it is disabled for good. With the server after 1.0.0, if it is wanted |
| Typing into the text of the card itself | **Edit** in the card opens that popup in the panel, where its text, for whom it is and until when are changed together |
| Quick pastes in the text | They are only kept in Setup so far |
| The sound before anybody has clicked in the page | The browser doesn't allow it |
