# Alerts (`alerts`)

**Address** `/alerts`, with `?tab=claims`, `patients`, `setup` or `system`, `mine=1`, and `alert=` for one that opens at once · **size** M · **phase** 2 ·
[parity.md](../parity.md#shell)

The program's alerts and the workflow's in one list, and the newest of them at the bell. The window is `FormAlerts`, with its rules in `AlertList`, `AlertLines` and `RecordNameText`, and
with what the main window does for it (`FormOpenDental.menuItemAlerts_Click`, `OpenWorkflowAlert`).

**Status.** 2027-01-01. Built, with tests, in `web/src/modules/manage/alerts`, but for what stands under [What is missing](#what-is-missing).

## Two kinds

| | The program's | The workflow's |
|---|---|---|
| Who sees it | Whoever subscribes to its category, or whom it is for. The API decides | Everybody, or whom it is for. The API decides (`ForCaller`) |
| New | Until this person has read it | While it is open, for everybody |
| Done with it | **Mark Read**, for this person; **Delete**, for all users, after a question and where the alert allows it | **Acknowledge**: it stays in the list. **Resolve**: it is closed. Both with a note, and for everybody |
| Who may | Everybody | Workflow Setup. Whom an alert is for may acknowledge it without |
| By itself | | Most are resolved when their cause is gone. A maintenance reminder and a stock alert only so |

## Where each rule is

| What | Rule | Code |
|---|---|---|
| The same twice | Alerts that say the same are one line. It is read when all of them are, and they are read and deleted together | `alerts.ts` |
| The order | What is new first, and in each half the latest. The Windows app has the program's first and then the workflow's | `alerts.ts` |
| The five parts | By the page that Open leads to; what opens nothing is under Jobs and system. Each counts what is new | `target.ts` |
| Mine | What waits for this user, or for the provider whom they are | `alerts.ts` |
| Open | Leads to what the alert speaks of: by its action, its code, its resource, its run, its job, in this order. The program's own is read with that; online payments only by who may take them in. The page says which permission it needs | `target.ts`, `useAlerts.ts` |
| The clinic | With clinics one chooses whose alerts are shown beside those for every clinic and for oneself. Somebody who is limited to clinics begins with their first one, also at the bell | `useAlerts.ts` |
| Names | "claim 4471" stands there by its name, and opens with a click in the details. What one may not know keeps its number | `names.ts` |
| View Details | All that it says, when and how often, who acknowledged it and with which note, and the numbers for support | `AlertPanel.tsx` |
| Several at once | **Acknowledge** deletes the program's that can be deleted, after the question, marks the others as read, and acknowledges the workflow's with one note | `useAlerts.ts` |
| Mark all as read | New. The program's, for this person. The workflow's stay, as acknowledging counts for everybody, and that is said | `useAlerts.ts` |
| A lost answer | The page is closed until an answer is there, and only the very same can go again | `SettlePanel.tsx` |
| One half can't be read | The other is there, and a bar says what lacks | `useAlerts.ts` |
| At the bell | `inside/alert-list.tsx`: the eight newest. `over/alerts.tsx` says the number, as "Alerts (4)" did: what one hasn't read, and what is open | `AlertList.tsx` |

**Operations:** `getMyAlertItems`, `markAlertItemsRead`, `deleteAlertItems`, `listWorkflowAlerts`, `acknowledgeWorkflowAlert`, `resolveWorkflowAlert`, `getRecordNames`.

## What is missing

| What | Why |
|---|---|
| Windows that aren't pages yet | Open leads to the page that says where it is in the Windows app. A delivery, a mailing and a payer's site open the list that they are in |
| Windows of services that Open PMS doesn't have | They opened nothing in the Windows app either. The button says so |
| The notice that this computer's program is old | The page says itself when a new version is ready |
