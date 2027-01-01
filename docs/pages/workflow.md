# Workflow (`workflow`)

**Address** `/workflow`, `/workflow?tab=jobs`, `/workflow?run=…`, `/workflow?tab=history&patient=…` · **size** L · **phase** 6 · [parity.md](../parity.md)

What the practice's jobs did and will do: reminders, recalls, insurance checks, follow-ups. The Workflow window of the Windows app (`FrmWorkflow`, `FrmWorkflowForm`, `FrmWorkflowGrid`, and the rules in
`WorkflowView`, `WorkflowForm`, `WorkflowSchemas` and `PracticeJobs`), read at [OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/workflow`).

## What the window does

| | Rule |
|---|---|
| Runs | Newest first, by 100: the job, who or what started it, its state, when it was queued, started and ended, and its items counted by outcome. Older and Newer go on |
| Items | Of the chosen run, line by line: when, the patient, the visit or claim it is about, the step, the channel, to whom, the outcome and why. An item that still waits shows when it is due. Show more up to 1,000. A double click opens the claim, or else the patient |
| Cancel run | On a run that is queued or running. Asks first: it finishes the item it is on and stops |
| History | The same lines for one patient, over all jobs, with the job in the place of the patient. Begins with the patient who is selected |
| Jobs | Name, kind, on or off, state, last run, next run. The schedule is shown where one points at the next run |
| On | Turns a job on or off in its line. A kind that waits for something on the server or that needs a connection can't be turned on, and says so |
| Other kinds | A job whose kind the server doesn't name isn't shown. Below the list stands how many there are |
| Edit | A click on the line. The form comes from the description that the server gives of each kind's settings, so a new kind needs no new page. What the page can't draw, or doesn't know, is shown and kept |
| | Only what was changed is sent. The settings and the trigger go whole |
| Starts acting | The job never acts on anything dated before this moment. Moving it earlier asks first |
| Trigger | By a schedule in the practice's time, on events, or only by hand. Only the fields that fit what was chosen are shown, and only those are sent |
| | The insurance check, Recall Sync, the claim snapshots and the HIE export run at times that the practice sets elsewhere. Then it says what these are and where, and no trigger is sent |
| Acting user | Only with Security Admin. A job that has one shows its settings to others, but they can't be changed |
| Preview | What a run would do now, line by line with the text of each message, also with settings that aren't saved yet. Nothing is sent. Only for the kinds of jobs that the Windows app lists (`previews.ts`); for another the button says why |
| Run now... | Takes a reason, which is shown with the run, and asks first. It runs as the job was saved last |
| Add | First the kind. Where a kind allows one job and there is one, it can't be chosen. A new job is saved off |
| Delete... | Asks first. What the job did stays in the history |
| Templates | The texts: name, job or shared, step, channel, language, when it changed. The channel of one that exists can't be changed. Preview fills in sample values and names the variables that are empty or unknown |
| Settings | Sending, the quiet hours and the server's own settings of Workflow, each with its own Save |
| Send messages | Turning it off stops every outgoing message of the jobs. It wants a reason and asks first |
| Quiet hours | Hours by day, the channels they cover, and whole days. With clinics, each can have its own or the practice's |

Permissions: Workflow Setup; for the history Family Module too. The settings can be read by everybody who is signed in, and changed with Workflow Setup; the server's own settings each with the permission that
it names.

## Operations

`listWorkflowRuns`, `listWorkflowRunItems`, `cancelWorkflowRun`, `listWorkflowHistory`, `getRecordNames`, `listWorkflowJobTypes`, `listWorkflowJobs`, `getWorkflowJob`, `createWorkflowJob`,
`updateWorkflowJob`, `deleteWorkflowJob`, `previewWorkflowJob`, `runWorkflowJob`, `listWorkflowTemplates`, `getWorkflowTemplate`, `createWorkflowTemplate`, `updateWorkflowTemplate`,
`deleteWorkflowTemplate`, `previewWorkflowTemplate`, `getWorkflowSending`, `updateWorkflowSending`, `getWorkflowCalendar`, `updateWorkflowCalendar`, `getSettingsCatalog`, `getSettingValues`,
`updateSettingValues`, `getTaskListTree`, `getCapabilities`.

## The page

As [design.md](../design.md) has it: five tabs, and beside the list a panel for one job or template. The preview and Run now take the form's place in the same panel, and what was typed stays.

- The jobs and the runs follow the server by themselves. Refresh reads all of it again.
- Every time on it is the practice's.
- The patients are asked for by name in one question for all lines, and no name stands in the address.
- Before a switch in a line or a deletion the job is read once more for its version, as the lists have none.

**Not here.** A list of records or of procedure codes among the server's settings, which the Windows app edits in windows of their own. The alerts that jobs raise belong to the page Alerts (`/alerts`).
