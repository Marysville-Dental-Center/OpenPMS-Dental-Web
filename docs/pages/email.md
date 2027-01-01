# E-mail inbox (`email`)

**Address** `/email?box=…&address=…` · **size** L · **phase** 6 · [parity.md](../parity.md#family) · the windows Email Client (`FormEmailInbox` with its preview, `EmailPreviewControl`) and Email Digital Signature
(`FormEmailDigitalSignature`). Two things differ from it on purpose, Show in and Delete: [known differences](../parity.md#known-differences).

What the practice's addresses have received and sent: read, answer, file under a patient, hide, search. One message opens in the panel [E-mail](email-compose.md), beside the list.

**Status.** 2027-01-01. Built. Read in the Windows app at `87620d5e0d`, version 1.0.4.

## What it shows

| What | Rule | Read in |
|---|---|---|
| The address | Those whose mailbox one may see, as the API names them (`EmailAddressNums`), in its order: one's own ("Me"), the practice's ("Default"), those of one's clinics, those of nobody. Only one: its name, without a choice. None: "No email addresses available for current user.", with the way to Setup | `FormEmailInbox:164` |
| **Inbox**, **Sent** | One at a time, the newest first, 200 at once; **Show more** brings 200 more, up to 1,000. After that one searches | `FormEmailInbox.Reads`, `MailboxReads` |
| Columns of Inbox | From, Subject, Date Received, Patient. What isn't read yet is bold. Attachments and a signature are marks with their words; the kind of message (encrypted, secure) stands only where it isn't an ordinary one | `FormEmailInbox:328` |
| Columns of Sent | Sent To, Subject, Date Sent, State, Patient; Sent From, Source and Automated can be shown. With **Failed**: the reason | `FormEmailInbox:437` |
| The days | From 31 days ago until now. Without days there is no limit. An empty list says since when nothing came | `FormEmailInbox:94` |
| Hidden and failed ones | Left out, until **Hidden** or, in Sent, **Failed** is ticked. A hidden one says so in its row | `FormEmailInbox:383`, `:536` |
| Sources, in Sent | All, or only some: in two groups, Manual and Automated, each with All and None | `FormEmailInbox:109` |
| A change | What comes, is sent, or is changed by a colleague shows by itself. What is marked stays marked | `FormEmailInbox.Reads` |

The server files a new message under a patient when exactly one has its sender's address. Any other has no patient until somebody chooses one.

## What staff do

`EmailSend` or `ChartModule` opens a message and marks it read or unread; everything else in the table needs `EmailSend`, if nothing else is named.

| To do | Rule | Read in |
|---|---|---|
| Read a message | A click on its row shows it in the panel, as the preview did; the arrow keys do when they rest on a row. In Inbox it is marked read **after** it is shown, and not when it couldn't be. Opened from a patient's page it stays unread here. "This e-mail has been deleted by another user." when it is gone | `FormEmailInbox:768`, `.Reads:214` |
| **Mark Read**, **Mark Unread** | In Inbox, for all that are marked | `FormEmailInbox:872` |
| **Change Patient** | For all that are marked: a patient, found as in Select Patient. Then how many were moved. In the panel too, for its one message, which names its patient | `FormEmailInbox:898` |
| **New E-mail** | To nobody yet, from the address that is open | `FormEmailInbox:1095` |
| **Reply**, **Reply All**, **Forward** | In the panel that the click has opened, so it is two clicks, as before. In Inbox only, as there. A secure e-mail is always answered to all. They are in the row's menu too | `FormEmailInbox:1116` |
| **Show in** | In which lists the marked ones show: Email Inbox, Appointment Edit, Chart Progress Notes, Account Commlog. Where they differ the box is half ticked, and only what one ticks or unticks is saved; the Windows app gives all of them every box of the list | `FormEmailInbox:628`, `:1304` |
| **Delete** | Asks: "Permanently delete or hide selected email(s)?", and says how many of each. One that is filed under a patient is only **hidden**, from the inbox and from Appointment Edit. It stays in the patient's [Communication](communication.md), and in the chart and the account as it was. One without a patient is **deleted**, which needs `EmailMessageDelete` besides. Delete in the panel beside the list does the same with its one message, and asks "Hide this email from the inbox?" | `FormEmailInbox:1333`, `FormEmailMessageEdit:610` |
| **Refresh** | In Inbox it fetches new mail from the mail service; in Sent there is nothing to fetch. So does opening the page and choosing another address. Only for an address that is set up to receive; any other says so, also at the title. A failure is told once for an address, in the words of [Setup](setup-manage.md), until it works again | `FormEmailInbox:248`, `:285` |
| **Search** | Words in subject or text, an address in any of its fields, a patient, days, only with attachments. Everything that is filled in must fit. It goes with Enter or **Search**, for both boxes, and the list says that it is searched, with **Clear**. Nothing filled in: "Please specify some search criteria before searching." | `FormEmailInbox:1056` |
| **Addresses** | Leads to Setup, with `Setup` | `FormEmailInbox:203` |

**Several at once** go one after the other, each with its own version. The first that is refused stops them: the page says how many are done, which one it was and why, and the others stay marked. When nobody knows what became of one, it is as
everywhere ([web-server.md](../web-server.md)).

## A received file goes to a patient's images

New: in the Windows app one opens the file, saves it on the computer and imports it from there.

- **Save to Images** stands below the attachments of a received message in the panel. All pictures and PDFs are ticked, others can be, but no programs; a signature isn't offered. So five photos
  that a patient has sent are one step. The attachments are read only when one presses it.
- **The patient** is the one of the message and is named. Without one it is chosen here, and "File the e-mail under this patient too" is ticked. **Continue** files it, before any file goes; if that is refused, none goes.
- **The category** is one for all, the usual one of [new images](image-import.md#what-a-new-item-gets). The date is that of the message; the description is the file's name, and can be changed.
- **Each file by itself**, as in [Import](image-import.md#what-it-checks-asks-and-saves): what is there says so and leads to the image, one that failed says why and can be tried again with the same key, and one of which nobody knows
  isn't sent again.
- What a file is, its first bytes say and not its name ([files of another page](image-import.md#what-it-checks-asks-and-saves)). The part is Imaging's, so the rules are the same as everywhere.
- It needs `ImageCreate`. The message keeps its attachments.

## Operations

All of them exist.

| Operation | For | Permission |
|---|---|---|
| `searchEmailMessages` | The list, both boxes and every search. What is searched for stands in the body, never in an address | None; only one's mailboxes |
| `receiveEmailMessages` | Fetching new mail | `EmailSend` or `ChartModule` |
| `setEmailMessageRead` | Mark Read, Mark Unread, and what was shown | `EmailSend` or `ChartModule` |
| `setEmailMessagePatient` | Change Patient | `EmailSend` |
| `updateEmailMessage` with `HideIn` alone | Show in, and Delete of one with a patient | `EmailSend` |
| `deleteEmailMessage` | Delete of one without a patient | `EmailSend` and `EmailMessageDelete` |
| `getEmailMessage` (without the message as it came), `listEmailAttaches`, `getEmailAttachFile` | The message in the panel, and the files for the images | `EmailSend` or `ChartModule` |
| `uploadDocumentFile`, `createDocument`, `discardDocumentFile` | Save to Images | `ImageCreate` |

A row of `searchEmailMessages` has the version of its message (`ETag`), so nothing is read before a save. The answers of the saves bring the list along, but not one searched by words or an address, which is read again.

## The page

- The title row: the address, **New E-mail**, **Refresh**, and **Addresses** behind "…". Below it **Inbox** and **Sent**, and one row with the search: words, patient, address, days, With attachments, Hidden; in Sent also Failed and Source. Patient, address and
  days stand behind **More fields** on a small screen, and where a message beside the list leaves little room; it says how many of them are filled in.
- The list, and the message beside it. The cursor stays in the list, so that the arrow keys go on; Enter or a double click leads into the message. A box that is ticked, a row that is marked with Ctrl, and a right click show nothing and mark
  nothing as read. On a tablet the message covers the list, and closing it leads back to the row.
- In the address of the page stand the box and the number of the mailbox. What is searched for doesn't.
- Who may not read messages sees the list, and the panel names what is missing.

**Keys:** arrows, Space, `Ctrl+A` as in every list; Enter shows the message, Esc closes it.

**Used** all day at the front desk.

## What is missing

| What | Why |
|---|---|
| Who signed a message: name, authority, validity and fingerprint of the certificate, and **Trust** | The API says whether a message is signed and whether its sender is trusted, and can trust a signature (`trustEmailCorrespondent`), but doesn't say yet whose certificate it is; a later version will. Nobody should trust what they can't see. The page shows "Signed", and "Signed, sender not trusted" |
| Web mail of the patient portal | The API has it in no mailbox; it shows in the patient's Communication |

## Related

[email-compose.md](email-compose.md) · [communication.md](communication.md) · [image-import.md](image-import.md) · [setup-manage.md](setup-manage.md)
