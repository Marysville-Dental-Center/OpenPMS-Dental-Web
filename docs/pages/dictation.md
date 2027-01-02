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
| The text | As Dictated, Summary or Filled Template. What wasn't found in what was said is marked and listed. It can be corrected, and goes in with **Add to Note**. Where that note isn't open any more, the text stays here: it can be copied, or added once the note is open again | `Words.tsx`, `draft.ts` |
| Record Visit | The patient's answer, once for each text of the practice. Then the announcement to read aloud, and "Did everyone agree?" | `VisitPanel.tsx`, `Consent.tsx` |
| Review Visit Note | The sections of the draft, each with its tick or left out. A click on a sentence shows the words that it rests on. **Add to Note** comes when none is open | `VisitReview.tsx` |
| Dictations | What waits: one's own, and those of the providers for whom one may review. Open, Retry, Throw Away. It opens from the header, **Dictations (3)**, with the number of one's own that are written out or couldn't be; on a phone that is in the person's menu. And from the Chart, `...` > **Dictations...** | `Waiting.tsx` |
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
- **No sound stays in the browser.** At a lock, at the sign-out, and when a patient gets the page, the microphone is off at once and the cover is there. The last piece goes to the server before the session ends,
  short as it is, and the page lets go of it with the answer, or after three seconds. At a pause it goes too, and while the browser asks whether to leave. When the page is gone already, a browser takes about two
  seconds of sound along.
- **Going on** begins where the server has the last piece. What the network didn't take is missing, and after a reload nobody can say whether something is: the line above the text says at which minute, and where
  the transcription gives its times, the text has brackets there.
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

## What is walked

Against a real server: **Record Visit** from the Chart up to the question to the patient, with the server's feature for recordings put into the answers in the browser, as that server had no folder for them. It
proves the entry, the practice's settings and the panel, and not the recording: no sound has gone to a real server yet.

**The microphone** with the web server's own headers: the page may ask for it, the browser's refusal is said in words, and with a made-up microphone of the browser the recording begins. The pieces were held back in
the browser.

**Next steps** from Dictations, with a dictation and a draft that were made up in the browser: the lines, and the planned appointment, the task and the referral that open filled; the referral was saved. It is not
proved that a language model writes the lines.

## Operations

`listSpeechJobs`, `getSpeechJob`, `createSpeechDraft`, `acceptSpeechJob`, `discardSpeechJob`, `retrySpeechJob`, `listSpeechConsents`, `recordSpeechConsent`, `getSpeechTranscriber`,
`listSpeechReviewAssistants`, `getSettingValues` and `getSettingsCatalog` for the part Speech. The events `speech.job.*`, `speech.consent.recorded`, `speech.transcriber.changed`.

## On a tablet or a phone

What browsers do there, as far as it can be read. It has to be tried on each device before a practice relies on it.

| What | How it is | What the page does |
|---|---|---|
| Permission | Only over HTTPS. The browser asks at the first time, some of them again after each reload | Asks when somebody presses **Dictate**, never before |
| The screen goes dark | The page can't be seen any more then. Some browsers go on listening, others stop | Keeps the screen on while it records, where the browser can (`navigator.wakeLock`; not with a low battery). Dark all the same, it pauses |
| Another app or another tab in front | As with a dark screen; an app on the home screen loses the microphone | Pauses. One presses **Resume** |
| A call comes in, another app takes the microphone, a headset goes | The system mutes the microphone, often without saying that it ended, and doesn't always give it back | Pauses and says so. **Resume** asks for the microphone anew. Without this one would speak on into nothing |
| The browser throws the page out of its memory | As after a reload | The line for what was [interrupted](#interrupted) |
| A visit of an hour | The battery, and a network that changes between two antennas | Pieces wait up to five minutes for the line |

Read in MDN ([mute](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/mute_event), [Screen Wake Lock](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API),
[AudioContext.state](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/state)) and in WebKit's list of faults ([208209](https://bugs.webkit.org/show_bug.cgi?id=208209),
[226620](https://bugs.webkit.org/show_bug.cgi?id=226620), [241400](https://bugs.webkit.org/show_bug.cgi?id=241400)). Those are reports of users, some of them years old. An app of its own, outside the browser, would have to
say in its package that it uses the microphone, and to ask for it in the background; the page doesn't record there by choice.

## Where the button is

| Note | Its place, by the name in the Windows app |
|---|---|
| A group note: in its row of the progress notes, in its panel, and a new one | `FormProcGroup` with its number; a new one has none yet |
| What is added to a locked group note | `FormProcNoteAppend` |

Edit Procedure has no button: there the note is only read, and written in the progress notes.

**A list** is dictated on the page Medical (`MedHistory`, kept under `ControlChart` as the Windows app does it): allergies, medications and problems. Whoever calls `useDictation` with `list` gives its kind and the
panel in which its lines are read, instead of the text for a note ([medical.md](medical.md#what-was-dictated)). The same dictation opens from Dictations as long as that page of the patient is open.
At a lab case, on its page and in its panel, it is an order (`LabSlip`): its words for the instructions and the day on which it is due, each with its tick ([lab-cases.md](lab-cases.md#a-dictated-order)).

**Next steps** are dictated at the Chart (`...` > **Dictate Next Steps...**, `NextSteps`; code in `web/src/modules/chart/steps`). Each line is an appointment, a task or a referral, with the words that were heard,
when it is to be, and what to look at: a code or a provider that isn't the practice's, something that wasn't heard. Its button opens what it is about, and nothing is made before **Save** there:

| Line | What opens | With |
|---|---|---|
| Appointment | A new planned appointment | The planned procedures that have the codes, are on the teeth or in the quadrant that were said, and are on no appointment. In its fields stand the provider, what to do as its note, and when in the words said |
| Task | A new task of the patient | The text, and when in the words said |
| Referral | The patient's referrals, a new one to somebody | The note, the provider, and whom: only one whose name was said for sure, else a person chooses |
| Prescription | Nothing | "Prescriptions are not dictated: use New Rx." One that the draft left out is listed too |

What was saved marks its line as done; a person can mark each, as what was made elsewhere. **Done** says how many aren't, then the text and the recording are deleted.

## What waits

| What | For |
|---|---|
| Recording | The server that takes a recording from the page (V1 in [parity.md](../parity.md#operations-that-are-missing)). Its requests stand in `sending.ts` alone |
| Record Visit at an appointment | The appointment puts it in |
| Keeping what broke off | The read of one's own unfinished recordings, and `beginSpeechRecording` with a recording's number. Until then it is thrown away, as the page says |
| That a text has a gap, also for who reads it later or elsewhere | The service would have to keep it with the job; the page knows it only until it is loaded anew |
| Play | The sound isn't given out by anybody. What was said shows as text |
| Exam and treatment by voice | The service has to read what was said against the chart, as no rule about charges stands in the page |
| The practice's own terms for the transcription (V2) | `getSpeechTranscriber` with `PracticeTerms`; the page then sends them as the `Prompt` of `createSpeechJob` |
| A visit that is stopped when its appointment is set complete or moved | The appointment's events |
| The worn microphone's own buttons | The helper, phase 6 |
