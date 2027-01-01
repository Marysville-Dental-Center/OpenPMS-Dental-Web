# Edit Procedure

Id `procedure`, address `/procedures/{ProcNum}`, phase 3, size L: a panel beside the page that one is on, mostly the [Chart](chart.md). Parts and words as in [ui.md](../ui.md).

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
- **After that** the practice's automations run: for a completed procedure, and for one that isn't billed to insurance any more.
- **Somebody else changed it meanwhile:** their state shows with one's own changes over it, and a line says so.

It reads `getProcedureEditData`, `getProcedureAmounts`, and the lists `Carriers` and `Sites` beside those of the Chart.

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
