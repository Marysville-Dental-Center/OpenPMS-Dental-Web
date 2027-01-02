# CRM (`crm`)

**Address** `/crm`, `/crm?tab=Lead`, `/crm?contact=…` · **size** L · **phase** 5 · [parity.md](../parity.md)

![The CRM's inbox: who called or wrote, why, and how long they have waited](../images/page-crm.png)

Who called, wrote or left a message and still waits for an answer; everybody who ever did, by status; calls, voicemail, and whether they still come in. The CRM module of the Windows app (`CtrlCrm`,
`FrmCrmAddContact`, `FrmCrmContact`, `CtrlCrmTextBox`, `FrmCrmPatientMatch`, `FrmCrmContactPick`, `FrmCrmNoteVersions`, and the rules in `CommFormat`, `CrmFlow` and `CrmTexts`), read at [OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/crm`): the inbox, calls going on now, what was closed of late, the lists of contacts, calls, voicemail, sync, adding a number, the count
in the header, and the page of one contact. Calling comes with the phone.

## What the window does

| | Rule |
|---|---|
| Needs attention | One row for each contact with something open: why, the latest they said, how long they wait. By the newest, or by who waits longest; for one reason; for one user, or those assigned to nobody |
| Waiting | The time counts by the server's clock. From the practice's first limit it is amber, from the second red |
| On a call now | Who is calling and since when, with the way to their contact, or to make one. When the phone's list is old, it says so instead |
| Mark handled | Wants a note. Closes the items that stood there when the list was read, and never one that came since: then the note stays, the list is read again, and Done counts for what stands there now |
| Add note | In place of Mark handled, when all that is missing is the note of a call that somebody answered |
| Status | New, Lead, Patient, Not going ahead, Spam, Business. A caller who hid the number can't become a lead or a patient |
| Not a fit | Wants a reason, and takes a note |
| After each of them | The next row is chosen |
| Recently closed | Of the last 1, 4, 7 or 30 days: what it was, how it closed, who did it, with the note. A call or text by staff closes an item by itself. Reopen brings it back |
| Contacts | By status or all; by name or number (three digits at least), user, reached, booked, how they heard of us, follow-up due; in six orders. A whole number that nobody has can be added from there |
| Add a number | The number, and a name if there is one. A number that is known opens its contact |
| Calls, Voicemail | Of some days, newest first, by 100. A double click opens the contact |
| Sync | One line for each source: its state, the last good read, what went wrong |

## One contact

`/crm?contact={ContactNum}`; with `&for=text`, as from a text in the inbox, the keyboard begins in the text.

| | Rule |
|---|---|
| Head | Name or number, other numbers, why they are in the inbox; status, reached, booked, and whether they replied STOP |
| Status | Saves at once. Not going ahead asks why first. Below it stands whose chart it is and how it was found, with what can be put right: already a patient, a new patient, or a lead after all |
| Assigned to, Follow up | Each saves by itself. A follow-up without a time is at 9 AM, and at most two years ahead |
| Send a text | Counted as the text service does: 160 letters, or 70 with others than the basic set, and above that one picture message. Before and after each text the server is asked whether one may go: a STOP, the chart's Text OK, a number that takes none, and the day's limit say so in place of the box; in quiet hours the button is Send anyway |
| | What was written stays until the text went. When no answer came it says so, and the same text sent again goes once at most |
| | **Picture...**: a JPEG, PNG, GIF or BMP goes with the words. It is turned as the camera meant, made small enough for the line, and nothing that the camera wrote beside it goes along. A line that takes no pictures says so |
| | Templates; those that fill in a patient's details want a chart. Another line, where the practice has several |
| Asked not to be texted? | Records it, with how they asked. Only a START from their phone takes it back |
| History | Newest first, by 50: calls, voicemails, texts with their state, emails, faxes, notes and changes. Notes stand on the call or text they are about |
| Play | A voicemail, or the recording of a call that has one; for calls with the permission Listen to Call Recordings. The sound is fetched when one presses Play and kept only while it plays |
| Picture | Those of a text beside the history. With a chart linked each can be saved as a photo in a category of the chart's images, with the permission Image Create |
| Save note | Is about the call going on now, or the one that waits for a note, and then clears that from the inbox. Put in inbox saves the note and puts the contact there |
| Edit, Earlier versions... | One's own notes; those of others with the permission Commlog Edit |
| Details | Names, email, birth date, address, how they heard of us. Only what was changed is sent, so nobody's entry is taken back |
| Merge... | Another contact goes into this one, after a question |
| Add to Open PMS... | For a new number or a lead: charts with the same number, name or email to link, another patient, or a new chart with what is known. With matches it asks before a new one. Then the chart opens |
| Callers who hid their number | One contact for all: no details, text or chart. Got their number? moves a call to the contact of that number |

Permission: Communication Contacts, Notes and Inbox. Without it the page says so and asks the server for nothing.

## Operations

`listCommInbox`, `countCommInbox`, `handleCommInboxContact`, `classifyCommContact`, `markCommContactNotAFit`, `reopenCommInboxItem`, `listCommLiveCalls`, `searchCommContacts`, `createCommContact`,
`listCommCalls`, `listCommVoicemails`, `getCommStatus`, `getCommSettings`. For one contact: `getCommContact`, `updateCommContact`, `listCommContactTimeline`, `listCommTexts`, `getCommTextMedia`,
`sendCommText`, `uploadDocumentFile`, `createDocument`, `checkCommTextable`, `createCommOptOut`, `listCommLines`, `listWorkflowTemplates`, `previewWorkflowTemplate`, `createCommNote`, `getCommNote`, `updateCommNote`, `listCommNoteRevisions`,
`mergeCommContacts`, `listCommContactPatientMatches`, `linkCommContactPatient`, `unlinkCommContactPatient`, `createCommContactPatient`, `assignCommCallNumber`, `getCommVoicemailAudio`, `getCommCall`, `getCommCallRecording`.

## The page

- The tabs are addresses, so Back and a second browser tab work. The filters stand in the address too; what is typed to search does not, since it is a name or a number.
- What can be done with the chosen row stands at the foot, as on other lists, and a note is written there: the list doesn't move.
- The lists follow the events of the server: an item that somebody else closes goes by itself. What one is writing stays.
- The number of contacts that wait stands beside CRM in the header and in the tab Inbox.

## Other than in the Windows app

| | |
|---|---|
| The whole row was colored when somebody waits too long | Only the time is, with the same limits |
| Phone and Since were columns | They stand below the name and the time |
| The caller ID stood behind the number | A column of its own, Caller ID, as in the Windows app since version 1.0.4: what the phone company sends is no name that the practice gave |
| How a call closed an item said also how long the call was | Left out of the list: it would take one question for each row. The call stands in the contact's history |
| The contact was a window | It is a page, and each line of its history has its own buttons |
| Texts that belong together stood under a head, the oldest first | One line each, the newest first, as everything else |
| The times of the quiet hours stood beside the box | Only that there are some now |
| Play, Stop | Play is beside each voicemail and call, and in the menu of their lists. What plays has its own bar at the foot, with pause and the place in it |
