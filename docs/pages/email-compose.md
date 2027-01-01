# E-mail (`email-compose`)

**Address** none: a panel beside any page, for a patient (`PatNum`, a new one) or for a message (`EmailMessageNum`) · **size** M · the windows Edit Email Message (`FormEmailMessageEdit` with `EmailPreviewControl`), Email HTML Edit (`FormEmailEdit`), Edit Table (`FormMarkupTableEdit`) and Insert Link to External Resource (`FrmExternalLink`).

Read from the Windows app at 87620d5e0 (release 1.0.4).

**Status.** 2027-01-01. Built for plain and formatted text (`web/src/modules/communication`), against made-up answers and with the API's trial server and its made-up mail service, also signed and Direct messages. No message has gone through a real one. What is missing is under [Left out](#left-out).

## How it is opened

`openPanel("email-compose", ...)`, with one of these:

| | What opens |
|---|---|
| `{ PatNum }` | A new message to the patient |
| `{ PatNum, Attach, Subject, MsgType }` | The same with attachments, a subject, and what kind of message it is for the lists (`EmailMessageSource`; without it `Manual`) |
| `{ PatNum, Text, onSent }` | `Text` stands in it above the autograph, as a visit summary. `onSent` comes when it went out |
| the same with `To` | To somebody else, as the laboratory of a lab slip. Empty: nobody is known, and one types the address. It never becomes the patient's by itself. The title says that it is about the patient |
| the same with `PatNum: null` | About nobody, as a deposit slip for the accountant |
| `{ EmailMessageNum }` | A draft, or one that didn't go, to go on with; any other to read |

`Attach` is a list of either

