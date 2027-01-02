# Tasks (`tasks`, `task`)

**Address** `/tasks?show=…&list=…` and `/tasks/{TaskNum}` · **size** L and M · **phase** 2 · [parity.md](../parity.md#family)

![An inbox of tasks, the urgent ones marked](../images/page-tasks.png)

Lists, inboxes and reminders; one task beside them or as a page; the search. The windows are `UserControlTasks`, `FormTaskEdit` with its notes, attachments, history and
readers, `FormTaskListSelect`, `FormTaskListEdit`, `FormTaskOptions`, `FrmTaskFilter`, `FormTaskListBlock` and `FormTaskSearch`.

**Status.** 2027-01-01. Built, with tests, but for what stands under [What is missing](#what-is-missing). Tasks that come up over a page and the number beside Tasks: [Popups](popups.md).

## What it shows

| What | Rule | Code |
|---|---|---|
| The tabs | **For me**, **New**, **Open** (where the practice shows them), the selected patient, **Reminders**. Main, and in practices with the older repeating lists Repeating, By Date, By Week and By Month, stand at the left | `question.ts` |
| The lists at the left | One's own, the inbox first; then all as a tree, the inboxes and the archived ones folded. The number is what is new in a list and below it | `Lists.tsx` |
| For me | Opens one's inbox, or the first list that one follows | `TasksPage.tsx` |
| A row | The short description, or the description with its notes; whom it is about; list, day, writer. What is new is bold with a dot; the line at the left is the priority's color. With "Default tasks to collapsed state" a long one shows its beginning and its last note | `rowsOf.ts` |
| New | For each user by itself, or as a status that all share, as the practice has set it | `edit.ts` |
| Names of records | A text has "claim #456"; the page shows the name that the API gives with it, and saves the number | `names.ts` |
| The filter | The list's own, otherwise the practice's; another one holds until one opens another list | `filter.ts` |
| At once | 500 tasks; **Show more** brings the next | `Shown.tsx` |

## What staff do

| To do | Rule | Code |
|---|---|---|
| Done | One tick, for all users, with **Undo**; not where a repeating reminder has made its next one already. A read-only task only by its writer, whoever has it in the inbox, or with `EditReadOnlyTasks` | `menu.ts`, `does.ts` |
| Read a task | It opens beside the page. Opening isn't reading: **Save**, an answer or **Mark as Read** takes the mark away | `TaskPanel.tsx` |
| Note, Reply, Send to | Reply goes to whoever else wrote last, and needs words. A done task that somebody writes in or sends on is open again | `edit.ts`, `TaskPanel.tsx` |
| Auto Note, Edit Auto Note | In the description and in each note. The words go in where the cursor was; **Edit Auto Note** is there as long as a prompt is open. On the page the composer stands beside it, in a panel in its place, and what was typed stays | `AutoNoteField.tsx` |
| Edit | The page of the task. Only what was changed is saved. Somebody else's change doesn't fill the fields anew: a line says so, and nothing is saved over it | `TaskPage.tsx`, `edit.ts` |
| New task | For the open list, or sent to one or several people. Priority: the one marked as usual, for a reminder the one marked for it | `NewTask.tsx`, `edit.ts` |
| Reminder | Once, or every so many days, weeks with their days, months, years | `reminder.ts` |
| Cut, Copy, Paste | Lists are only cut. The dates of the older tabs follow the place. One open task for an appointment, unless the practice allows several | `paste.ts`, `held.ts` |
| A list | Add, edit, delete when empty, archive, subscribe; each says why it can't be done here | `menu.ts`, `listDoes.ts` |
| Blocks | A list with others in it takes them along | `listsOf.ts`, `OptionsPanel.tsx` |
| Search | While one types; the words that were found are marked. A task's number on the clipboard opens that task | `search.ts`, `SearchPage.tsx` |
| History | Each version compared with the next, the last with the task as it is | `historyOf.ts` |

## Operations

| For | Operation |
|---|---|
| One place with its lists and tasks | `getTaskView`, `getTaskListTree`, `listTaskListCounts`, `refreshDatedTasks` |
| One task | `getTaskEdit`, `createTask`, `updateTask`, `deleteTask`, `copyTask`, `markTaskRead`, `logTaskAction` |
| Notes, attachments | `createTaskNote`, `updateTaskNote`, `deleteTaskNote`, and the same for attachments. Their versions aren't in `getTaskEdit`, so each is read before it is changed |
| Lists | `createTaskList`, `updateTaskList`, `deleteTaskList`, `moveTaskList`, `archiveTaskList`, `unarchiveTaskList`, `createTaskSubscription`, `deleteTaskSubscription` |
| A person's options, blocks | `listUserOdPrefs`, `setUserOdPrefs` |
| Search | `searchTasks` |

**From other pages:** `openPanel("task", { PatNum, AptNum })` is the button Task of an appointment. The new task is about the appointment. Where the practice wants one open task for an
appointment at most (`TasksForApptAllowMultiple` off), the one that is open opens, and of several one chooses (`ApptTasks.cs`). `inside/appointment-tasks.tsx` is the list of an appointment's tasks, done
ones too, the newest first (`FormTasksForAppt`), for a page of another module.

**Keys:** arrows go from row to row, Enter opens, the menu key has what can be done; `Ctrl+S` and `Ctrl+Enter` save and close the panel.

**Used** all day. **Tablet:** the lists fold above the tasks.

## From User

**Change From User** needs the sign-in of whoever the task shall be from, and stands in the task until it is saved. Who is signed in stays so, and saves it (`FormTaskEdit:866`). A new task
is saved first.

## Documents

An attachment is a text, a document of the patient, or both. **Choose a document** opens the patient's images beside the task; a mount can't be taken. **Import** puts a file of this
computer into the category that Setup has for it, at once, whatever becomes of the attachment. **Open** shows the document beside the task, for whoever may open the task
(`FormTaskAttachmentEdit`). On a save the document gets the Description of the attachment: the server does it.

## What is missing

| What | Why |
|---|---|
| The clinic that one works in, as the filter at first | The web app has no such choice for all pages. The filter offers the clinics, and a person who is limited to some gets only theirs, as the API has it |
| Quick paste and colored words in a description | With the notes of the Chart |
| Run on Report Server, Refresh | Not needed: the search runs while one types, and changes come by themselves |
