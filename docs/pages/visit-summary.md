# Visit Summary

Id `visit-summary`, a panel beside any page, phase 7, size M. Parts and words as in [ui.md](../ui.md).

The page that a patient takes home: what was done at a visit, what comes next, and how to look after it. A language model writes it from what somebody has ticked of the chart; they read and correct it, and then
it is printed, e-mailed or kept. Read from the Windows app 1.0.4: `ControlChart.VisitSummary`, `DocumentWindows`, `FrmDocumentDraft`, and the rules in `OpenPmsDentalBusiness/Api/Speech` (`DocumentDraft`,
`DocumentSourceReader`, `DocumentParts`, `AftercareCheck`, `AftercareTexts`).

## Where it opens

| From | How |
|---|---|
| The Chart | `...` > **Visit Summary...**, where the practice uses dictation and has drafts turned on |
| Any other page, as an appointment | `openPanel("visit-summary", { PatNum, AptNum, day })`. It needs only the patient. `day` is that of the visit; without it, it is the last day on which something was completed |

It asks for the permissions `ChartModule`, as it shows the chart's notes, and `SpeechDictate`. A server that doesn't mark general aftercare (`Aftercare` on `/speech/jobs`) writes none.

## What stands where

| Part | What | Code in `web/src/modules/chart/documents` |
|---|---|---|
| Visit of | The days on which something was completed, the last 20 | `sources.ts` |
| Written From | What was completed, the notes of it and of the visit, the planned treatment in its order, and the next appointment. All of it is ticked; what it should not be written from is unticked | `sources.ts` |
| What it is written from | The very text that is sent. Later the words in it on which a sentence rests are marked | `request.ts` |
| Summary | The draft, to correct | `Document.tsx` |
| To Check | Sentences that weren't found in the notes, anything in brackets, medicines with doses and times, and what the draft asks. A click leads to the place; **Confirm** says that it is right | `text.ts`, `medicines.ts` |
| Aftercare | General advice by itself, as it doesn't come from the notes. It goes out only with the tick "I have read the aftercare", or is taken out | `text.ts` |
| What to change, **Write Again** | One line, and the draft goes along. Each time is a new draft; one that fails leaves the text before it | `useWriting.ts` |

## Rules

- **No name and no number of the patient is put into what is sent.** There are four words in brackets for the names of patient, doctor and practice; they are filled in here afterwards. The server takes out what
  the chart's own texts have. What it took out stays in brackets, and a person writes it in or takes it out.
- **Nothing goes out with a blank or an unconfirmed medicine.** A sentence that wasn't found is asked about once.
- **Medicines are checked here too**, whatever the language model says: a list of names, how such names end, and the practice's own medications and prescriptions. In the summary only what the notes don't say so;
  in the aftercare each one. It asks once too often rather than once too seldom.
- **The practice's own aftercare.** **Use This Next Time** keeps the text for the procedures that one ticks, and it is used word for word at the next visit with them, in place of the model's. **Stop Using This**
  ends that. It needs `Setup`, and takes no medicine, no blank and no name of a patient. The Windows app reads the same texts (the program's settings `VisitAftercare` with the number of the code).
- **The text is kept nowhere** before it is used. Closing asks. Its job on the server is thrown away when the panel closes, and closed as used when it went out; one that a closed browser leaves there is deleted
  after the practice's days.

## What goes out

| Button | What |
|---|---|
| **Print** | On the practice's letter to a patient that has the words "letter text", else on the one that comes with the program. It is entered in the audit trail |
| **E-mail** | The panel for e-mails with the text and the patient's address. Nothing is sent before **Send** there |
| **Save to Images** | As a letter of the patient, and as its PDF in the category that one chooses |

Operations: `getChartModule`, `createSpeechJob`, `createSpeechDraft`, `acceptSpeechJob`, `discardSpeechJob`, `fillSheet`, `createSheets`, `uploadDocumentFile`, `createDocument`, `savePreferences`,
`listRxDefs`, `logPrinting`.

## Where the web app differs

| | Windows app | Here |
|---|---|---|
| Save to Images | A PDF among the images | The same, and the letter stays with the patient's forms: the web server draws a PDF only of a letter that is stored |
| Two summaries at once | A window for each | One panel |

## Two more of the same kind

They are written, read, corrected and checked in the same way (`Document.tsx`), and stand beside the page from which they are opened. They don't go to the patient: there is no aftercare, and no medicine to confirm.
A sentence that wasn't found, a blank and what the draft asks are listed as above.

| | Write Letter | Write Narrative |
|---|---|---|
| Where | The patient's referrals, at one that is **to** somebody: `openPanel("referral-letter", { PatNum, RefAttachNum })` | The page of a claim, at General: `openPanel("claim-narrative", { PatNum, ClaimNum, carrier, note, onNote, onFile, whyNoFile })` |
| Written from | The referral with its day, specialty, note and procedure; the notes of the last visit until that day; the findings and the planned treatment of the teeth that the procedure or the note names, else of all | The claim's procedures with their diagnosis, their notes and the visit's, the findings on their teeth; for gum treatment (`D4...`) the readings of its teeth, of the last exam until then |
| Names | The patient's whole name, and the provider who refers | The patient's whole name, and the treating provider |
| Where it goes | **Open Letter**: the page that fills the practice's referral letter, with the text in the place of the words "letter text"; the layout has the address, the greeting and the signature, so a greeting or a signature in the draft is taken off. Nothing is stored before **Save** there. **Save to Images**: as for the summary; a letter with a tooth chart or a table is opened and saved instead | **Put in Claim Note**, behind the words that are there or in their place; **Attach as File**; or **Copy Text** where files don't go with the claim. The panel changes nothing of the claim: Claim Note or the attachments open with it, and **Save** there keeps it |
| Code | `ReferralLetter.tsx`, `greeting.ts`, `app/letters/body.ts` | `ClaimNarrative.tsx` |

The text of a letter goes from one page to the other in the browser's memory alone; the address has only a number. After a reload it is gone, and the page says so.

Operations beside those above: `getPatientReferrals`, `getClaimEdit`, `getPerioChart`.

## What is walked

Against a real server, with a draft that was made up in the browser: what is read, the checks, the letter, Images, the audit trail and the e-mail's beginning. It is **not proved that a language model writes it**:
no text of a patient was sent to one.

## Related

[dictation.md](dictation.md) · [chart.md](chart.md) · [email-compose.md](email-compose.md)
