# Send Claims (`claims-send`)

**Address** `/insurance/claims?view=…` · **size** L · **phase** 5 · [parity.md](../parity.md#manage)

The claims that wait to be sent, and below them what was sent and what came back. The window is `FormClaimsSend`; the problems found in claims
are `FormXConnectValidation` and `FormEdsValidation`, the reports `FormClaimReports`. `FormClaimsSend:824` means file and line.

## What it shows

| What | Rule | Read in |
|---|---|---|
| A claim that waits | Date of service, patient, carrier, clinic, provider, dental or medical, clearinghouse or "Paper", warnings, missing info, the coverage's place, codes | `FormClaimsSend:361` |
| Missing info, warnings | Known only for a claim that was checked. What was found goes when the claim changes. With `ClaimsSendWindowValidatesOnLoad` all are checked when the page opens; else when they are sent, or with **Validate** | `FormClaimsSend:361`, `FormClaimsSend:1033` |
| A claim on its way | It says since when, by whom and from which computer. It is neither sent nor printed until what became of it is known | `FormClaimsSend:824` |
| Filters | Clinics (at first the one worked in, at the headquarters "Unassigned"), custom tracking (when there are any), carrier, provider, code: a part of the word is enough | `FormClaimsSend:178`, `:492` |
| Next Unsent | The next clinic with claims, and after the last one again the first | `FormClaimsSend:1219` |
| History | From and to, kinds; the last seven days at first; the newest 1,000, older ones on demand | `FormClaimsSend:1261`, `FormClaimsSend:1287` |

## What staff do

`ClaimSend` opens the page.

| To do | Rule | Read in |
|---|---|---|
| Send | The marked ones; none marked: all electronic ones shown, after a question. The list is read again first, and claims that no longer wait leave it. Then they are checked | `FormClaimsSend:784`, `FormClaimsSend:809`, `FormClaimsSend:824` |
| Problems found | Errors keep a claim in the list. With a warning of the connection it goes only when one says so. Edit Claim, and check again: what was corrected says "Resolved" | `FormXConnectValidation:71`, `FormXConnectValidation:175`, `FormXConnectValidation:207` |
| Questions while sending | May be with the payer already; what happens to the claim of the next insurance; ICD-9 codes. The server asks them | `FormClaimsSend:824` |
| It went out, it did not go out | For claims whose send has no answer. "Did not" asks again, and No is the first button | `FormClaimsSend:361` |
| Print | The marked ones; none marked: all on paper, after a question; 100 at most in one file. Before it, the page asks about those that the payer may have already. "Did every claim print?": only with Yes they count as sent. One that can't be marked is named, and is not printed again | `FormClaimsSend:661` |
| Preview | One claim, as its form is filled now. It can be printed from there, with the same question afterwards | `FormClaimPrint` |
| Labels | A label for each marked claim with its carrier's address, on the practice's first layout for it. Without one marked there are none | `FormClaimsSend:723`, `LabelSingle:138` |
| Delete a claim | `ClaimDelete`; only one without procedures | `FormClaimsSend:307` |
| Undo | In the history: claims together, anything else one at a time; asks | `FormClaimsSend:1435` |
| Open | An insurance payment opens with [the ERAs](../parity.md#manage), anything else as [a message](claim-message.md) | `FormClaimsSend:1509` |
| Go to Account | From both lists | `FormClaimsSend:343`, `FormClaimsSend:1490` |

## Operations

| For | Operation |
|---|---|
| The list, the checks | `getClaimsToSend`, `validateClaims`, `getClaimsOwner` |
| Send | `sendClaims` with its `Answers` |
| Print | `listClearinghouseDeliveries`, `markClaimsPrinted`, `logPrinting`, `logClaimFormOutput` |
| What became of a send | `settleLegacyClaimSend` |
| Delete | `deleteClaimWithProcedures` |
| The history | `getClaimHistory`, `undoClaimSends` |

## The page

- Two views: **Waiting to Send** and **History**. Under the first stands the last week in one line: sent, accepted, no answer yet, rejected.
- The button says how many go. What misses something isn't counted.
- One batch is of one clinic, one clearinghouse and one kind of claim. The page makes the batches itself and sends them one after the other, so
  nobody has to filter for it. It stops at the first one that isn't taken; what went before stays sent.
- The problems stand in a panel at the right, beside the list: **Send 4, with the warning**, **Send only the 3**, **Close**.
- An answer that was lost is never followed by a second send. The page says so, and the history shows what went.
- Beside Send stands **Validate Claims**. **Print**, **Labels**, **Blank Form**, **Claims held**, **Outstanding Claims**, **Procs Not Billed** and
  **Refresh** are under `…`.
- On a small screen what a claim lacks stays in view. How it is sent is in the menu of a column's head.

**Keys:** arrows move, Space marks, Enter opens the claim, `/` goes to the filter.

**Used** daily: send, correct, look at what was rejected. Weekly: paper. Hardly: undo, delete, labels.

**Tablet:** patient, carrier, state, date. **Phone:** looking only.

## What is missing

| What | Why |
|---|---|
| Choosing another clearinghouse for a send | The server sends each claim through the one that is set for its payer |
| Sending where the Windows app sends the claims itself | The button says so; the claims are sent there |
| The warning that attachments are set to go by mail though the payer takes them electronically | With the server after 1.0.0 |
| Blank Form | Of a claim form nothing but its picture is printed, and the web server can't draw those yet. In the Windows app for now |
| Get Reports | The reports of claims that the server sends come by themselves. Files in a folder of a computer are for the Windows app |

## Related

[held-claims.md](held-claims.md) · [claim-message.md](claim-message.md)
