// SPDX-License-Identifier: AGPL-3.0-or-later
// The supplies on one order: quantity and price typed right in the line, more supplies added, and what arrives (FormSupplyOrders.gridItems).

import { useState } from "react";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { listOf, PrintList } from "../../../app/PrintList";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { type Screen, useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { type Day, shortDate, useToday } from "../../../ui/dates";
import { Status } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { readMoney, showMoney, toCents, toDollars } from "../../../ui/money";
import { Failed, Loading, Nothing } from "../../../ui/States";
import { CellField } from "./CellField";
import { orderName } from "./order";
import { PickSupplies } from "./PickSupplies";
import { ReceivePanel } from "./ReceivePanel";
import styles from "./Supplies.module.css";
import type { Practice } from "./usePractice";
import {
  isLarge,
  isPending,
  largeQuestion,
  most,
  type Order,
  type OrderLine,
  readQty,
  supplierName,
  supplyWords,
  tooLarge,
} from "./words";

export function OrderItems({
  order,
  practice,
  readOrders,
}: {
  order: Order;
  practice: Practice;
  /** The order's total stands in the list above. */
  readOrders: () => void;
}) {
  const SupplyOrderNum = order.SupplyOrderNum ?? 0;
  const ask = useAsk();
  const today = useToday();
  const tell = useTell();
  const { open, close } = useSidePanel();
  const inputs = { Path: { SupplyOrderNum } };
  const answer = useApi("getSupplyOrderWhole", inputs);
  const screens: readonly Screen[] = [{ name: "getSupplyOrderWhole", inputs }];
  const { save: update } = useSave("updateSupplyOrderItem");
  const { save: remove } = useSave("deleteSupplyOrderItem");
  const { save: add, isSaving: isAdding } = useSave("addSupplyOrderItems");
  const [dating, setDating] = useState<number | null>(null);
  const settle = (saved: { ok: true } | { ok: false; error: unknown }): boolean => {
    readOrders();
    if (!saved.ok) {
      tell({ kind: "danger", text: supplyWords(saved.error) });
      void answer.refetch();
    }
    return saved.ok;
  };
  const change = async (
    line: OrderLine,
    Body: { Qty?: number; Price?: number; DateReceived?: Day | null },
    etag = line.Item.ETag,
  ) =>
    settle(await update({ Path: { SupplyOrderItemNum: line.Item.SupplyOrderItemNum ?? 0 }, Body }, { etag, screens }));
  const onRemove = async (line: OrderLine) =>
    settle(
      await remove({ Path: { SupplyOrderItemNum: line.Item.SupplyOrderItemNum ?? 0 } }, { etag: line.Item.ETag }),
    ) && void answer.refetch();
  const onAdd = () =>
    void open(
      <PickSupplies
        practice={practice}
        supplier={order.SupplierNum ?? null}
        onPick={async (supplies) => {
          const SupplyNums = supplies.map((one) => one.SupplyNum ?? 0);
          return settle(await add({ Path: { SupplyOrderNum }, Body: { SupplyNums } }, { screens }));
        }}
        onClose={close}
      />,
      { name: `add to order ${SupplyOrderNum}` },
    );
  const onReceive = () =>
    void open(<ReceivePanel order={order} practice={practice} readOrders={readOrders} onClose={close} />, {
      name: `receive ${SupplyOrderNum}`,
    });
  const supplier = practice.suppliers.find((one) => one.SupplierNum === order.SupplierNum);
  const items = answer.data?.data.Items.filter((one) => one.IsShownOnOrder);
  const trouble = answer.error ? troubleOf(answer.error) : null;
  return (
    <Card
      title="Supplies on One Order"
      actions={
        <>
          <span className={styles.quiet}>{orderName(order, supplierName(practice.suppliers, order.SupplierNum))}</span>
          <PrintList
            grid={listOf(
              [
                "Catalog #",
                "Description",
                { head: "Qty", isRight: true },
                { head: "Price/Unit", isRight: true },
                { head: "Subtotal", isRight: true },
              ],
              (items ?? []).map(({ Item, Supply }) => {
                const cents = toCents(Item.Price ?? 0);
                return {
                  key: Item.SupplyOrderItemNum ?? 0,
                  cells: [
                    Supply?.CatalogNumber ?? "",
                    Supply?.Descript ?? "",
                    String(Item.Qty ?? 0),
                    showMoney(cents),
                    showMoney(cents * (Item.Qty ?? 0)),
                  ],
                };
              }),
            )}
            log={{ Kind: "SupplyOrder", SupplyOrderNum }}
            title="Supply Order"
            about={[
              `Order Number: ${SupplyOrderNum}`,
              `Date: ${isPending(order) ? "pending" : shortDate(order.DatePlaced)}`,
              ...[supplier?.Name, supplier?.Phone, supplier?.Note].filter((one) => one?.trim()).map(String),
            ]}
            isRead={items !== undefined}
          />
          <Button busy={isAdding} onPress={onAdd}>
            Add Supply
          </Button>
          <Button {...(isPending(order) && { why: "This order has not been placed yet." })} onPress={onReceive}>
            Receive
          </Button>
        </>
      }
    >
      {!items && !trouble && <Loading />}
      {!items && trouble && (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      )}
      {items?.length === 0 && <Nothing>Nothing is on this order yet.</Nothing>}
      {items && items.length > 0 && (
        <div className={styles.scrolled}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Catalog #</th>
                <th scope="col">Description</th>
                <th scope="col" className={styles.number}>
                  Qty
                </th>
                <th scope="col" className={styles.number}>
                  Price/Unit
                </th>
                <th scope="col" className={styles.number}>
                  Subtotal
                </th>
                <th scope="col">Date Received</th>
                <td />
              </tr>
            </thead>
            <tbody>
              {items.map((line) => {
                const { Item, Supply } = line;
                const name = Supply?.Descript ?? "";
                const cents = toCents(Item.Price ?? 0);
                return (
                  <tr key={Item.SupplyOrderItemNum}>
                    <td>{Supply?.CatalogNumber}</td>
                    <th scope="row">{name}</th>
                    <td className={styles.number}>
                      <CellField
                        label={`Qty, ${name}`}
                        shown={String(Item.Qty ?? 0)}
                        read={(typed) => {
                          const quantity = readQty(typed, { isWhole: true });
                          if (quantity === undefined || quantity === null) return "Must be a whole number, 0 or more.";
                          return quantity > most ? tooLarge : null;
                        }}
                        version={Item.ETag}
                        onSave={async (typed, version) => {
                          const Qty = readQty(typed, { isWhole: true }) ?? 0;
                          if (isLarge(Qty, 0) && !(await ask(largeQuestion(Qty)))) return false;
                          return change(line, { Qty }, version);
                        }}
                      />
                    </td>
                    <td className={styles.number}>
                      <CellField
                        label={`Price, ${name}`}
                        shown={showMoney(cents)}
                        read={(typed) => {
                          const { value, fault } = readMoney(typed);
                          return fault ?? ((value ?? 0) < 0 ? "Must be 0 or more." : null);
                        }}
                        version={Item.ETag}
                        onSave={(typed, version) =>
                          change(line, { Price: toDollars(readMoney(typed).value ?? 0) }, version)
                        }
                      />
                    </td>
                    <td className={styles.number}>{showMoney(cents * (Item.Qty ?? 0))}</td>
                    <td>
                      {Item.DateReceived ? shortDate(Item.DateReceived) : <Status kind="attention">pending</Status>}
                    </td>
                    <td>
                      <MenuButton
                        kind="subtle"
                        icon="more"
                        iconOnly
                        iconAfter={undefined}
                        entries={[
                          {
                            text: "Received today",
                            note: "Only the day. Receive is what moves the stock",
                            ...(Item.DateReceived && { why: "It is marked as received." }),
                            onSelect: () => void change(line, { DateReceived: today }),
                          },
                          {
                            text: "Take the day away",
                            ...(!Item.DateReceived && { why: "It has none." }),
                            onSelect: () => void change(line, { DateReceived: null }),
                          },
                          "line",
                          {
                            text: "Remove",
                            icon: "remove",
                            isDanger: true,
                            onSelect: () => {
                              setDating(Item.SupplyOrderItemNum ?? null);
                              void onRemove(line).finally(() => setDating(null));
                            },
                            ...(dating === Item.SupplyOrderItemNum && { why: "It is being removed." }),
                          },
                        ]}
                      >
                        {`More for ${name}`}
                      </MenuButton>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td />
                <th scope="row">{items.length === 1 ? "1 item" : `${items.length} items`}</th>
                <td />
                <td />
                <td className={styles.number}>{showMoney(toCents(answer.data?.data.Order.AmountTotal ?? 0))}</td>
                <td />
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </Card>
  );
}
