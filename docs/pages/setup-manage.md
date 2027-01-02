# Setup of the office (`setup-manage`)

**Address** `/setup/manage/{page}` · **size** L · **phase** 6 · [parity.md](../parity.md#setup)

The windows are those of Setup > Manage, read at [OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/setup/manage`), but for the softphone, which comes with the phone itself: that
page says where it is in the Windows app.

## Automation (`automation`)

`FormAutomation`, `FormAutomationEdit`, `FormAutomationConditionEdit`.

| | Rule |
|---|---|
| A rule | One trigger and one action. Triggers and actions have their old names |
| Actions | Those that the trigger can have: SetApptASAP and SetApptType with a new appointment, PrintRxInstruction with a prescription |
| What an action needs | A commlog type, a message, a sheet of the right kind, an appointment type or a patient status. Only that field shows |
| Procedure codes | With ProcedureComplete and ProcSchedule. At least one, and each has to exist |
| Conditions | All of them have to hold. A condition shows what its field can be compared with; Procedure Clinic Differs and Carriers Match go with one trigger each |
| Saving | The rule and its conditions at once. When a colleague changed it meanwhile, that is said and nothing is written |

**Permission:** Setup. Without it one can read them.

**Operations:** `getReferenceData`, `getAutomationWhole`, `saveAutomation`, `deleteAutomation`.

## E-mail (`e-mail`)

`FormEmailAddresses`, `FormEmailAddressEdit`, `FormEmailCertRegister`, `FormEmailTemplateEdit`, `FormEmailAutographEdit`,
`FrmEmailMasterTemplate`. The parts are in the address: `?view=templates`, `autographs`, `master`.

The form of one address also opens as a panel from other modules: `openPanel("email-address", { EmailAddressNum })`, or `{ UserNum }` for a new one of that user. My settings uses it for a person's own address (File > User Email Address). Without Setup one changes only one's own there, when the server lists `OwnAddressChecked`, and looks at any other ([me.md](me.md#ones-own-e-mail-address)).

| | Rule |
|---|---|
| Addresses | Each user name once, and one address for a user. Those of single users show with Security Admin only. The default and the WebMail Notify address can't be those of a single user, and can't be deleted, nor one that a clinic uses |
| Password | Typed new, never shown. The server keeps it. With a change of the address it goes in the same save, as the server wants it anew for another mail server; alone it is saved by itself |
| Gmail, Microsoft 365 | A sign-in at the mail service, for an address that is saved. Where the service gives a code, one types it there and the page waits. Otherwise the browser ends at a page that it can't reach, and one puts the address of that page here, as no program of this computer listens for it |
| Another user name or kind | Forgets what is stored; that is asked first |
| Certificate | For Direct. The file is checked first. Before one says yes it stands there what is imported, what it replaces and what isn't imported and why: of each certificate its name, who issued it, for what and until when it is valid, and its thumbprint (`EmailCertificateWindow.DescribeImport`). Who may send emails also sees whether a trust anchor of the practice trusts the address |
| Trust anchors | Those that the practice has, and a new one from a file, shown in the same way before one trusts it |
| Templates | A description, and a subject or a body. A field in brackets goes where one wrote last. Files are attached at once and belong to the template when it is saved |
| Autographs | A description and a text, and the address under whose emails it is put |
| Master Template | The HTML around every formatted email, with `@@@body@@@` in it |

**Permission:** Setup; autographs and files also Send Email.

**Operations:** `getEmailAddress`, `createEmailAddress`, `updateEmailAddress`, `deleteEmailAddress`, `setEmailAddressPassword`,
`startEmailAddressSignIn`, `completeEmailAddressSignIn`, `getEmailAddressSignIn`, `signOutEmailAddress`, `listEmailAddressCertificates`,
`importEmailAddressCertificate`, `listEmailTrustAnchors`, `importEmailTrustAnchor`, `checkEmailTrust`, `getEmailTemplate`, `createEmailTemplate`, `updateEmailTemplate`,
`deleteEmailTemplate`, `listEmailAttaches`, `uploadEmailAttach`, `createEmailAttach`, `deleteEmailAttach`, `getEmailAttachFile`,
`getEmailAutograph`, `createEmailAutograph`, `updateEmailAutograph`, `deleteEmailAutograph`, `savePreferences`.

A formatted template is written with the [editor of the e-mails](email-compose.md#formatted-text): its tools, and below the text what becomes of it, within the Master Template unless it is HTML of its own. A mark without its
end, or a table that is still open, isn't saved. Who may only look sees what it becomes.

## Messaging (`messaging`) and Messaging Buttons (`messaging-buttons`)

`FormMessagingSetup`, `FormSigElementDefEdit`, `FormRecordAudio`, `FormMessagingButSetup`, `FormSigButDefEdit`.

| | Rule |
|---|---|
| Users, extras, messages | What a message can be made of, each list in its own order, dragged. Each has a text, and may have a light row with its color, and a sound |
| Sound | A WAV file: imported, or recorded here for up to 30 seconds. The browser asks whether the page may use the microphone |
| Buttons | 40 places for all computers; they may stay empty. A computer's own button covers that of all in its place |
| One of all, opened at a computer | Becomes the computer's own, and the one of all stays |
| Moving | By dragging; only the buttons of the computer that is chosen move |

**Permission:** Setup.

**Operations:** `getSigElementDef`, `createSigElementDef`, `updateSigElementDef`, `deleteSigElementDef`, `reorderSigElementDefs`,
`getSigButDef`, `createSigButDef`, `updateSigButDef`, `deleteSigButDef`, `reorderSigButDefs`.

## Time Cards (`time-cards`)

`FormTimeCardSetup`, `FormPayPeriodEdit`, `FormPayPeriodManager`, `FormTimeCardRuleEdit`.

| | Rule |
|---|---|
| Choices | Changed on the page and saved together. The ADP Company Code has two or three letters or digits |
| Pay Periods | Those of the last 6 months and later; the older ones on demand. The one of today is marked |
| One period | Start, end and paycheck, in this order. No day is in two periods |
| Delete Selected | Not one that is over, and not when a time on the clock would be left without a period. One by itself can be deleted |
| Generate Many | By weeks, every 2 weeks, monthly or twice a month; the paychecks on a day of the week, or so many days after, around weekends if one likes. They show first, each can be changed or left out, and all are saved with the choices they were made with |
| Rules | For everybody or for some; each of several people gets a rule. At least one thing has to be in it. Hours a day don't go together with times of the day: where both are there, a line says for whom. With clinics, who is offered goes by the clinic one works in (`Employees.GetEmpsForClinic`), and a rule's own employee is always among them. **Before 6 AM** and **After 5 PM** fill in Rate 2. Several are deleted with one question |

**Permission:** Setup; for periods and rules Edit All Time Cards is enough too.

**Operations:** `savePreferences`, `getPayPeriod`, `createPayPeriod`, `updatePayPeriod`, `deletePayPeriod`, `createPayPeriods`,
`deletePayPeriods`, `getTimeCardRule`, `createTimeCardRules`, `updateTimeCardRule`, `deleteTimeCardRule`,
`deleteTimeCardRules`.

The old window couldn't be closed while the rules didn't go together. Here it is only said, all the time.

## Tasks (`tasks`)

`FormTaskPreferences`, `FormTaskInboxSetup`. The choices for all, and beside them each user's inbox: a task list of the first row that
isn't archived, dated or repeating. An inbox is saved when it is chosen. Where the tasks are docked is each person's own choice.

**Operations:** `savePreferences`, `getTaskListTree`, `setUserodInboxes`. **Permission:** Setup.

## Inventory (`inventory`)

`FormInventorySetup`, `FormSupplyProcCodes`. Whether stock is tracked, how early an expiry is said, and which materials a procedure code
usually uses, each with a quantity above 0. The materials of a code are saved as a whole; without any the code leaves the list.

**Operations:** `savePreferences`, `listSupplyProcCodes`, `replaceSupplyProcCodes`, `listSupplies`. **Permission:** Setup.

## Reports (`reports`)

`FormReportSetup`. The names, the order within a category, the favorites and the hidden ones; each change counts at once. A favorite isn't
hidden. With Security Admin also which reports a user group may run, one by one, all or none; all means those that come later too. The
choices for reports are under **Misc Settings** (`?view=misc`).

**Operations:** `getAllDisplayReports`, `setDisplayReports`, `listGroupPermissions`, `setItemPermissions`, `savePreferences`.

A separate server for reports is set up where the server runs, not here.
