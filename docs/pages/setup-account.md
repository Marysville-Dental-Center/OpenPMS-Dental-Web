# Setup of accounts (`setup-account`)

**Address** `/setup/account/{Page}` · the place has size M and **phase** 6 · [parity.md](../parity.md#setup)

**Status.** 2027-01-01. Built: Allocations, Default CC Procedures, Pay Plan Templates, Dunning Messages and Electronic Billing. [Billing Defaults](billing.md#billing-defaults) with Statement Send Setup stand on the Billing List, and the entry here leads there.
How a page of settings works: [Setup](setup.md).

## Allocations

`FormAllocationsSetup`. Three buttons fill in most of it at once: Rigorous Line Item, Default, Simple. Unearned Income stays as it is, and nothing counts before Save.

| | Rule | Read in |
|---|---|---|
| Prepayments for treatment planned procedures | Turned off, they aren't non-refundable either | `FormAllocationsSetup:170` |
| Claim specific income transfers | When necessary, never, or only if Paysplits is Rigorous. The window has a box with three states for it | `FormAllocationsSetup:95` |

## Default CC Procedures

`FormDefaultCCProcs`. **Sync Procs** puts the procedures that stand on the page, saved or not, on the cards that are there. The page asks first.

## Pay Plan Templates

`FormPayPlanTemplates`, `FormPayPlanTemplateEdit`. A name, and either a payment amount or a number of payments. Interest can be delayed only where there is some. None is deleted, only hidden.

## Dunning Messages

`FormDunningSetup`, `FormDunningEdit`.

| | Rule | Read in |
|---|---|---|
| One | One of the messages has to be there. Days in Adv counts only with an age | `FormDunningEdit:170` |
| E-mail | Takes the place of that of Billing Defaults. HTML is written with the [editor of the e-mails](email-compose.md#formatted-text) and its preview, is read as for the message that goes out, and what can't become one is said with its line | `BillingEmailHtml.GetBodyError` |
| Clinic | One, none, or all of them. Somebody who is limited to clinics sees theirs, and those for all | `FormDunningSetup:40` |

## Electronic Billing

`FormEbillSetup`. What the way of sending doesn't use can't be changed.

| | Rule | Read in |
|---|---|---|
| Output Path | Each way has its own, and needs one | `EbillSettings` |
| Account and addresses | For the practice and for each clinic, saved by themselves. A clinic without an account number of its own has the practice's | `FormEbillSetup:280` |
| Sign-in | User name and password together. The server keeps them and never shows them | `setEbillCredentials` |
| URL Override | Another server than before gets the stored sign-ins only when each is typed once more; they go with that save (`EbillSignIns`), and without them nothing is saved | `FormEbillSetup.AskSignIns` |

**Operations:** `savePreferences`, `setDefaultCardProcedures`, `listPayPlanTemplates`, `getPayPlanTemplate`, `createPayPlanTemplate`, `updatePayPlanTemplate`, `listDunnings`, `getDunning`, `createDunning`, `updateDunning`, `deleteDunning`, `listEbills`, `getEbill`, `createEbill`, `updateEbill`, `setEbillCredentials`.
**Permission:** `Setup`; for the settings of Electronic Billing `Billing`, as they are opened from the Billing List in the Windows app.

## What is missing

| What | Why |
|---|---|
| Whether the output folder is there | The page can't look into folders of another computer |
| Card processors | On their own page, Setup > Cards |
