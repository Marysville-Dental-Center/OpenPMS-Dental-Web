// SPDX-License-Identifier: AGPL-3.0-or-later
// The columns of a list of supplies: in the list itself, and where one chooses supplies for an order or a count.
import type { Column } from "../../../ui/grid/arrange";
import { Status } from "../../../ui/Mark";
import { showMoney, toCents } from "../../../ui/money";
import type { Practice } from "./usePractice";
import { categoryName, isLow, levelText, qtyText, type Supply, supplierName } from "./words";

/** The category stands where it is another one than in the row before. */
export function columnsOf(
  { defs, suppliers }: Pick<Practice, "defs" | "suppliers">,
  rows: readonly Supply[],
  withHidden: boolean,
): readonly Column<Supply>[] {
  const first = new Set(rows.filter((one, index) => rows[index - 1]?.Category !== one.Category));
  const reorder = (one: Supply) => `At or below its reorder level of ${qtyText(one.Settings?.ReorderLevel)}`;
  return [
    {
      id: "category",
      head: "Category",
      width: 110,
      text: (one) => (first.has(one) ? categoryName(defs, one.Category) : ""),
      look: () => ({ isBold: true }),
    },
    { id: "catalog", head: "Catalog #", width: 84, text: (one) => one.CatalogNumber ?? "" },
    { id: "supplier", head: "Supplier", width: 110, grow: 1, text: (one) => supplierName(suppliers, one.SupplierNum) },
    { id: "description", head: "Description", width: 150, grow: 2, text: (one) => one.Descript ?? "" },
    {
      id: "price",
      head: "Price",
      width: 64,
      align: "right",
      text: (one) => (one.Price ? showMoney(toCents(one.Price)) : ""),
    },
    { id: "stock", head: "Stock", width: 52, align: "right", text: (one) => levelText(one.LevelDesired) },
    {
      id: "onHand",
      head: "On Hand",
      width: 72,
      align: "right",
      text: (one) => qtyText(one.LevelOnHand),
      show: (one) =>
        isLow(one) ? <Status kind="attention">{qtyText(one.LevelOnHand)}</Status> : qtyText(one.LevelOnHand),
      hint: (one) => (isLow(one) ? reorder(one) : undefined),
    },
    { id: "order", head: "Order", width: 52, align: "right", text: (one) => levelText(one.OrderQty) },
    { id: "hidden", head: "Hidden", width: 60, text: (one) => (one.IsHidden ? "X" : ""), isExtra: !withHidden },
  ];
}
