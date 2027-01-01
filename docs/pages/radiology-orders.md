# Radiology orders to approve (`radiology-orders`)

**Address** `/chart/radiology-orders` · **size** S · [parity.md](../parity.md#chart) · the window Radiology Order List (`FormRadOrderList`), read at
[OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Built (`web/src/modules/chart/radiology`), with its tests, and tried with the API's trial server: some and all
approved, an approval without an answer, a second window, a person without the permission and one who is no provider.

The radiology orders of all patients that wait for the provider who is signed in: treatment planned procedures of theirs with a radiology code, on scheduled appointments of today or later, that no provider has
entered as an order. Which these are says the API; the page adds nothing and leaves nothing out.

| | Rule | Read in |
|---|---|---|
| Columns | Date of the appointment, Name, Code, Abbr, Description; by the time of the appointment. The heads sort | `FormRadOrderList.FillGrid` |
| Selected | **Approve Selected**: without a question, unless one of them has become another order since it was selected. Nothing selected: the button says so | `FormRadOrderList.butSelected_Click` |
| All | **Approve All** asks first. Exactly the orders that the list shows are approved | `FormRadOrderList.butAll_Click` |
| See Chart, See Family | In the row's menu, with the permission of that module. A double click or Enter is See Chart; the window had no double click | `FormRadOrderList.butGotoChart_Click`, `butGotoFamily_Click` |
| No provider | A user who is no provider has no orders. The page says so, instead of an empty list | `RadiologyOrderList.Get` |

- **Approving can't be taken back:** the API marks an order and never takes the mark away.
- **What is approved is what was seen:** after Yes the orders in the list are compared with those the question counted, by number, patient, code, time of the appointment and provider. When one is another, is
  new or has gone, nothing is sent: the page names them and asks again. Selected ones are compared with what they were when they were selected.
- **This goes as far as the page knows:** `setProceduresCpoe` takes only the numbers of the procedures and no version of them. A change of which the page hasn't heard yet at that moment isn't noticed by anybody.
- **Who may approve:** a provider who enters orders in the computer. The API refuses anybody else, and the page shows its words; the orders stay selected.
- **What a colleague approves, moves or deletes** leaves the list by itself.
- **A lost answer:** the page is closed under "Approve again?", which sends the very same with its `Idempotency-Key`. Nothing goes again by itself.

**Operations**

| Operation | For | Permission |
|---|---|---|
| `listRadiologyOrders` | The list | Anybody, for the own provider |
| `setProceduresCpoe` | Approve | `ChartModule` or `AppointmentsModule` |

Codes and the provider come with the practice's lists (`ProcedureCodes`, `Providers`).
