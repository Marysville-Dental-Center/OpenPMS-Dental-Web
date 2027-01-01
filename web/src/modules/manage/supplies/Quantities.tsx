// SPDX-License-Identifier: AGPL-3.0-or-later
// Enter Quantities: the list with fields for what to order, and for what is on hand where stock isn't tracked (FormSupplies.gridMain_CellLeave).
import { useTell } from "../../../app/notice";
import { type Screen, useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import { Nothing } from "../../../ui/States";
import { CellField } from "./CellField";
import styles from "./Supplies.module.css";
import type { Practice } from "./usePractice";
import {
  categoryName,
  isLarge,
  largeQuestion,
  levelText,
  most,
  qtyText,
  readQty,
  type Supply,
  supplierName,
  supplyWords,
  tooLarge,
} from "./words";

export function Quantities({
  practice,
  rows,
  screens,
  readAgain,
}: {
  practice: Practice;
  rows: readonly Supply[];
  screens: readonly Screen[];
  readAgain: () => void;
}) {
  const ask = useAsk();
  const tell = useTell();
  const { save: update } = useSave("updateSupply");
  const { save: setOnHand } = useSave("setSupplyOnHand");
  const settle = (saved: { ok: true } | { ok: false; error: unknown }): boolean => {
    if (!saved.ok) {
      tell({ kind: "danger", text: supplyWords(saved.error) });
      readAgain();
    }
    return saved.ok;
  };
  const mayUse = async (quantity: number, usual: number) =>
    !isLarge(quantity, usual) || (await ask(largeQuestion(quantity)));
  const order = async (one: Supply, typed: string, etag: string | undefined) => {
    const OrderQty = readQty(typed, { isWhole: true }) ?? 0;
    if (!(await mayUse(OrderQty, one.LevelDesired ?? 0))) return false;
    return settle(await update({ Path: { SupplyNum: one.SupplyNum ?? 0 }, Body: { OrderQty } }, { etag, screens }));
  };
  const count = async (one: Supply, typed: string) => {
    const LevelOnHand = readQty(typed, { mayBeLess: true }) ?? 0;
    if (!(await mayUse(LevelOnHand, one.LevelOnHand ?? 0))) return false;
    return settle(await setOnHand({ Path: { SupplyNum: one.SupplyNum ?? 0 }, Body: { LevelOnHand } }, { screens }));
  };
  if (rows.length === 0) return <Nothing>No supply fits.</Nothing>;
  return (
    <div className={styles.scrolled}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Category</th>
            <th scope="col">Catalog #</th>
            <th scope="col">Supplier</th>
            <th scope="col">Description</th>
            <th scope="col" className={styles.number}>
              Stock
            </th>
            <th scope="col" className={styles.number}>
              On Hand
            </th>
            <th scope="col" className={styles.number}>
              Order
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((one, index) => (
            <tr key={one.SupplyNum}>
              <td>
                {rows[index - 1]?.Category !== one.Category && (
                  <strong>{categoryName(practice.defs, one.Category)}</strong>
                )}
              </td>
              <td>{one.CatalogNumber}</td>
              <td>{supplierName(practice.suppliers, one.SupplierNum)}</td>
              <th scope="row">{one.Descript}</th>
              <td className={styles.number}>{levelText(one.LevelDesired)}</td>
              <td className={styles.number}>
                {practice.isTracking ? (
                  qtyText(one.LevelOnHand)
                ) : (
                  <CellField
                    label={`On hand, ${one.Descript}`}
                    shown={qtyText(one.LevelOnHand)}
                    read={(typed) => {
                      const quantity = readQty(typed, { mayBeLess: true });
                      if (quantity === undefined) return "Must be a number.";
                      return (quantity ?? 0) > most ? tooLarge : null;
                    }}
                    onSave={(typed) => count(one, typed)}
                  />
                )}
              </td>
              <td className={styles.number}>
                <CellField
                  label={`Order, ${one.Descript}`}
                  shown={levelText(one.OrderQty)}
                  read={(typed) => {
                    const quantity = readQty(typed, { isWhole: true });
                    if (quantity === undefined) return "Must be a whole number, 0 or more.";
                    return (quantity ?? 0) > most ? tooLarge : null;
                  }}
                  version={one.ETag}
                  onSave={(typed, version) => order(one, typed, version)}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
