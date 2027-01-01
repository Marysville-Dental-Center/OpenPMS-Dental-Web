# Manage (`manage`)

**Address** `/manage` · **size** M · **phase** 1, complete in 6 · [parity.md](../parity.md#manage)

The office's daily work in one place. In the Windows app it is the Manage module (`ControlManage`) with its groups Daily, Time Clock and Messaging.

**Status.** 2027-01-01. Built in `web/src/modules/manage`: the ways to the daily pages, the [time clock](time-clock.md) of all employees, and [messages](messages.md). Not yet: what stands under
[What is missing](#what-is-missing).

## Daily

Each button is a link, by its old name. What isn't in the web app yet has the mark "Windows app" and leads to the page that says where it is there.

| Button | Place | There only when |
|---|---|---|
| Send Claims, Batch Ins, Billing, Deposits, ERAs | `claims-send`, `insurance-payments`, `billing`, `deposits`, `eras` | |
| Supply Inventory, Maintenance, Backup, Accounting, Workflow | `supplies`, `maintenance`, `backup`, `accounting`, `workflow` | |
| Tasks, Emails | `tasks`, `email` | |
| Collections | `collections` | The program link Transworld is on |
| Import Ins Plans | `plan-import` | Public Health isn't hidden (`EasyHidePublicHealth`) |
| Daycare, Daycare Check-In | None: left out of both programs ([decisions.md](../decisions.md#23-the-rarely-used-areas)) | |

The Windows app asks for the permission at the button; here the page asks for it and names it. What it does besides is done by the pages: whether Billing opens the list or the
choices first, whether the connection for Collections works, and the entry in the audit trail.

## Time Clock

[time-clock.md](time-clock.md). **Manage Time Cards** needs `TimecardsEditAll`.

## Messaging

Two cards, Messaging and Message History: [messages.md](messages.md).

## What is missing

| What | Why |
|---|---|
| Numbers at the buttons | New, drawn in the design: how much waits behind each. The Windows app has none, and no read has them together |
