# Phone (`softphone`)

**On every page** · **size** L · **seen in** phase 7, **complete in** phase 7 · [parity.md](../parity.md#crm)

**Status.** 2027-01-01. Who is calling, and calling a number, are built with their tests. The desk phone carries the voice; a softphone in the page is not there, see [the end](#what-is-missing).

Read from the Windows app at 1.0.4: `FormSoftphoneIncoming`, `FormSoftphone`, `SoftphoneCallerBand`, `CallerView`, `CallNumber`.

## Who is calling

A card at the lower left of every page (`web/src/modules/crm/over/caller.tsx`), for whoever has `Communication Contacts` and where the server reads the live calls. It never takes the keyboard, and never shows while the page is in a patient's hands.

| The number belongs to | The card says | And opens |
|---|---|---|
| Patients | Each with their name, which of their phones it is, and whether an appointment is booked | Open chart, of each |
| A contact | The name, its status, why it is in the inbox, or that it is marked as spam | Open contact |
| A carrier, a referral, a pharmacy | Its kind and name | |
| Nobody yet | New number | Add and open makes a contact |
| A hidden number | That it is hidden | Got their number? moves the call to the contact of the number that one types. The card stays for that when the call is over |

- As long as it rings the card is whole. Once it is answered one line is left, until the call is over; More opens it. The cross puts it away on this page.
- Nobody knows who lifted a desk phone, so every page shows the call. One that was going on for over a minute when the page was opened doesn't show: it is somebody else's.
- The number goes to the server in a request's body, never in an address.

## Calling a number

`web/src/app/call.tsx`: a button, or an entry in a menu: at a contact of the CRM, at an appointment, in Confirmations, and in the lists of referrals, carriers, pharmacies, employees and contacts.

- Where the practice has the link for it (`DentalTekSmartOfficePhone`, on in Program Links), the phone system rings one's own phone and connects it: one press, and only the number goes out. When no answer comes, a phone may be ringing, so the page says so and calls nothing again by itself.
- Otherwise the number stands there, large, to dial by hand.
- What is stored is read as in the Windows app: a label before the number and a note behind it are left out, an extension stands by itself, and with letters, two numbers, or too few or too many digits there is nothing to call.

## Operations

`listCommLiveCalls`, `findCommPhoneNumber`, `createCommContact`, `assignCommCallNumber`, `callPhoneNumber`.

## What is missing

| What | Why |
|---|---|
| Answer, Hang up, Hold, Mute, Transfer, the dial pad, tones | A page carries no voice without a piece of its own for it. Whether the [helper](../helper.md) is to do it is to be decided |
| Settings of a softphone | They come with it: [setup-manage.md](setup-manage.md) |

## Related

[crm.md](crm.md) · [communication.md](communication.md)
