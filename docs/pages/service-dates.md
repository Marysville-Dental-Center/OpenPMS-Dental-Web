# Service Date View Window (`service-dates`)

**Address** `/patients/{PatNum}/service-dates`, for the whole family with `?family=1` · **size** S · **phase** 5 · [parity.md](../parity.md#account) · the window
Service Date View (`FormRpServiceDateView`), read at [OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) 87620d5e0d, version 1.0.4.

**Status.** Built (`web/src/modules/service-dates`, its paper in `crates/web-server/src/papers/service_dates.rs`), with tests.

The account by date of service, beside the account itself: each day with its procedures, below each what was paid on it, and the day's total. The rules for the rows are those of
[Account, 1.7](account.md#17-service-date-view); both pages have them from `web/src/app/service-dates.ts`. It opens in a tab of its own, from **Service Date View Window** under Statement and in the
ledger's right click.

## What it shows

| | Rule | Read in |
|---|---|---|
| Whose | The patient of the address, alone or with the whole family. Here one changes that on the page; the window followed what was chosen in Account. It stays with its patient when another one is opened in Account's tab | `FormRpServiceDateView.SetPatient` |
| Rows | The part `ServiceDateView` of `getAccountModule`: rows, order and all amounts. The page adds the heading "Unallocated Trans" before what belongs to no procedure | `ServiceDateViewGrid.GetReferenceText` |
| All days | Also those that are settled. Account folds them | `FormRpServiceDateView.DrawRows` |
| Columns | The display fields of the category `AccountModuleServiceDateView`, Clinic only with clinics | `ServiceDateViewGrid.GetDisplayFields` |
| At first | The end of the list, as in Account. The window began at the top | |
| Show detailed view | InsBal and AcctBal stand at each procedure too, not only at the totals. On until somebody turns it off; remembered for each person, the same choice as "Service Date View details" in Account | `FormRpServiceDateView.checkDetailedView_Click` |

**Live:** what somebody else enters in the account shows by itself. **Refresh** under "…" reads it again at once.

## What it does

| | Rule | Read in |
|---|---|---|
| Print | [The paper](../web-server.md#papers) in the viewer beside the page, and from there to the printer: letter size, lying across, "Service Date View", the patient's name ("Entire Family: " before it for the family), the day, then the list with the heads of its columns on each page. Totals are bold. Without entries the button says so ("Grid is empty." in the window) | `FormRpServiceDateView.butPrint_Click`, `FormRpServiceDateView.pd_PrintPage` |
| Save PDF to Images | The same paper, filed for the patient in the first image category that is used for statements (`S`). Without such a category: "No image category set for Statements." Then "PDF saved successfully." It is called "ServiceDateView", the document's number and the day | `FormRpServiceDateView.butSavePDFToImages_Click` |
| Setup Columns | Under "…", with the permission Setup: [Display Fields](display-fields.md) of this category | `FormRpServiceDateView.butSetupColumns_Click` |

**When no answer comes** to Save PDF to Images, nobody knows whether the PDF is there. The page is closed by a question, and **Save again** sends the very same step with its key: there is one
document, however often an answer is lost. A file that was stored and whose record was refused is taken back.

**On paper stands what is stored now**, which is what the page shows: both read the same part of the same operation.

**Operations**

| Operation | For | Permission |
|---|---|---|
| `getAccountModule` | Opening the patient, and the rows: `Entries` `false`, `Parts` `ServiceDateView`. The web server reads it once more for the paper, which is no second opening | `AccountModule` |
| `getReferenceData` | For the paper: columns, providers, clinics, the numbering of teeth. The page has the practice's lists already | |
| `setUserOdPrefs` | Show detailed view: `AcctProcBreakdown` with `Fkey` 1 | |
| `logPrinting` | `Kind` `ServiceDateView` | |
| `uploadDocumentFile`, `createDocument` | The PDF, with `Origin` `ServiceDateView` | `AccountModule` |
| `discardDocumentFile` | Takes back a file that was not recorded | |
