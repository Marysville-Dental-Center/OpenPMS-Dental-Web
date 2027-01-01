# Transmission (`claim-message`)

**Address** `/insurance/messages/{EtransNum}` · **size** M · **phase** 5 · [parity.md](../parity.md#manage)

One message to or from a payer, and the answer to it. The windows are `FormEtransEdit` and, for a payer's answer on many claims,
`FormEtrans277Edit`. An insurance payment (835) has a page of its own.

## What it shows

| What | Rule | Read in |
|---|---|---|
| The message | When, the claim with its day and carrier, batch and number in it, answer code, note, text | `FormEtransEdit:58` |
| The answer to it | When, note, text; only when there is one | `FormEtransEdit:58` |
| The text | As the server gives it: birth dates and Social Security numbers are masked there, by the rights of whoever reads. Without the sign-in of the file's sender | `FormEtransEdit:58` |
| A file with payments | Says so when payments in it were not listed | `FormEtransEdit:58` |
| A status answer (277) | Claims accepted and rejected, with sums and reasons | `FormEtrans277Edit:65`, `FormEtrans277Edit:77` |

## What staff do

| To do | Rule | Read in |
|---|---|---|
| Change a note | Each of the two is saved by itself, and only when it was changed | `FormEtransEdit:197` |
| Print | The message, all of it but the sign-in of the file's sender. The server enters it in the audit trail before it gives the text out. When it came out, the note of the message begins with "Printed"; only a person knows that, so the page asks | `FormEtransEdit:118`, `FormEtransEdit:180` |

## Operations

`getEtransEdit`, with `ForPrint` for a print; `updateEtransNote`.

## The page

- What the message says in plain words comes first, its text below, in letters of one width.
- Save is off until a note was changed.

**Tablet:** all of it. **Phone:** reading.

## What is missing

| What | Why |
|---|---|
| The table of a status answer | With the server after 1.0.0. Until then the page shows the answer code, the note and the text |

## Related

[claims-send.md](claims-send.md)
