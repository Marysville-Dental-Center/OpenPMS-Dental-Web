# E-mail (`email-compose`)

**Address** none: a panel beside any page, for a patient (`PatNum`, a new one) or for a message (`EmailMessageNum`) · **size** M · the windows Edit Email Message (`FormEmailMessageEdit` with `EmailPreviewControl`), Email HTML Edit (`FormEmailEdit`), Edit Table (`FormMarkupTableEdit`) and Insert Link to External Resource (`FrmExternalLink`).

**Status.** 2027-01-01. Built for plain text (`web/src/modules/communication`), against made-up answers; not yet tried with the API's trial server, and no message has gone through a mail service. What is missing is under [Left out](#left-out).

## How it is opened

`openPanel("email-compose", ...)`, with one of these:

| | What opens |
|---|---|
| `{ PatNum }` | A new message to the patient |
| `{ PatNum, Attach, Subject, MsgType }` | The same with attachments, a subject, and what kind of message it is for the lists (`EmailMessageSource`; without it `Manual`) |
| `{ EmailMessageNum }` | A draft, or one that didn't go, to go on with; any other to read |

`Attach` is a list of either

- **an image of the patient**, `{ name, DocNum }`. The API copies its file; or
- **a paper that the web server makes**, `{ name, paper: { kind: "TreatmentPlan", TreatPlanNum } }` or `{ name, paper: { kind: "Statement", StatementNum } }`. **This part isn't built.** Once
  the web server makes such a paper, the panel has it made when it opens, hands it to `uploadEmailAttach`, and attaches it under `name`. Until then it says above the message which
  one isn't attached, and Send asks whether the message shall go without it.

## Writing

| Field | New | Rules |
|---|---|---|
| **From** | One's own address, else the clinic's, else the practice's (`EmailDefaultAddressNum`), else the first that belongs to nobody | Required. Offered are the practice's addresses and one's own, no colleague's. It says when an address can't send yet |
| **To**, **CC**, **BCC** | The patient's address | At least one in the three, and each must look like an address. Typed, chosen from the family and the referral sources, or found in the mailbox from two letters on (`EnableEmailAddressAutoComplete`) |
| **Subject** | Empty; `RE:` and the patient's name when a referral source is added | |
| **Text** | The autograph of the address | |
| **Attachments** | | A file from this computer, or images of the patient: pictures, photos, radiographs and PDFs. They can be renamed and removed |

- **Template** replaces subject and text, after a question when something is there, and adds its attachments. Its fields (`[NameF]`, `[ApptDate]` and so on) are filled: the API tells the
  facts (`getPatient` with `MessageFacts`), and the page writes them as the Windows app does. A field that is unknown stays as it is.
- **What one may not see isn't filled in:** `[Birthdate]` and `[SSN]` stay without `PatientDOBView` and `PatientSSNView`, and the message can't be sent with them.
- **Autograph** puts one below the text. One that has pictures or HTML can't stand in a plain text: the API adds it when the message is sent (`EmailAutographNum`), which then goes out formatted. The panel says
  so.

## Sending

**Send** sends at once and closes. Nothing goes out without it, nothing goes by itself, and nothing goes twice without a question:

| What happens | What the panel does |
|---|---|
| The mail service refuses it | It is stored as not sent. The panel says why, and the next Send is the same message, corrected |
| The API refuses it | The panel says why: an address that is none, a From without a password, an attachment whose file is gone. Nothing was stored |
| **No answer came**, or `save_in_doubt` | What one wrote stays, and the panel says that the message may have gone. Send again without a change is the same request with the same `Idempotency-Key`, so it is never sent twice |
| **It was changed after that** | It is another message, also with another autograph, and also when one goes back to the first after another one was tried. The panel asks first: the one before may have gone, and both may arrive |
| **The mail service didn't confirm it** (`IsSendInDoubt`) | It may have gone. It can't be changed any more, only read. **Send Again** asks first, and then sends it as it was (`send_in_doubt`); **New Message** goes on with a copy |
| A draft that somebody else has changed, sent or deleted meanwhile | Neither saved nor sent. **New Message** goes on with what one wrote |
| One left the panel before the answer | A message says when it didn't go, or when that isn't known |

A draft is saved with its `If-Match` before it is sent, so that what goes out is what one sees. Closing, opening another panel and going to another page ask when something isn't saved. Nothing of a message is
kept in the browser, and none of it stands in an address or a title.

## Reading

State, From, To, CC, BCC, who sent it, the text and the attachments; **Reply** to a received one, with its text below.

- **Of a formatted message only the text shows**, and the panel says so. What came from outside is read letter by letter and becomes text: no picture is fetched, no link can be pressed, nothing runs. Where a link leads stands
  behind its words. The web server's rules for the page let no such message show in a frame either.
- **Attachments** are fetched as images are, and not kept. A PDF and a picture show in the panel, by what the file is and not by its name. Anything else can only be kept as a file.
- **A formatted message that wasn't sent** is read only. It is never sent as anything else than it is.

## Operations

| Operation | For | Permission |
|---|---|---|
| `sendEmailMessage` | Send: a new message in one request; a stored one by its number | `EmailSend` |
| `createEmailMessage`, `updateEmailMessage`, `setEmailMessageAttachments` | Save, and what was changed in a draft before it is sent | `EmailSend` |
| `deleteEmailMessage` | **Delete**, after a question | `EmailSend`; for any but a draft also `EmailMessageDelete`, with its limit by the date |
| `getEmailMessage` (without the message as it came), `listEmailAttaches`, `getEmailAttachFile` | A stored message; again after `emailmessage.*` | `EmailSend` or `ChartModule` |
| `uploadEmailAttach` | A file from this computer | `EmailSend` |
| `getImagesToChoose`, `getDocumentThumbnail`, both with `For=Email` | Images of the patient | `EmailSend` |
| `listEmailContacts` | Addresses of the mailbox | Only for a mailbox that one may read |
| `getPatient`; `getPatientFamily`; `getPatientReferrals` | Name, address and facts; the family; the referral sources | A module of the patient; `FamilyModule`; as `getPatient` |

- **Who may send but open no patient** can write all the same. To is empty then, and templates aren't filled.
- **The panel opens no patient's record**: it stands beside a page that has, or is opened with New.

**With keys:** Ctrl+S saves the draft, Esc closes. In To, Enter, a comma or a semicolon ends an address, the arrows choose among those found, and Backspace takes the last one away.

## Left out

| | Why |
|---|---|
| Edit HTML with pictures, links and tables; templates that are formatted; a formatted draft | They come with the editor for formatted text. The entries say so |
| The look of a formatted message | It would need a frame that the web server allows for it alone |
| A paper that the web server makes | [How it is opened](#how-it-is-opened) |
| A mount as an attachment | [E1](../parity.md#operations-that-are-missing) |
| Direct Message, Signed, and opening an encrypted message | They come later. The entries say so |
| Reply All, Forward, Show as it came | The same |
| Templates and autographs: making and changing them | They belong to Setup |
| Answering web mail | It goes through the patient portal, not by e-mail |

An answer begins with the received text, each line with a `>`, also where the message was formatted; the Windows app keeps its format there.

## Related

[communication.md](communication.md) · [commlog.md](commlog.md) · [overview.md](overview.md) · [treatment-plan.md](treatment-plan.md)
