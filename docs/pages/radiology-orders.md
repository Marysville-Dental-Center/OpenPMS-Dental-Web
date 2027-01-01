# Radiology orders to approve (`radiology-orders`)

**Address** `/chart/radiology-orders` · **size** S · [parity.md](../parity.md#chart) · the window Radiology Order List (`FormRadOrderList`), read at
[OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Built (`web/src/modules/chart/radiology`), with its tests, against made-up answers; not yet tried with the API's trial server.

The radiology orders of all patients that wait for the provider who is signed in: treatment planned procedures of theirs with a radiology code, on scheduled appointments of today or later, that no provider has
entered as an order. Which these are says the API; the page adds nothing and leaves nothing out.

| | Rule | Read in |
|---|---|---|
| Columns | Date of the appointment, Name, Code, Abbr, Description; by the time of the appointment. The heads sort | `FormRadOrderList.FillGrid` |
| Selected | **Approve Selected**: without a question. Nothing selected: the button says so | `FormRadOrderList.butSelected_Click` |
| All | **Approve All** asks first. Exactly the orders that the list shows are approved | `FormRadOrderList.butAll_Click` |
| See Chart, See Family | In the row's menu, with the permission of that module. A double click or Enter is See Chart; the window had no double click | `FormRadOrderList.butGotoChart_Click`, `butGotoFamily_Click` |
| No provider | A user who is no provider has no orders. The page says so, instead of an empty list | `RadiologyOrderList.Get` |

- **Approving can't be taken back:** the API marks an order and never takes the mark away.
- **Who may approve:** a provider who enters orders in the computer. The API refuses anybody else, and the page shows its words; the orders stay selected.
- **What a colleague approves, moves or deletes** leaves the list by itself.
- **A lost answer:** the page says that it may have been saved and reads the list again. It sends nothing again by itself; the same pressed once more has the same `Idempotency-Key`.

**Operations**

| Operation | For | Permission |
|---|---|---|
| `listRadiologyOrders` | The list | Anybody, for the own provider |
| `setProceduresCpoe` | Approve | `ChartModule` or `AppointmentsModule` |

Codes and the provider come with the practice's lists (`ProcedureCodes`, `Providers`).
