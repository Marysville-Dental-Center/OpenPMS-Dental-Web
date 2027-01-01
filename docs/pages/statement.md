# Statement (`statement`)

**Address** none: a panel beside the account, for a statement (`StatementNum`) or a new one of a patient with every option (`PatNum`) · **size** M · the window Statement (`FormStatementOptions`), with Limited Statement Select (`FormLimitedStatementSelect`) as a panel of its own. Receipts, walkouts and invoices are statements too.

**Status.** 2027-01-01. Built (`web/src/modules/account/statements`), against made-up answers; not yet tried with the API's trial server. What is missing is under [Left out](#left-out).

## Where it opens

| From | What happens |
|---|---|
| Account, **Statement** and its menu | The statement is made as [2.3 of the account](account.md#23-each-action-in-its-order) says. Statement, Walkout, Receipt and Email are drawn and filed at once; then the panel shows it |
| Account, a statement by double click or Enter | As it is stored |
| **Limited (Custom)** | First Limited Statement Select: From, To, Patient or Family, the four kinds of entries, All, Today, None. What belongs to an entry is ticked with it, as in the account. What was selected there is ticked already, else the patient's procedures of today. OK makes the statement |
| Another module | `openPanel("statement", …)` with the inputs above |

## What it shows

At the left the statement as the API draws it (`getStatementPdf`), at the right its options; in a narrow panel one below the other. The picture is that of the saved statement: what is changed shows in it after Save, and the panel says so.

| Field | Rules |
|---|---|
| **Mode** | Mail, In Person, Email, Electronic |
| **Start Date**, **End Date** | Today, Last 45 Days, Last 90 Days and All Dates fill in both, and take away **All transactions since zero or negative balance**. With that box both stand still, and the API works out the first day each time the statement is saved (`IsSinceBalZero`) |
| **Receipt**; on an invoice **Invoice Copy** | |
| **Hide payment options**, **Service Date View** | |
| **Single patient only**, **Intermingle family** | One takes the other away |
| **Include last name**, **Exclude transfers** | Only for drawing; the statement doesn't keep them. With an archived copy they stand still |
| **Note**, **Bold Note** | |
| **Date**, **Sent** | A date is required: "Please enter a Date." |

## What it does

| Action | |
|---|---|
| **Save** | Sends only what was changed, and files a copy of a statement that has none. One that was sent and has an archived copy asks first: "Warning. This will immediately delete the archived copy of the statement. Continue anyway?" Then the copy goes, the change is saved, and a new copy is made |
| **Print** | In the viewer. It notes the print, files the copy of the statement as it is now, and only then marks it as sent. One that was sent before, and an invoice, keep their copy. Not while something is unsaved |
| **E-mail** | Needs `EmailSend`. The message as the API would send it; To, Subject and Text can be changed. Send files its PDF, sends it along, and then marks the statement as sent; one that is refused stays unsent. It is sent once: without an answer the page says so and doesn't send it again |
| **Delete** | Asks. What can't be deleted is named |
| Closing | One that was made just now and was neither saved, printed nor sent is taken back (`deleteStatements` with `Documents` `Cancelled`): that goes for Invoice, Limited, Limited (Custom), More Options and Email. Statement, Walkout and Receipt stay, as in the Windows app. An e-mail without an answer keeps its statement, as it may have gone |

A statement whose PDF can't be drawn when it is made is taken back, and the panel says why. When somebody else has changed it meanwhile, what was typed stays, and one saves again.

## Operations

| | |
|---|---|
| Read | `getStatementEdit`, `getStatementPdf`, `previewStatementEmail`, `getAccountModule` for Select |
| Save | `createStatement`, `createStatementInvoice`, `createLimitedStatement`; `createStatementDocument`, `deleteStatementDocument`; `updateStatement` with `If-Match`; `deleteStatements`; `sendEmailMessage`; `logPrinting` with `Previewed`, as no page learns whether paper came out |

All but the e-mail's need `AccountModule`; the API decides.

## Left out

| | Why |
|---|---|
| An invoice with nothing selected, where the guarantor has super billing | It is one of the super family, with its own choice of entries (`listInvoiceChoices`). Comes later; the menu says so. With entries selected it works |
| The super family in Limited Statement Select | Comes with that |
| Service Date View Window | [A page of its own](service-dates.md). The account itself has the [Service Date View](account.md#17-service-date-view) |
| An e-mail whose text has formatting of its own (`HtmlType` `Html`) | The page would have to make a page out of the practice's own markup. Until then from the Windows app; the page says so |

## Related

[Account](account.md), [Payment](payment.md), [Billing](billing.md)
