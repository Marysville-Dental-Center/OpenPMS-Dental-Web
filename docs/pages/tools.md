# Tools (`tools`)

**Address** `/tools`, and a word for each job: `/tools/patient-status-setter` · **size** M · **phase** 6 · [parity.md](../parity.md#tools)

The menu Tools as a page, and the small jobs on the whole practice. The windows are `FormPatientStatusTool`, `FormProcLockTool`, `FormTelephone`, `FrmPayPlansClose`, `FormSubscriberMove`,
`FormFamilyBalancer` and `FrmFamilyBalancerSetup`.

**Status.** 2027-01-01. Built, but for what stands at the end.

## The first page

It has every entry of the old menu: what belongs here, by what one does (look up, merge, jobs, server); what is **somewhere else now**, with its new place; and what is **no longer needed**, with the reason.
The entries come from the tables of [parity.md](../parity.md#every-menu-entry-old-and-new), so a new one shows by itself. A filter looks in the names and the new places.

At the left of each page of the Tools stand the others.

## The jobs

| Job | What it does | What is checked and asked | Permission | Operations |
|---|---|---|---|---|
| `patient-status-setter` | Lists patients of a status who had no planned procedures, completed procedures or appointments since a day, two years ago at first. Those who are marked get another status | One of the three at least. Deleted is no status to change to. Who can't be changed is named with the reason | `SecurityAdmin` | `listPatientsForStatus`, `setPatientStatuses` |
| `procedure-lock-tool` | Locks all completed procedures and group notes between two days, at first the last three. EC and EO stay open, whatever the window's label says | The order of the days. More than 7 days need `SecurityAdmin`. It can't be taken back, so it is asked | `Setup` | `listProcedures`, `lockProcedures` |
| `telephone-numbers` | Gives the phone numbers of patients, emergency contacts and carriers the form (###)###-####. Only whole numbers are changed. Open with a server that lists `WholeNumbersOnly` | That it is meant for the United States | `Setup` | `reformatPhoneNumbers` |
| `close-payment-plans` | Closes all payment plans that are paid off and have no future charges; old plans and insurance plans on request | Plans that somebody is saving at the moment are counted and left | `Setup` | `closePaidPayPlans` |
| `move-subscribers` | Everybody of one insurance plan gets another one | Two plans, not the same. What isn't copied, and when the last good backup was. Everybody gets a new subscription. Open with a server that lists `NewSubscriptions` | `InsPlanChangeSubsc` | `listInsPlansShown`, `getBackupStatus`, `moveInsPlanSubscribers`, `getInsPlanMoveRun` |
| `family-balancer` | Income transfers (Rigorous, FIFO), Recreate Splits, Insurance Overpayments, for every family, the changed ones, or one (`?patient=`) | The dates of each tool; that it also runs by itself; an As of Date before the transfer date; a backup before transfers are deleted. An income transfer stands under the guarantor's clinic, as the window names none. Insurance Overpayments leaves a claim as it is, with the words of the window, when more is written off than its fees still have room for; it is put right in the claim | `SecurityAdmin`, and `PaymentCreate` for the transfer date | `runFamilyBalancer`, `getBillingChargeRun`, `cancelWorkflowRun`, `getBackupStatus`, `logStepWithoutBackup` |

- **What the server does by itself for a while** (moving subscribers, the balancer) has a number in the address. Who leaves and comes back sees how far it is. The balancer can be stopped between two families.
- **How much there is to do** stands in the question wherever the server can say it before: the completed procedures of the days to lock, the subscribers of a plan, the patients who are marked. Of the phone numbers and the
  payment plans nobody can say it, so the question says that, and the number comes afterwards.
- **When an answer is lost** nothing is done again by itself. The page says what to look at.
- **Many patients at once** go to the server 100 at a time, and the page says how many are changed so far.
- **Log** of the balancer writes the server's lines into a file, unchanged.
- **Delete All Transfers** of the balancer, in its tools and in its automation, is there with a server that lists `TransfersChecked` on `/workflow/billingcharges/FamilyBalancer`. What is on already can always be turned off.
- **Configure Automation** of the balancer opens a panel: Enabled, Time to Run, FIFO or Rigorous, the families that were changed since the last run or some days before today (0 to 255), Delete All Transfers. It needs
  `Setup` as well. Save sends what was changed (`savePreferences`), each with the value that the panel began with: when a colleague has changed one meanwhile, nothing is saved, and the page says so. When deleting
  is new, a question says at what time the transfers of which families go. It isn't there for a single family.

## Differs from the windows, on purpose

| What | Why |
|---|---|
| The lock and the phone numbers are asked before | One press would change records of the whole practice |
| Who leaves a running job isn't asked whether to stop it | It is shown again at the same address, with **Stop** |
| A canceled move of subscribers isn't entered in the audit trail | Nothing happened |

## What is missing

| What | Why |
|---|---|
| **View** of a plan in Move Subscribers | The page of an insurance plan isn't built yet |
| The button that opens the balancer for one family | It belongs to the Account; the address takes the patient |
