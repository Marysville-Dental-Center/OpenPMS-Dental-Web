# Supply inventory (`supplies`)

**Address** `/supplies`, with `?tab=orders`, `count`, `awaiting` or `suppliers`, and the filters `cat`, `sup`, `hidden`, `supply`, `supplier`, `order` · **size** L · **phase** 6 ·
[parity.md](../parity.md#manage)

Supplies with what is on hand and what to order, orders to suppliers, receiving, stock counts, and the materials of completed procedures. One page with tabs in place of
`FormSupplyInventory`, `FormSupplies`, `FormSupplyEdit`, `FormSupplyStock`, `FormSupplyAdjust`, `FormSupplyOrders`, `FormSupplyOrderEdit`, `FormSupplyOrderItemEdit`, `FormSupplyReceive`,
`FormSupplyCount`, `FormSupplyProcPendings`, `FormMaterialsUsed`, `FormSuppliers`, `FormSupplierEdit` and `FrmSupplyNeededEdit`.

**Status.** 2027-01-01. Built, with tests, in `web/src/modules/manage/supplies`, but for what stands under [What is missing](#what-is-missing).

## Supplies

| Part | Rule | Code |
|---|---|---|
| The list | By category in the practice's order, and in the category by place. Search finds the description, the catalog number and the barcode | `SuppliesTab.tsx`, `columns.tsx` |
| On Hand | New: a dot where it is at or below the supply's reorder level | `words.ts` |
| Enter Quantities | The list with fields for Order, and for On Hand where stock isn't tracked. Each is saved when one leaves it | `Quantities.tsx`, `CellField.tsx` |
| Create new Orders | One for each supplier: from all quantities, which go back to 0, or from the marked supplies | `SuppliesTab.tsx` |
| Up, Down | In the menu of a row: within the category, without gaps, and only with all suppliers and no search | `supply.ts` |
| Add Supply | Before the marked one, in its category. The supplier can be chosen in the panel; the Windows app wants one chosen in the list first | `SupplyPanel.tsx` |
| A supply | Supplier (fixed once it is saved), category, description, catalog number, barcode, price, order quantity, stock level, reorder level, tracked by lot, implant (which is always tracked by lot), hidden. Only what is different is sent | `supply.ts` |
| Delete | After a question. The API refuses it for one that is on an order or has a history | |
| Stock... | The lots, those without stock on request, and every movement with its patient or order, user and reason. A lot's number and day can be corrected | `StockPanel.tsx` |
| Adjust | A change with a reason, of a lot or of what has none. After a lost answer one looks at the movements first | `StockPanel.tsx` |
| Supplies Needed | What anybody noticed as running low, in free words | `NeededCard.tsx` |
| Stock Count | Who began it, when, how many lines | `CountCard.tsx` |

## Orders

| Part | Rule | Code |
|---|---|---|
| The list | Received ones first, then by the day they were placed; pending ones at the end, where the list opens. **Show received** is each person's own choice, the same in both programs | `OrdersTab.tsx`, `order.ts` |
| New Order | For the chosen supplier, and not while another one is pending | `OrdersTab.tsx` |
| An order | Day placed and by whom: without a day it is pending, and by nobody. Total, shipping, day received, note. Who enters the day received is asked whether the items without one get it too. It moves no stock | `OrderPanel.tsx` |
| The items | Quantity and price are typed in the line; the order's total follows from the API. Add Supply passes over what is on the order already. Remove takes one off without a question, as in the Windows app | `OrderItems.tsx` |
| Receive | Only of an order that is placed. Scanned or typed: quantity, lot, expiry date; a second lot gets a row of its own. What is tracked by lot needs its number. More than was ordered is asked about by the API | `ReceivePanel.tsx` |

## Stock count

- The first counted row begins the count. It is the office's, not one computer's: each row is saved at once, and whoever comes next goes on with it.
- **Each scan is one more,** also when the same item comes twice in a moment: they go out one after the other, each as an act of its own. When the answer to one is lost, the page says
  which, and doesn't send it again.
- A scan counts the marked lot of that supply, else the first that the program has stock in.
- A lot that was found on the shelf is added with **Lot...** and made when the count is posted.
- **Post** needs a reason and `InventoryAdjust`, and writes the differences. **Discard** changes no stock. A post that didn't finish can be resumed after five minutes.

## Awaiting Materials

Completed procedures whose materials nobody has confirmed: nothing was deducted for them yet.

| Part | Rule | Code |
|---|---|---|
| Materials | For one or several procedures: what the code expects, or what is held already where that is more. Quantities are changed, items scanned or added for the procedure of the marked row, rows removed | `MaterialsPanel.tsx`, `materials.ts` |
| The lot | **Each row names its lot and the day on it.** The page plans them itself from the lots that the answer has: the one that expires first and isn't expired on the day of the procedure, then those without a day, a row for each lot where one doesn't have enough. An expired one is never taken by itself; when only such ones are left the row stands without a lot and says so. Another lot can be chosen, also an expired one, or a number entered from the package, which makes a lot with the confirmation and not before. **Every line goes with its lot**, never with `Auto`, by which the API would choose, the expired ones too | `materials.ts` |
| Asked before it is written down | An expired lot, with its day and that of the procedure; and a supply that is tracked by lot, or whose stock is all in lots, without one. One question for all, beginning at No. Only what is new is asked about, and not what the procedure holds already. The Windows app plans the soonest-expiring lot, the expired one too, and says nothing | `lotQuestions` |
| Afterwards | What was written down, by the API's answer: each supply with its quantity, lot and day, what was given back, and where it isn't the lot that was shown | `writtenText` |
| Implants | Their lot is recorded with the procedure. Without one a reason is needed, which the audit trail keeps | `materials.ts` |
| From the procedure | **Materials** on a completed procedure: what it holds, or what its code expects while nobody has confirmed it. Changing what was confirmed needs `ProcCompleteEditMisc` by its day; without it, or where stock isn't tracked any more, one reads what was written down, with its lots | `panels/supplies.tsx` |
| No Materials | After a question; nothing is deducted | `AwaitingTab.tsx` |

## Suppliers

The list and each supplier need `SupplierEdit`. A kept password shows only when somebody asks for it, which is a line in the audit trail; it is in no list, and isn't sent when nobody has
changed it.

## Who may do what

| | Permission |
|---|---|
| Supplies, orders, receiving, counting, materials that wait | None, as in the Windows app |
| Adjust, edit a lot, post or discard a count, Repair Stock from Ledger | `InventoryAdjust` |
| Suppliers | `SupplierEdit` |
| Equipment | `EquipmentSetup` |
| Categories; setup and default materials | `DefEdit`; `Setup` |

Quantities above 9999 aren't accepted, and large ones are asked about: a barcode that was scanned into the wrong field looks like that.

## Operations

| For | Operation |
|---|---|
| The list, one supply | `listSuppliesShown`, `saveSupply`, `updateSupply`, `setSupplyOnHand`, `deleteSupply`, `moveSupplies` |
| A scanned code | `listSupplies` with `Scan` |
| Stock | `getSupplyStock`, `adjustSupplyStock`, `updateSupplyLot`, `repairSupplyStock` |
| Needed | `listSupplyNeededsShown`, `createSupplyNeeded`, `updateSupplyNeeded`, `deleteSupplyNeeded` |
| Orders | `listSupplyOrders`, `getSupplyOrderWhole`, `createSupplyOrder`, `createSupplyOrders`, `updateSupplyOrder`, `deleteSupplyOrder`, `addSupplyOrderItems`, `updateSupplyOrderItem`, `deleteSupplyOrderItem`, `receiveSupplies` |
| The count | `getSupplyCountOpen`, `saveSupplyCountLine`, `getSupplyCountLine`, `deleteSupplyCountLine`, `postSupplyCount`, `resumeSupplyCount`, `discardSupplyCount` |
| Materials | `listSupplyProcPendingsShown`, `getSupplyMaterials`, `confirmSupplyMaterials` |
| Suppliers | `listSuppliersShown`, `createSupplier`, `updateSupplier`, `deleteSupplier`, `showSupplierPassword` |

## On paper

The supplies as they are filtered, what is needed, and an order with its number, its day and the supplier's phone and note (`FormSupplies:488`, `FormSupplyInventory:234`, `FormSupplyOrders:356`). The line in the audit trail goes first; without it nothing is printed.

## What is missing

| What | Why |
|---|---|
| The lots from which the materials will be taken, before OK | The API chooses them when it is confirmed. The Windows app shows beforehand which it would be |
| Inventory setup, default materials | In Setup > Manage |
