# Dictation and visit notes (`dictation`)

**Address** none: a panel beside any note, and a red line over every page · **size** L · **phase** 7 · [parity.md](../parity.md#the-places)

Somebody speaks a note instead of typing it, or records a visit, and reads what was written out before any of it is in the note. Read from the Windows app at 6db79b093, and compared with version 1.0.4: `FrmDictation`,
`FrmMyDictations`, `FrmVisit`, `FrmVisitReview`, and the rules in `OpenPmsDentalBusiness/Api/Speech`.

## What staff see

| What | Rule | Code |
|---|---|---|
| **Dictate** beside a note | Not there as long as the server takes no recordings. Closed with its reason where the practice or a right doesn't allow it. Then nobody is asked for the microphone | `useDictation.tsx`, `settings.ts` |
| The panel Dictation | That it records, how long, how loud, who speaks, what is in the note already, and into which note it goes | `DictationPanel.tsx`, `Recorder.tsx` |
| The red line | Above every page, which makes room for it, so that it covers nothing of a patient; and over the cover of the sign-in, as long as something is recorded: what, whose, how long, **Pause**, **Stop** | `Sign.tsx` |
| The text | As Dictated, Summary or Filled Template. What wasn't found in what was said is marked and listed. It can be corrected, and goes in with **Add to Note** | `Words.tsx`, `draft.ts` |
| Record Visit | The patient's answer, once for each text of the practice. Then the announcement to read aloud, and "Did everyone agree?" | `VisitPanel.tsx`, `Consent.tsx` |
| Review Visit Note | The sections of the draft, each with its tick or left out. A click on a sentence shows the words that it rests on. **Add to Note** comes when none is open | `VisitReview.tsx` |
| Dictations | What waits: one's own, and those of the providers for whom one may review. Open, Retry, Throw Away | `Waiting.tsx` |
| Recording visits, for Medical | The patient's last answer, when and who asked, and **Record a New Answer** | `ConsentLine` in `Consent.tsx` |

## The recording

- **In the memory of the page only.** Pieces of ten seconds go to the server while one speaks; what it has is let go of in the page. Nothing is written into the browser's storage or a file.
- **The microphone is on only while the red line can be seen.** When the page is hidden, or the line can't show, the recording is paused until somebody presses **Resume**. A pause lets go of the microphone.
- **What isn't finished** when the page is left, the session ends, or the server can't be reached for five minutes is thrown away, and the page says so beforehand, as long as the server keeps none. With one that does it is [interrupted](#interrupted).
- **While it runs or is paused nobody is signed out** for not touching a key. After nine minutes of pause it asks whether anybody is still there; after ten it is stopped and sent.
- **A dictation** is 30 minutes long at most, a visit as long as the practice has set. Five minutes before, a line says so.
- **Of a visit nothing leaves the page** before "Yes, Everyone Agreed". A no, no answer in time, a hidden page or the end of the session before it: the recording is gone, and the server never heard of it.
- **When another patient is opened** during a visit, the line asks whether to stop. Without an answer it is paused.

## Interrupted

Decided on January 1, 2027: a recording that breaks off is kept for 30 minutes after its last piece, encrypted on the practice's server. Only the person who recorded it can go on with it, and nobody else is told
that there is one, an administrator neither. After that it is deleted.

- **One line over the page** says it, after a reload, a broken line, a lock or a new sign-in: "A dictation for Demo, Ines was interrupted 4 minutes ago, 2:10 long", with the minutes that are left, and
  **Go On**, **Finish with What Is There** or **Throw Away**. Never on the cover of the sign-in, never while a patient holds the page, and on a shared workstation only for the person who is signed in.
- **Locking** stops the microphone at once and throws nothing away. What the page still holds goes to the server first when one goes on. Whoever else signs in at that window takes it out of the page.
- **Going on** begins where the server has the last piece. After a reload up to ten seconds are missing: the line above the text says at which minute, and where the transcription gives its times, the text has brackets there.
- **A visit** goes on only after everybody in the room was asked once more, also when the server would let it through. Ended with what is there, nothing more of it is sent.
- **Throw Away** deletes at once, after a question.
- After a reload the page doesn't know any more into which note the words were to go. They wait in Dictations.
- **The same recording in two pages**: a tab asks the others, and one in which pieces come just now isn't shown. Where another page has gone on with it all the same, this one stops and deletes nothing.

It is there as soon as the server answers which unfinished recordings one has (`GET /speech/recordings`).

## Into the note

- Nothing is in a note before somebody has read it and pressed **Add to Note**, and a dictation is done only when that note is saved: with at least half of its words still in it. Then its text and its
  recording are deleted. One that was taken out again waits on.
- The note of a visit ends with "Written from a recorded conversation, reviewed by" and the name. A number, a tooth or a code in any draft is a word of the text and nothing else.
- A dictation finds its note again only while that note is open on the page. Else its text can be copied.

## Where the pictures can't be followed

- **Sections.** They are those of the API: Chief complaint, History, Findings discussed, Plan discussed, Patient's questions.
- **Who spoke** isn't told: a recording is written out without names.
- **Drafts.** Summary, Filled Template and recorded visits need the drafts that a practice turns on. Without them there is As Dictated.

## Operations

`listSpeechJobs`, `getSpeechJob`, `createSpeechDraft`, `acceptSpeechJob`, `discardSpeechJob`, `retrySpeechJob`, `listSpeechConsents`, `recordSpeechConsent`, `getSpeechTranscriber`,
`listSpeechReviewAssistants`, `getSettingValues` and `getSettingsCatalog` for the part Speech. The events `speech.job.*`, `speech.consent.recorded`, `speech.transcriber.changed`.

## Where the button is

| Note | Its place, by the name in the Windows app |
|---|---|
| A group note: in its row of the progress notes, in its panel, and a new one | `FormProcGroup` with its number; a new one has none yet |
| What is added to a locked group note | `FormProcNoteAppend` |

Edit Procedure has no button: there the note is only read, and written in the progress notes.

**A list** is dictated on the page Medical (`MedHistory`, kept under `ControlChart` as the Windows app does it): allergies, medications and problems. Whoever calls `useDictation` with `list` gives its kind and the
panel in which its lines are read, instead of the text for a note ([medical.md](medical.md#what-was-dictated)). The same dictation opens from Dictations as long as that page of the patient is open.
At a lab case, on its page and in its panel, it is an order (`LabSlip`): its words for the instructions and the day on which it is due, each with its tick ([lab-cases.md](lab-cases.md#a-dictated-order)).

## What waits

| What | For |
|---|---|
| Recording | The server that takes a recording from the page (V1 in [parity.md](../parity.md#operations-that-are-missing)). Its requests stand in `sending.ts` alone |
| Record Visit at an appointment | The appointment puts it in |
| Keeping what broke off | The read of one's own unfinished recordings, and `beginSpeechRecording` with a recording's number. Until then it is thrown away, as the page says |
| That a text has a gap, also for who reads it later or elsewhere | The service would have to keep it with the job; the page knows it only until it is loaded anew |
| Play | The sound isn't given out by anybody. What was said shows as text |
| Treatment or next steps by voice; letters, Visit Summary and aftercare | Panels of their own. They take the same recording |
| The terms of the practice for the transcription | `getSpeechTranscriber` with `PracticeTerms` |
| A visit that is stopped when its appointment is set complete or moved | The appointment's events |
| The worn microphone's own buttons | The helper, phase 6 |