- **an image of the patient**, `{ name, DocNum }`. The API copies its file;
- **a file that the page has made** and has given to the API already (`uploadEmailAttach`), `{ name, ActualFileName }`, as the receipt of a card payment; or
- **a paper**, `{ name, paper }`. `{ kind: "Statement", StatementNum }`, `{ kind: "DepositSlip", DepositNum }` and `{ kind: "Sheet", SheetNum }` (as it is stored, or the PDF that was filed of it) the web server makes as the panel
  opens. `{ kind: "Made", of, file, onSent }` is there already: `file` is its PDF, and `onSent` comes when the message went out with it. The panel gives it to the API (`uploadEmailAttach`) and
  attaches it under `name`. Nothing is sent or saved before that, and **Show** in its menu shows it. One that fails is named above the message with the reason and **Retry**, and Send asks
  whether the message shall go without it.
  - **A statement** is the filed one, else as it is drawn now. That it was sent is for the statement's own panel to save.
  - **A treatment plan** the page [Treatment Plan](treatment-plan.md#print-tp-email-tp) makes itself, as its tooth chart is drawn there, and files a copy when it was sent. A plan whose signed
    copy is kept comes by its `DocNum`.

## Writing

| Field | New | Rules |
|---|---|---|
| **From** | One's own address, else the clinic's (the patient's; of a message about nobody the one worked in), else the practice's (`EmailDefaultAddressNum`), else the first that belongs to nobody. A deposit slip and a receipt for a payment go out from the clinic's also when one has an own | Required. Offered are the practice's addresses and one's own, no colleague's. It says when an address can't send yet |
| **To**, **CC**, **BCC** | The patient's address | At least one in the three, and each must look like an address. Typed, chosen from the family and the referral sources, or found in the mailbox from two letters on (`EnableEmailAddressAutoComplete`) |
| **Subject** | Empty; `RE:` and the patient's name when a referral source is added | |
| **Text** | The autograph of the address | |
| **Attachments** | | A file from this computer, or images of the patient: pictures, photos, radiographs and PDFs. They can be renamed and removed |

- **Template** replaces subject and text, after a question when something is there, and adds its attachments. Its fields (`[NameF]`, `[ApptDate]` and so on) are filled: the API tells the
  facts (`getPatient` with `MessageFacts`), and the page writes them as the Windows app does. A field that is unknown stays as it is.
- **What one may not see isn't filled in:** `[Birthdate]` and `[SSN]` stay without `PatientDOBView` and `PatientSSNView`, and the message can't be sent with them.
- **An address on the web goes as one typed it**, also one of the old short ones that the Windows app refused before release 1.0.4.
- **Autograph** puts one below the text. One that has pictures or HTML can't stand in a plain text: the API adds it when the message is sent (`EmailAutographNum`), which then goes out formatted. The panel says
  so. In a formatted text every autograph goes where the cursor is.
- **A formatted template** makes the message a formatted one. What fills its fields is text there, never a mark. One that names a picture which the practice doesn't have isn't taken, and the panel names the picture.

## Formatted text

Pages of other modules have the same editor as a part of their forms (`inside/formatted-text.tsx`, `<Inside id="formatted-text">`): e-mail templates, dunning messages and Billing Defaults.

**Edit HTML** takes the text as it stands, with the formatted autograph of the address below it, and opens the editor in its place. **Edit Text** goes back for as long as nothing in it is formatted. It is the
markup of the Windows app: `web/src/app/markup/translate.ts` makes HTML of it, for every page that has such a text, within the practice's Master Template (`EmailMasterTemplate`), and both programs can go on
with what the other one wrote. The API keeps the markup (`BodyText`) and sends the HTML (`HtmlText`). **Both programs make the same of the same text**, and say the same words where it can't become an e-mail:
`web/src/app/markup/markup-samples.json` has 157 made-up texts with what becomes of each, and what the Windows app makes of them is what is expected here.

A "<" that no letter and no "/" follows is text, as in "3 < 4", and so is an "&"; "&<" and "&>" are the signs themselves anywhere. What can't become an e-mail is said with its line and the mark, as in "Line 4: this
mark has no end: <b>".

| | What it does |
|---|---|
| **Bold**, **Italic**, **Heading1** to **Heading3**, **Color**, **Font** | The tag goes around what is marked, or the cursor stands between its two halves |
| **Ext Link** | An address and the words for it; **Empty Link** puts one in to be filled |
| **Image** | The practice's pictures for e-mails (the folder `EmailImages`), with a search and their size in pixels. **Import** adds some from this computer; where the name is in use it asks for another |
| **Table** | With the cursor in a table, or a double click there, that one opens, else a new one. Columns and rows move, come and go; a heading has its width below it; cells copied from a spreadsheet go in from the cell where one pastes them, after a question where something stands. **Manually Edit** shows its markup. In the text itself a table can only be removed as a whole, so that no half one is left |
| **Use Raw HTML (don't use master template)** | One writes the whole HTML document, and it goes out as it is |
| **Master Template** | Opens its setup in a tab of its own (`Setup`) |
| **Preview** | Half a second after the last letter: what becomes of it, in [the closed frame](#a-formatted-message), with the practice's pictures. While something is half written the one before stays, and the line with the fault is named |

Cut, Copy, Paste and Undo are the browser's own, by its keys; what a button puts in is undone the same way. Save and Send refuse what would not arrive as it was meant: a tag without its end, a list with a space
before its sign, a broken table, a picture that isn't there. While a table is open both wait for it. A picture that a tag
of one's own names (`<img src="...">`) and that isn't there asks before the message goes; one that lies on a computer stops it.

## Sending

**Send** sends at once and closes. Nothing goes out without it, nothing goes by itself, and nothing goes twice without a question:

| What happens | What the panel does |
|---|---|
| The mail service refuses it | It is stored as not sent. The panel says why, and the next Send is the same message, corrected |
| The API refuses it | The panel says why: an address that is none, a From without a password, an attachment whose file is gone. Nothing was stored. For the From, **Edit Email Address** opens that address over the message, and what one wrote stays below it. It needs `Setup`, but for one's own address |
| **No answer came**, or `save_in_doubt` | What one wrote stays, and the panel says that the message may have gone. Send again without a change is the same request with the same `Idempotency-Key`, so it is never sent twice |
| **Save after that** | The draft would be a second message, so the panel asks first |
| **No answer came to Save** | The panel is closed under a question, and **Save again** sends the same draft with its key. So no second draft comes of it |
| **It was changed after that** | It is another message, also with another autograph. The panel asks first: the one before may have gone, and both may arrive |
| **The mail service didn't confirm it** (`IsSendInDoubt`) | It may have gone. It can't be changed any more, only read. **Send Again** asks first, and then sends it as it was (`send_in_doubt`); **New Message** goes on with a copy |
| **It was to go as a Direct message**, which is encrypted, and that failed | Send asks first, as it would go as ordinary e-mail, unencrypted. **Send Again** sends one that may have gone as a Direct message again. A copy of it is asked about too, also once it was saved as a draft |
| A draft that somebody else has changed, sent or deleted meanwhile | Neither saved nor sent. **New Message** goes on with what one wrote |
| One left the panel before the answer | A message says when it didn't go, or when that isn't known |

**Signed.** When the API holds a certificate to sign with for the address in From, the message is signed, as in the Windows app: "Signed by" and the address stand below From, and the message comes from that address, also where
another sender is set up. Nobody has to choose it. Without a certificate that is valid today it goes unsigned, and so it does when that can't be read; the panel says the latter.

**Direct Message**, behind "…", sends it encrypted, for a practice with EHR on in Show Features. Where Direct is the practice's or the clinic's usual way (`EmailDefaultSendPlatform`), it is the button and Send stands behind "…". It goes to one
address alone, without CC and BCC. The API looks for the certificate of whoever gets it; when none is valid and trusted, nothing is sent or stored and the panel says so. A message that was tried as a Direct one stays one: Send asks first.

A draft is saved with its `If-Match` before it is sent, so that what goes out is what one sees. Closing, opening another panel and going to another page ask when something isn't saved. Nothing of a message is
kept in the browser, and none of it stands in an address or a title.

## Reading

State, From, To, CC, BCC, the patient, who sent it, the text and the attachments. A received one can be answered and sent on, from the address to which it came, with its text below:

| | To | Takes along |
|---|---|---|
| **Reply** | Who wrote it; of a secure e-mail everybody, as with Reply All | |
| **Reply All**, behind "…" | The same and whoever else stood in To; CC as it was. Each once, and oneself not. Without anybody else the entry says so | |
| **Forward**, behind "…" | Empty | The attachments, but not the signature of a signed message (`smime.p7s`). Each can be removed |

- **A formatted one shows its look at once**, in [a closed frame](#a-formatted-message) and without its pictures; **Show Images** stands above it when there are some. What is formatted of a received message stands only in the message as it came, so that is read as the panel
  opens; "Reading the message" stands there until then. Where nothing is formatted the text shows, and where the message as it came can't be read the text too, with the reason.
- **Show the text only** shows its words alone, read letter by letter: no link can be pressed, and where one leads stands behind its words. **Show as it came** goes back. The choice holds for the next messages until one signs
  out, and is stored nowhere. Answers and what is sent on always begin with the text; of a message that has only a formatted part, with the words in it.
- **Raw Message**, behind "…" of a received one, shows every line as it was received, with its head.
- **Change Patient**, behind "…", files the message under another patient, found as in Select Patient.
- **Refresh**, behind "…" of a received message, reads its fields again from the message as it came, where that was kept. Whether it was read stays.
- **Show in**, behind "…", says in which lists of the program the message shows: Email Inbox, Appointment Edit, Chart Progress Notes, Account Commlog. All are ticked until somebody hides it; only that is saved
  (`HideIn`). Where it is hidden stands among the facts, as **Not shown in**. The patient's [Communication](communication.md) shows every message, so it can be found and shown again from there.
- **Attachments** are fetched as images are, and not kept. A PDF and a picture show in the panel, by what the file is and not by its name. Anything else can only be kept as a file.
  Those of a received message go to a patient's images with [Save to Images](email.md#a-received-file-goes-to-a-patients-images).
- **A message that wasn't sent** opens to be written on, a formatted one in its editor. It never goes as anything else than it is.

## A formatted message

It comes from outsiders, so it is treated as hostile: as if each one were written to run something here, to ask for a password, or to learn when it was opened. Two walls stand one behind the other, and each would do alone.

**First the browser's own** (`email/formatted/Formatted.tsx`):

- It stands in a frame with a `sandbox` that gives it no scripts, no forms, no downloads, and no way to lead this page elsewhere. It allows one thing, for this page's sake: `allow-same-origin`, so that the page
  can put the elements in and measure them. Without scripts the message itself can't use it.
- The frame has no address (but for pictures on the web, below), so the web server's `Content-Security-Policy` for the page holds in it as well: no picture, style or font from anywhere else, no script, and no text taken as markup
  (`require-trusted-types-for`).

**Then the page's** (`email/formatted/markup.ts`, `build.ts`):

- The markup is read letter by letter into plain objects. The browser's own reader of HTML never gets a word of it, so nothing can hide in how a browser puts broken markup right.
- Each element is made anew, only of the kinds, attributes and styles that are named. What isn't named doesn't exist: no handler, no form, no `position` that would lay something over the message, no `url()`.
- Styles are read by the browser in a sheet that belongs to no page, and taken over by name in the browser's own spelling.
- **No element has an address**: no `href`, no `action`, no `target`. Where a link leads the page keeps to itself. So the browser has nothing to offer either, in its own menu at the right button or when one drags a link, and the
  only way out is the question.

| | What happens |
|---|---|
| **Pictures that came inside** | Nothing until **Show Images**, as in the Windows app. Then only what begins as a PNG, JPEG, GIF or BMP, whatever it is called |
| **Pictures on the web** | Nothing until **Show Images** either, which fetches both kinds. Beside the button stands how many there are, and that whoever sent the message then learns that it was opened, when, and from which internet address. It holds for this opening of the message alone |
| **A link** | Only to the web, to mail or to a telephone. The panel first says the whole address and asks, then it opens in a tab of its own, which learns nothing of this page. Where the words of a link name another place than it leads to, "[leads to …]" stands behind them |
| **The middle button, Ctrl or Shift with a click** | They ask as well |
| **By keyboard** | Enter at a link asks. Tab goes into the frame and from link to link, Shift+Tab comes out again. After the question one is at the link again, and Esc closes the panel |
| **A very long one** | Ends after 20,000 elements, and the panel says so. Its text is whole. 2 MB of pure markup took half a second to show, 2 MB with pictures nothing that one would notice |
| **One that came encrypted** and was opened (`ReceivedDirect`) | Its look can't be read: what the API keeps as it came is encrypted still. The text shows. When it had no plain text there is none ([E2](../parity.md#operations-that-are-missing)) |

**How the pictures on the web are fetched** (`email/formatted/away.ts`). Show Images puts the message, made by the same rules, into another frame: the web server's empty page `/message-frame`, which allows pictures, no script and nothing
else ([design.md](../design.md#15-security)).

- **Asked for** are pictures with https at a public name. An address of numbers, another port, a name or password in the address, a name that leads somewhere within a building (`localhost`, `.local`, `.lan`, `.internal` and the
  like), and the practice's own names, which are that of the web server and all beside it, are not. The panel says how many are left out.
- **The frame gets a second policy** before the message goes in. It names just the places of these pictures, so one that leads on to another place stays empty.
- **No cookie of the browser goes along** (`credentialless`), and the sender isn't told which page asked. One that such a picture sets goes to the pictures after it in this frame, and never among the browser's own. A browser that doesn't know `credentialless` follows its own rules for cookies of others.
- **Nothing notes that it was pressed**, and closing the message removes the frame. The browser may keep such a picture as it keeps others, when its sender allows that, and then shows it without asking again.
- Where the web server doesn't give the empty page, the closed frame stays, with the pictures that came inside, and the panel says so.

`build.test.tsx` tries the usual ways around such a wall one by one. `npm run look` opens one in a browser under the web server's policy, and finds a fault if anything ran, was fetched or moved the frame.

**What the practice itself has written** stands in the same frame, with the pictures of its folder at once. A received message names none of them: a name alone is no picture there.

## An encrypted message

The API opens an encrypted message as it comes, when it can. One that it couldn't open (`ReceivedEncrypted`) says so, and has **Decrypt**. When the sender isn't trusted, the panel asks whether the address shall be added to the trusted addresses,
and tries again on yes. It says why a message stays closed: no valid certificate of the sender, or none here that opens it. Opened, it is read, answered and sent on as any other; until then **Forward** asks to decrypt it first. What is
sent on goes encrypted only as a Direct message.

## Operations

| Operation | For | Permission |
|---|---|---|
| `sendEmailMessage` | Send: a new message in one request; a stored one by its number | `EmailSend` |
| `listEmailAddressCertificates` | Whether a message from this address is signed | `EmailSend` or `Setup` |
| `decryptEmailMessage` | **Decrypt** | `EmailSend` |
| `createEmailMessage`, `updateEmailMessage`, `setEmailMessageAttachments` | Save, and what was changed in a draft before it is sent | `EmailSend` |
| `updateEmailMessage` with `HideIn` alone | **Show in** | `EmailSend` |
| `setEmailMessagePatient` | **Change Patient** | `EmailSend` |
| `reprocessEmailMessage` | **Refresh** | `EmailSend` |
| `deleteEmailMessage` | **Delete**, after a question | `EmailSend`; for any but a draft also `EmailMessageDelete`, with its limit by the date. Opened from the [inbox](email.md), a message of a patient is hidden instead (`updateEmailMessage`, `EmailSend`) |
| `getEmailMessage` (without the message as it came), `listEmailAttaches`, `getEmailAttachFile` | A stored message; again after `emailmessage.*` | `EmailSend` or `ChartModule` |
| `getEmailMessage` with `WithRaw` | A received message as it came, when one reads it formatted, for **Raw Message**, and without a plain text | The same |
| `listPracticeFiles`, `getPracticeFile` with `EmailImages` | The pictures for formatted text | Signed in |
| `uploadPracticeFile` with `EmailImages` | **Import** of one | `EmailSend`, `Setup` or `Billing` |
| `uploadEmailAttach` | A file from this computer, and a paper | `EmailSend` |
| The web server's `GET /app/papers/Sheets/{SheetNum}` ([Papers](../web-server.md#papers)) | A stored sheet | As its page |
| The web server's `GET /app/papers/Statements/{StatementNum}` ([Papers](../web-server.md#papers)) | A statement | `AccountModule` or `Billing` |
| `getImagesToChoose`, `getDocumentThumbnail`, both with `For=Email` | Images of the patient | `EmailSend` |
| `listEmailContacts` | Addresses of the mailbox | Only for a mailbox that one may read |
| `getPatient`; `getPatientFamily`; `getPatientReferrals` | Name, address and facts; the family; the referral sources | A module of the patient; `FamilyModule`; as `getPatient` |

- **Who may send but open no patient** can write all the same. To is empty then, and templates aren't filled.
- **The panel opens no patient's record**: it stands beside a page that has, or is opened with New.

**With keys:** Ctrl+S saves the draft, Esc closes. In To, Enter, a comma or a semicolon ends an address, the arrows choose among those found, and Backspace takes the last one away.

## Left out

| | Why |
|---|---|
| Cut, Copy, Paste and Undo as buttons of the editor | The browser has them, by its keys and at the right button |
| Show in, for a plain draft | Until it is sent it can be hidden in the Windows app only |
| A mount as an attachment | [E1](../parity.md#operations-that-are-missing) |
| Templates and autographs: making and changing them | They belong to Setup |
| Answering web mail | It goes through the patient portal, not by e-mail |

An answer begins with the received text, each line with a `>`, also where the message was formatted; the Windows app keeps its format there.

## Related

[communication.md](communication.md) · [commlog.md](commlog.md) · [overview.md](overview.md) · [treatment-plan.md](treatment-plan.md)
