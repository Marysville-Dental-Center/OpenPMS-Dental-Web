# Claims held (`held-claims`)

**Address** `/insurance/held?view=…` · **size** M · **phase** 5 · [parity.md](../parity.md#manage)

Claims that were sent and aren't at their payer yet: held for a word of the practice, waiting to be mailed, failed, or waiting until a crown is
seated. The windows are `FormClaimsHeld` and `FrmClearinghouseIntervention`.

## What it shows

| Kind | What is in it | Read in |
|---|---|---|
| **Held** | Date, patient, carrier, claim, how it goes, why it waits | `FormClaimsHeld:451` |
| **To mail** | The letters, with what is in each and how many pages | `FormClaimsHeld:482` |
| **Failed** | As held, with what happened and whether it goes again by itself. A claim that was sent again since isn't shown | `FormClaimsHeld:451` |
| **Waiting for Seat** | Prepared when, seat booked for when, days waiting, and an alert when no seat is booked or the appointment was missed | `FormClaimsHeld:373` |

Who works in some clinics only sees their claims, and those without a clinic.

## What staff do

`ClaimSend` for all of it; `ClaimView` opens a claim.

| To do | Rule | Read in |
|---|---|---|
| Send, Send by Mail, Send by Fax | Only while a part is held. Fax only when the payer takes claims by fax now; else the button says why | `FormClaimsHeld:530` |
| Retry, by Mail, by Fax | The claim is read again first. The question says why it failed. When the payer may have the claim already it warns, and No is the first button | `FormClaimsHeld:586` |
| Print | The marked letters, or all that wait; with a label in each, on a sheet, or none. Then "Did every packet print?", and only then they are marked mailed | `FormClaimsHeld:665` |
| View | One letter | `FormClaimsHeld:712` |
| Mark Mailed | The day, and a tracking number of at most 100 characters | `FormClaimsHeld:751` |
| Cancel Mailing | With a reason | `FormClaimsHeld:820` |
| Keep Waiting, Send on Prep Date | The second asks: the payer may deny a claim until the work is delivered | `FormClaimsHeld:413`, `FormClaimsHeld:417` |
| A payer's site needs a person | Type the code it asks for, or say that it was done on the site, or dismiss it. The code is kept nowhere | `FrmClearinghouseIntervention:119`, `FrmClearinghouseIntervention:139` |

## Operations

| For | Operation |
|---|---|
| The list | `listClearinghouseDeliveries`, `listClearinghouseMailings`, `listClaimSeatHolds`; names and carriers from `getClaimsToSend` with `ClaimNums`; `listClearinghousePayers` for fax |
| Held, failed | `sendClearinghouseDelivery`, `getClearinghouseDelivery`, `retryClaim` |
| Letters | `printClearinghouseMailings`, `getClearinghouseMailingDocument`, `markClearinghouseMailingPrinted`, `markClearinghouseMailingMailed`, `cancelClearinghouseMailing`, `markClaimsPrinted` |
| Seat | `waitClaimSeatHold`, `releaseClaimSeatHold` |
| A payer's site | `listClearinghouseInterventions`, `getClearinghouseIntervention`, `respondClearinghouseIntervention` |

## The page

- All kinds stand in one list, the newest first. The kinds are its views, each with its number: All, Held, To mail, Failed, Waiting for Seat.
- Each row has its next step as a button. The other ways are in the row's menu. On a small screen the next step stands before the reason.
- A letter opens beside the list, and is printed from there.
- A payer's site that waits for a person stands above the list, with how long it still waits.
- "Did every packet print?" is a bar above the list until it is answered.

**Keys:** arrows move, Space marks, Enter opens the claim.

**Tablet:** patient, kind, reason, next step. **Phone:** answering a payer's site.

**Missing:** nothing.

## Related

[claims-send.md](claims-send.md)
