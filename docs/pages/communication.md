# Communication (`communication`)

**Address** `/patients/{PatNum}/communication` · **size** M · the window Communication of the CRM (`FrmCrmPatientComm` with its band Send a text, `CtrlCrmTextBox`), together with the patient's commlog, e-mails and letters.

![The calls, texts, e-mails and notes of one patient, and a text to write](../images/page-communication.png)

Read from the Windows app at 87620d5e0 (release 1.0.4), but for letters.

**Status.** 2027-01-01. Built (`web/src/modules/communication`), against made-up answers; not yet tried with the API's trial server. What is missing is under [Left out](#left-out).

**Beside another page** (`panels/text-message.tsx`): the field for a text alone, from **Message > Text** of the patient's header and from an appointment. It closes when the text
was sent. A text of today whose outcome nobody knows is told before one writes.

## What it shows

**One list**, the newest first, of the last 12 months; **Show what was before ...** adds a year each time. It begins with 12 lines, **Show more** adds 30. The names of things are those of the CRM in the Windows app.

| Line | What it says | Filter | Opens |
|---|---|---|---|
| Commlog | Type, else mode and direction; the note; who wrote it | Commlog | [Commlog](commlog.md) |
| Call | From or to whom, how it went, how long; **Recording** | Calls | |
| Voicemail | How long, and what was said where the phone system writes it down; **Listen**. It stands for its call | Calls | |
| Text | Received or sent, and whether it arrived; why it didn't go | Texts | |
| E-mail | Received, sent, not sent, perhaps sent; subject and first line | E-mail | The e-mail |
| Letter, fax | Description; pages | Letters | |
| Note of the CRM | Below its call or text, else a line of its own | Commlog | |

**Automated** hides what no person sent: texts of a workflow, e-mails and commlogs that the Windows app counts as automated (`EmailMessage.IsAutomated`, `Commlogs.IsAutomated`).

**Send a text** goes to the contact of the CRM that is linked to the patient, as in the window; with several one chooses, and the notes are those of the chosen one. Without one it goes to the mobile number of the chart.
**Template** has the practice's templates for texts. The API fills one in for the patient (`previewWorkflowTemplate`), and it stands below what was written already, to be read and changed before it is sent. **Open contact** leads to the contact's page in the CRM.
**Text another person** leads to the CRM's contacts, where one searches for the number, or adds it, and texts from its page. Without `CommContacts` both stay and name the permission. So each text stands with whom it went to; one from the window to another person left no entry.
**Contact** has the numbers, the address for e-mail, the way the patient prefers, the language, and the note to address and phone in red.

## Sending

- **To whom it goes** is known before one can write: first the contacts are read.
- **Whether a text may go** the API says before anything is written (`checkCommTextable`), and again when it is sent. STOP, Text OK, a number that takes no texts, texting turned off: the reason stands in place of the field.
- **In quiet hours** it asks: **Send anyway**.
- **An answer that was lost:** what one wrote stays in the field, and the same text sent again goes with the same key, so the patient gets it once. That holds after another text was tried in between, too. It also goes as it was when quiet hours have begun meanwhile. Another text would be a second one: the page asks first.
- **The text service didn't answer:** the text is recorded, the field is empty, and the list shows what became of it.
- **It failed:** the reason is named, and what one wrote stays.
- **Filed under a contact that isn't linked:** the list reads that contact's texts too, so that what one has just sent is there.
- Who leaves with something in the field is asked.

## Operations

| Operation | For | Permission |
|---|---|---|
| `getAccountModule`, else `getFamilyModule`, else `getChartModule` | Opening the patient (`app/opening.ts`) | `AccountModule`, `FamilyModule`, `ChartModule`: the first that the person has |
| `listCommlogs` | Commlogs | Any one of `FamilyModule`, `ChartModule`, `AccountModule`, `AppointmentsModule`, `TPModule` |
| `listCommContacts`, `listCommCalls`, `listCommFaxes`, `listCommNotes` | Contacts, calls, faxes, notes | `CommContacts` |
| `listCommVoicemails`, `getCommVoicemailAudio` | Voicemails | |
| `listCommTexts`, `checkCommTextable` | Texts | `TextMessageView` |
| `sendCommText` | Sending | `TextMessageSend` |
| `listWorkflowTemplates`, `previewWorkflowTemplate` | Templates | `TextMessageSend` |
| `getCommCallRecording` | A recording, when somebody asks for it: each listening is entered in the audit trail | `CallRecordingListen` |
| `listEmailMessages` | E-mails | `EmailSend` or `ChartModule` |
| `listChartLetters` | Letters | `ChartModule` |
| `getPatient` | Contact | As the commlogs |

- **The patient is opened first**, once for each time that the page is entered, and the API enters it in the audit trail. Nothing else of the patient is read before, and nothing when it is refused. Who has none of the three permissions reads which they are. Who comes from a page that opened the same patient by the same module has it open.
- **Each list loads by itself.** What somebody may not see isn't asked for, and the page names it with its permission. What couldn't be read is named too, with **Retry**.
- **They are read again** after their own events (`commlog.*`, `comm.*`, `emailmessage.*`, `document.*`), so also after one's own text.
- **Nobody is shown** for an archived patient without `ArchivedPatientSelect`, a deleted one, or a number that is no patient's.
- **More than 1,000** of one kind in the time shown: the page says that there is more.

- **Sound** is fetched as the pictures are, and not kept. One is heard at a time: when another begins, or one leaves the page, the player stops and the sound is let go. What the browser can't play the page says.

**With keys:** left and right choose the filter; Tab goes through the lines that open, then the text and the contact.

## Left out

| | Why |
|---|---|
| **Family** | [K2](../parity.md#operations-that-are-missing) |
| Call back, and a note on a call | They come with the phone and the CRM. Notes that are there are shown |
| The line a text goes out on, "Asked not to be texted?", looking at a picture that came with a text | On the contact's page in the [CRM](crm.md), one press away with **Open contact**. Here the API takes the practice's usual line, and the line says "A picture" where there are no words |
| A picture with a text | The CRM's page doesn't have it yet either |
| Changes of the contact (who sorted or linked it) | They belong to the contact, not to the patient |

## Related

[commlog.md](commlog.md) · [email-compose.md](email-compose.md) · [overview.md](overview.md) · [family.md](family.md)
