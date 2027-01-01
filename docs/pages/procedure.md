# Edit Procedure

Id `procedure`, address `/procedures/{ProcNum}`, phase 3, size L: a panel beside the page that one is on, mostly the [Chart](chart.md). At its address is a page with its [attachments for the claim](#attachments-for-the-claim), from which the panel opens. Parts and words as in [ui.md](../ui.md).

Read from the Windows app at 08423b3832: `OpenPmsDental/Forms/FormProcEdit.cs` with its parts `BesideProgram`, `ClaimsMove`, `ExistingAdj`, `NoBillIns`, `NoteMerge`, `Reads` and
`Routed`; the rules in `Procedures` and `ClaimProcs`. Not read, as they are places of their own: `FormClaimProc`, `FormAdjust`, `FormPayment`, `FormReferralsPatient`, `FormMaterialsUsed`.

**Status.** Built in `web/src/modules/chart/procedure`: looking at a procedure and everything that staff change daily, with what goes out on bills and for medical insurance. What is
changed in windows of its own opens beside it: a referral, an adjustment, a payment, and the materials where the stock is counted. An estimate is shown here and changed in the Windows app until its panel is built.

| File | What |
|---|---|
| `ProcedurePanel.tsx` | The panel and its saves |
| `EntryPanel.tsx` | The same fields for a procedure that isn't entered yet |
| `FieldParts.tsx` | The fields |
| `CanadaPart.tsx` | The tab Canada |
| `FindCode.tsx` | Finds a diagnosis code or a body site in the practice's tables |
| `AttachmentsPart.tsx` | What the payers want for it, and whom its claim waits for |
| `closing.ts` | Which fields are closed, and why |
| `editing.ts` | What is sent; the day on which something is complete |
| `estimates.ts`, `useAmounts.ts` | The lines of the insurance, and what they would be with what is typed |

## Where it opens

| From | How |
|---|---|
| A row of the progress notes | Double click, Enter, or **Edit Procedure...** in its menu. A group note opens in its row. In audit mode, and for a deleted procedure, the panel for looking opens, which has all versions of the note |
| The questions before something is entered | **Edit Procedure** at each of them, in place of them. **Done** leads back, and nothing is stored before all of it is entered |
| Any other page | `openPanel("procedure", { ProcNum })` |

## What stands where

In this order, from what is changed daily to what is seldom needed:

| Part | Fields | In the old window |
|---|---|---|
| At the top | Status, on a claim or a preauthorization, locked, ortho case, in process | Words at the edge |
| Procedure | Code, tooth, surfaces, quadrant, arch, sextant or range, status, date, Date TP, amount, discount, tax, provider, clinic, diagnosis, prognosis, priority | Upper left and right; the discount under Financial, the prognosis under Misc |
| Notes | The procedure's own note with who wrote it and whether it is signed, to read. Notes are written in the group note of the visit | The same |
| Insurance | For each plan its rank, status, copay, deductible, percent, estimate, payment, write-off, notes; **Do Not Bill to Ins** | Tab Financial |
| Attachments for the Claim | What each payer wants, how far it is, whom the claim waits for; **Choose** opens them. Only where a payer wants something | None |
| Payments, Adjustments | The patient's part, each payment and each adjustment | Tab Financial. The patient's part is new |
| Billing | E-claim note, billing note, prosthesis, billing types, place of service, site, times, hiding it in the tooth chart | Below, and tab Misc |
| Medical, closed at first | Medical code, diagnosis codes, with a search in the ICD-10 table, modifiers, units, revenue code, drug with its NDC, emergency, who ordered it; the body site with `ShowFeatureEhr`. Only with `ShowFeatureMedicalInsurance` | Tab Medical |
| Canada, closed at first | The kinds of work for the claim and the two lab fees. Only in Canada | Tab Canada |
| More | Day of entry, user, first day complete: to read. **Referral** and **Materials** open beside it | In many places |

**Hidden by the practice:** diagnosis and prognosis (`EasyHideClinical`), billing types (`EasyHideMedicaid`), place and site (`EasyHidePublicHealth`), clinics (`EasyNoClinics`), the amount and
the tax without `ProcEditShowFee`.

## What is closed

`closing.ts` turns off what the window turns off, and a line at the top says why. The API decides at the save.

| When | Closed |
|---|---|
| Locked, or invalid | Everything. **Invalidate** stands under "…" |
| Completed | By permission: `ProcCompleteEdit` code, place, date, amount, provider, clinic, priority; `ProcCompleteStatusEdit` status and Delete; `ProcCompleteNote` the e-claim note; `ProcCompleteEditMisc` the rest. Each within its days |
| Existing work | Everything without `ProcExistingEdit` |
| Planned | The amount without `ProcTPEditFee` |
| On a claim or a preauthorization | Code, place, date, amount, status and Do Not Bill, until **Edit Anyway**. Code and place stay closed after that. When the claim was sent, it needs `ClaimSentEdit` or `PreAuthSentEdit` |
| Of an ortho case | Code, amount, discount and Do Not Bill |

## What it asks and saves

One request with only what was changed, its version, and the claims that it was on when it opened. What the API asks, the page asks; a No leaves the panel open.

| Button | Operation |
|---|---|
| Save, Set Complete, Lock | `saveProcedure` |
| Delete | `deleteProcedure` |
| Invalidate | `invalidateProcedure` |
| Done, for one that isn't entered yet | None: it goes with `createProcedures` |

- **Another code** can only be one for the same part of the mouth; the list has no others. The practice's fee for it comes from `previewClaimEstimates`, and when that can't be read, nothing
  is changed. **Treatment Planned** for a procedure without a fee does the same.
- **Estimates** for what is typed come from `previewClaimEstimates` a moment after the last key, with a line that says that they aren't saved.
- **Set Complete** and the status **Complete** take the day of the appointment, else today. On an appointment that is still to come it isn't possible. The button also takes the
  practice's usual place of service, and saves. The patient's site is taken over with the server after 1.0.0
  ([parity.md](../parity.md#operations-that-are-missing), C9).
- **After that** the practice's automations run: for a completed procedure, and for one that isn't billed to insurance any more. The panel closes before
  Materials Used or Attachments for the Claim opens.
- **Somebody else changed it meanwhile:** their state shows with one's own changes over it, and a line says so.

It reads `getProcedureEditData`, `getProcedureAmounts`, and the lists `Carriers` and `Sites` beside those of the Chart.

## Attachments for the Claim

What a payer wants to see with a claim is chosen for each procedure, before there is a claim (`FormProcedureAttachments`, `ProcedureAttachmentsLogic`, `ProcedureAttachmentsRows`, `ClaimAttachPictures`).
Anybody who works on it may prepare it. **Only the procedure's provider completes it, and until then a claim with this procedure is held**: so a bar at the top says whom it waits for.
Built in `web/src/modules/chart/attachments`, with the ticking of pictures from Imaging and the narrative field that Claim Attachments has too (`web/src/app/Narrative.tsx`).

| It opens | How |
|---|---|
| The alert "Complete attachments" of the work list | The page of the procedure, with **Edit Procedure** and **Chart** above it |
| Edit Procedure | **Choose**, a panel; then that one comes back |
| By itself after a completion | For the signed-in provider's own procedures that wait for them, all that were completed together in one panel, above Materials Used. Nothing is said when it can't be read: the work list has them |

| Part | What |
|---|---|
| Procedures | Those of one tooth or area, day and provider share one choice, which goes to each of them; **Separately for each procedure** parts them. Joined again only when they are the same. Those for which the payers want nothing are left out |
| What the payers want | A line for each payer, required and recommended. What is still missing, as the API says it of what is saved |
| Pictures | Under the categories that the practice has chosen for claims, or all; newest first, with day and teeth, each picture of a mount by itself. The one that the mouse or the keyboard is at shows large. While nothing is chosen, those that the API suggests are ticked; they count once they are saved. **Refresh** ticks what it suggests by then |
| Narrative | In the provider's own words, up to 2,000 characters. Nothing is written into it for them |
| **Save Draft** | `putProcedureAttachments` for each that was changed. It releases nothing. Of completed ones it opens them again, and the bar says so before |
| **Complete** | For the procedure's provider. What was changed is saved first, then `completeProcedureAttachments`; then the next ones that wait for this provider. For everybody else it is off and names the provider |

Each save goes by the version that was read. Was somebody else faster, nothing is saved and it says so: what one has chosen stays, and the next save takes the place of theirs. It reads
`getProcedureAttachments`, `listProcedures` and `getImagesToChoose`.

**The words also have to stand in Claim Note** of a claim whose payer wants a narrative: the server writes them into the claim's Narrative, and refuses to send it as long as the note hasn't them. It says so at
the claim, and somebody copies them.

**Different here:** the window asks on closing whether to keep the choice as a draft; the page asks whether to leave without saving, and Save Draft stands beside it. Quick Paste for the narrative
isn't there yet, as in the other notes.

## Where the web app differs

| | Windows app | Here |
|---|---|---|
| Another code for a quadrant, sextant or arch | The area goes back to the first one | It stays |
| Another code whose fee is less than what was paid and credited | Asks whether to go on | Doesn't ask yet ([parity.md](../parity.md#operations-that-are-missing), C8) |
| Lock, Invalidate | At once | Ask first, as neither can be taken back |
| A procedure that isn't entered yet | The window opens for each one in turn, and each is entered by itself | Beside the questions, and all are entered together |
| **Add Estimate** (`butAddEstimate_Click`) | Opens Edit Claim Procedure on the new one, and Cancel there deletes it | The plan is chosen in the window, the estimate is made at once from what is typed, and as long as the window is open it can be taken back. One that the plan had already stays as it is |
| **Add New Adj** (`butAddAdjust_Click`) | Edit Adjustment, with the procedure, its clinic and day, and the provider that stands in the window | The same, beside the window; then that one comes back. What was saved there stays, whatever becomes of the procedure's window |
| **Link Existing** (`butAddExistAdj_Click`): which ones | Those without a procedure that no payment and no payment plan holds | The same |
| An adjustment that somebody has changed since the list was read | The save is refused | It isn't linked, and the list is read again |
| A colleague saves the same procedure while one types | The save is refused | The new state shows with one's own changes over it, and a bar says so. The save goes by the version with which one began, so the API refuses it once. Then one has seen it: the next save sends only one's own changes. What both changed is named |
| The window closes without Save | An estimate and a linked adjustment stay, as they were saved by themselves. Of a new procedure only what the window made goes | The same; a new one has neither yet |
| Estimates, adjustments and referrals for one that isn't entered yet | It is stored first | Once it is entered |

## Related

[chart.md](chart.md) · [treatment-plan.md](treatment-plan.md) · [parity.md](../parity.md#chart) · [ui.md](../ui.md)
