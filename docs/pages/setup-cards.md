# Card processors (`setup-cards`)

**Address** `/setup/cards?link={ProgramNum}` · **size** L · **phase** 5 · [parity.md](../parity.md#setup)

The windows are `FormXchargeSetup`, `FormPayConnectSetup`, `FormPaySimpleSetup`, `FormEdgeExpressSetup`, `FormGlobalPaymentsV2Setup`,
`FormCareCreditSetup` and `FormPayTerminalEdit`, read at
[OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/setup/cards`). Nothing of it has been tried against a real card company or CareCredit from here.

| | Rule |
|---|---|
| The list | All processors that the program has, and which are on. The settings of one stand below it |
| By clinic | A clinic without a setting of its own shows the practice's. A clinic whose account is the practice's gets a new account as well |
| For all clinics | A user who is limited to clinics may turn a processor on, but not off, and sees the practice-wide keys, sandbox and test gateway without changing them. Checking ACH statuses every hour, CareCredit's patient fields and its merchant numbers by provider are open to them, as in the Windows app |
| Keys and passwords | Never shown: only whether one is saved. Left blank, it stays; taking it away is a button of its own |
| Turning one on | It needs its account and its payment types. Of X-Charge, Global Payments V1 and V2 only one can be on |
| Online payments | Only one processor takes them for a clinic. Turning them on asks, and turns them off at the other |
| PayConnect | Its default processing method has to be chosen. A clinic that still has its first version gets the second with the next save |
| Test connection | With what is typed, or what is saved. Nothing is charged |
| PaySimple | **Check ACH statuses now**, and the **Webhook subscriptions** of the clinic's account, which can be removed one by one, each after a question |
| CareCredit | Its connection and the times of its batch are in Program Links, where the server tests them. The patient fields are those of CareCredit's own kinds. A merchant number with an "x" before it has been closed |
| Terminals | Of the clinic and the processor. Some can be fetched from the processor, some be tried |

**Permissions:** Setup, and Manage High Security Program Properties for keys and passwords.

**Operations:** `getProgramWhole`, `saveProgramLink`, `testSystemProgramLink`, `checkPaySimpleAchPayments`, `listPaySimpleWebhooks`, `deletePaySimpleWebhook`, `listPayTerminals`, `getPayTerminal`, `createPayTerminal`,
`updatePayTerminal`, `deletePayTerminal`, `listCardTerminals`, `checkCardTerminal`.

## Not here

- PaySimple's online payments: the Windows app hides them too.
- PayConnect's Error Log: a file of the Windows app on its computer.
- The path of X-Charge's own program, which belongs to a Windows computer.
- CareCredit's promotions (the button **Manage**), a page of CareCredit's own: in the Windows app.
- The procedures allowed for recurring charges are in Setup > Account.
