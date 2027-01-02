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
| Filters | Clinics, one or several, each with how many wait (at first the one worked in, at the headquarters "Unassigned"), custom tracking (when there are any), carrier, provider, code: a part of the word is enough | `FormClaimsSend:178`, `:492` |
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
| Print List | The history as it stands, across the paper: the days, the kinds and the patient looked for stand above, and that there are older ones when not all were read. The audit trail has it first | `FormClaimsSend:1476` |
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
| The history | `getClaimHistory`, `undoClaimSends`, `logPrinting` |

## The page

- Two views: **Waiting to Send** and **History**. Under the first stands the last week in one line: sent, accepted, no answer yet, rejected.
- The button says how many go. What misses something isn't counted.
- One batch is of one clinic, one clearinghouse and one kind of claim. The page makes the batches itself and sends them one after the other, so
  nobody has to filter for it. It stops at the first one that isn't taken; what went before stays sent.
- The problems stand in a panel at the right, beside the list: **Send 4, with the warning**, **Send only the 3**, **Close**.
- An answer that was lost is never followed by a second send. The page says so, and the history shows what went.
- Beside Send stands **Validate Claims**. **Print**, **Labels**, **Blank Form**, **Claims held**, **Outstanding Claims**, **Procs Not Billed** and
  **Refresh** are under `…`. In the history **Print List** stands there, and **Outstanding Claims** and **Refresh** under `…`.
- **Blank Form** shows the practice's default claim form with nothing filled in, and prints it (`FormClaimsSend:toolBarButBlank_Click`): only the form's own picture ([Papers](../web-server.md#papers)). Of a form that is bought printed there is none, so its
  paper is empty, as in the Windows app; the panel says so. Without a default form the page says where to set one. The audit trail gets `BlankClaim`.
- On a small screen what a claim lacks stays in view. How it is sent is in the menu of a column's head.

**Import Report File**, under `…`, is for a practice whose claims go out through a clearinghouse of its own (`FormClaimReports`):

- One chooses the clearinghouse, at first the one for dental claims, and a file. The panel says what the file is, by what is in it: ERA (835), claim status (277),
  acknowledgment (997, 999, TA1), another X12 file, or a text. Nothing goes out before Import. What is empty, no text, or larger than 15 MB is refused at once. Where an X12 file lacks its last line (IEA), the panel says that part of it may be missing.
- The server reads the file, files it, and matches it with the claims (`importLegacyReport`). Where the practice posts ERAs fully automatically, it posts them at once.
  The panel says for each file what came of it, with the way to the ERA.
- The same X12 file again makes nothing and posts nothing: the server knows it, and the panel says so, also when its ERA was deleted since. A text is filed each time.
- Off where the server sends the claims, as it fetches their reports by itself, and where the Windows app keeps the claims.
- The file's text goes to the server and nowhere else; its name stays in the panel.

**Keys:** arrows move, Space marks, Enter opens the claim, `/` goes to the filter.

**Used** daily: send, correct, look at what was rejected. Weekly: paper. Hardly: undo, delete, labels.

**Tablet:** patient, carrier, state, date. **Phone:** looking only.

## What is missing

| What | Why |
|---|---|
| Choosing another clearinghouse for a send | The server sends each claim through the one that is set for its payer |
| Sending where the Windows app sends the claims itself | The button says so; the claims are sent there |
| The warning that attachments are set to go by mail though the payer takes them electronically | With the server after 1.0.0 |
| A report file that isn't whole | With the next server (feature `IncompleteReports`) it is refused, and the panel says what is missing and asks whether to show it all the same: then it is marked as incomplete and never posted by itself. An earlier server takes it; there the panel warns where the last line is missing |
| A file whose ERA was deleted, once more | With the next server. Until then the panel says that the same file can't bring it back |
| Fetching reports from a clearinghouse of the practice's own (Retrieve), and a folder with many files | The Windows app connects to it, and goes through its report folder. Single files can be imported here |

## Related

[held-claims.md](held-claims.md) · [claim-message.md](claim-message.md)
