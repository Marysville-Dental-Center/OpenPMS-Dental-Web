# Commlog (`commlog`)

**Address** none: a panel beside any page, for a patient (`PatNum`, a new one) or for an entry (`CommlogNum`) · **size** M · the window Communication Item (`FrmCommItem`, `FrmCommItemHistory`).

Read from the Windows app at 87620d5e0 (release 1.0.4).

**Status.** 2027-01-01. Built (`web/src/modules/communication`), against made-up answers; not yet tried with the API's trial server. What is missing is under [Left out](#left-out).

## What it shows

| Field | New | Rules |
|---|---|---|
| **Date**, **Time** | Now, by the practice's clock | Both required |
| **Type** | The practice's type marked `MISC`, else its first | The definitions of `CommLogTypes`, hidden ones behind a switch, without those marked `ODHQ`; for a referral source's entry `CommLogReferralTypes` |
| **Mode** | Phone | None, Email, Mail, Phone, In Person, Text, Email and Text, Phone and Text, Fax |
| **Sent or Received** | Received | Neither, Sent, Received |
| **Note** | Empty, with the cursor in it | At most 65,535 bytes |
| **Signature** | | Drawn with mouse, finger or pen; stored with Save. A change of any field above takes a stored one away, and the panel says so before |
| **User**, **Created** | | Of a stored entry |
| **History** | | The entry as it was before each change, and until when, as far as the server has kept it |

With `EnterpriseCommlogOmitDefaults` a new one begins without type, mode and direction, and all three are required.

**Auto Note** below the note composes one (`app/AutoNote.tsx`) and puts it where the cursor is; the window put it at the end. **Edit Auto Note** is there while a prompt in the note is still to
be answered. Both only change the field: Save stores it.

## Saving by itself

Only a **new** entry, and only where the practice wants it (`CommLogAutoSave`): every ten seconds, if something changed since the last time.

| It doesn't save by itself | Why |
|---|---|
| An entry that was there before | Only Save changes it |
| While a field is empty that is required, or can't be read | As with Save |
| Before anything is in the note | Otherwise a panel that one only opened would leave an empty entry |
| While Save runs, or when the session has ended | |
| The signature | It is given for what stands there at Save |

- **What was saved by itself is there only for good after Save.** Who closes the panel, opens another one or goes to another page is asked, and the entry is deleted (`AutosaveDiscarded`). If that fails, a message says that it is still in the chart.
- **It stays** when nobody could be asked: the browser was closed, the computer went off, the session ended. So nothing written is lost. Logging off is such a case too, [for now](#not-done-yet).
- **It was refused, or the web server has no way to the API** (`api_unreachable`: it was certainly not done): the panel says why, and tries again ten seconds later.
- **No answer came to what it saved by itself** (none at all, `save_in_doubt`, any other 5xx): ten seconds later the very same request goes once more by itself, with the same
  `Idempotency-Key`, so that nothing is entered twice, and after it what was written since (owner, 2027-01-01, [decisions](../decisions.md)). Until then the panel says "Not saved yet.
  The server hasn't answered. It is sent again by itself."
- **No answer came to that one either, or to what somebody pressed:** nothing goes out by itself any more. What one wrote stays, and the panel says "Not saved yet. The server hasn't
  answered." with **Retry**. Retry and Save send the very same request with its key, and after it what was written since. Then it saves by itself again.
- **A new entry that got no answer stays open until one comes.** A refusal of the next try alone (the sign-in has ended, the server is away) says nothing of the first one, so nothing is entered beside it.
- **Who leaves after the first lost answer** is asked as always. If the entry itself was under way, the very same goes once more, as only its answer says which entry it is, and that one
  is deleted.
- **Who leaves while it waits for a person** is asked too. Nothing is sent, also no deletion, and a message says that the entry may still be in the chart. The same message comes when
  leaving brings the second lost answer.

## Operations

| Operation | For | Permission |
|---|---|---|
| `createCommlog`, with `Autosave` when it goes by itself | A new entry | `CommlogCreate` |
| `updateCommlog` with `OfNewEntry` (`Autosave`, `Save`) | The same entry from then on. Save is sent also when nothing is new, for its line in the security log | `CommlogCreate` |
| `updateCommlog` | A stored entry; only the fields that differ | `CommlogEdit`, with its limit by the stored date. None for a referral source's entry |
| `deleteCommlog`, with `AutosaveDiscarded` when it is taken back | **Delete**, after a question; only at a stored entry | As the change |
| `getCommlog` | A stored entry; again after `commlog.*` | Any one of `FamilyModule`, `ChartModule`, `AccountModule`, `AppointmentsModule`, `TPModule` |
| `listCommlogHists` | History, when it is opened | Any one of the same without `TPModule` |

- **Without the permission** a stored entry can be read, and the panel names what is missing. A new one isn't opened.
- **Somebody else changed it meanwhile:** what one hasn't touched becomes theirs, what one typed stays. Where both changed the same field, a bar names it, and the next Save puts one's own in place of theirs.
- **A card number in a signed note** is refused by the API (`card_number`): take it out and sign again.
- **Attached to a text message** it can't be deleted (`text_message`).

**With keys:** Ctrl+S and Ctrl+Enter save and close, Esc closes.

## Not done yet

- **Logging off after "Leave without saving"** leaves an entry in the chart that was saved by itself. The session has ended by the time the panel goes away, so the entry can't be deleted any more. It needs a shared part that lets a form do something when one has agreed to leave, before the session ends.

## Left out

| | Why |
|---|---|
| End | The window keeps it, but doesn't show it. What is stored stays as it is |
| The commlog that stays open, and its User Prefs (`FrmCommItemUserPrefs`) | On purpose: nothing in the Windows app opens the window that way any more, and the preferences only say what such a one clears after saving |
| Whether a stored signature still fits | [K1](../parity.md#operations-that-are-missing). The panel says "Signed" |
| Hist Source and Cust. Phone Raw in the history (`FrmCommItemHistory`) | On purpose: the [owner's decision](../decisions.md#the-owners-answers) of 2027-01-01. The Windows app always hides the button that opens that window, and nothing fills the two |
| A signature pad | It comes with [the helper](../helper.md) |

## Related

[communication.md](communication.md) · [email-compose.md](email-compose.md) · [overview.md](overview.md) · [family.md](family.md) · [account.md](account.md)
